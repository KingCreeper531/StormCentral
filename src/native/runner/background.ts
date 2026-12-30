/**
 * Android background runner (Capacitor Background Runner).
 *
 * A headless JavaScript context, separate from the web view, that Android
 * wakes about every 15 minutes, even while Storm Central is closed. It runs the
 * same alert engine as the page and refreshes the home-screen widget's data.
 * Built to out/runners/background.js by scripts/build-native.mjs (esbuild).
 *
 * The runner has fetch, timers, console and Capacitor's KV/notification APIs,
 * but no DOM, Intl, URLSearchParams or AbortSignal, so only runner-safe
 * modules may be imported here (lib/alerting, lib/alerts, open-meteo parsing,
 * lib/forecast-sources, lib/google-weather, lib/nws-forecast, lib/us-mix,
 * lib/own-forecast, lib/stored-forecast).
 * Its KV store is the SharedPreferences file named after the runner label,
 * which is also what the widget (WeatherWidgetProvider.java) reads.
 */
import "../../lib/civil-orders-known";
import "../../lib/i18n/all";
import { withClocks } from "./clocks";
import { clockOff, readAlerts, type RawAlertFeature } from "../../lib/alerts";
import type { AlertsResponse } from "../../lib/api/types";
import { warnedByCanada } from "../../lib/canada";
import type { WaterAlertsResponse } from "../../lib/feeds/water-alerts";
import { airQualityUrl, blendUrl, forecastUrl, parseAirQuality, parseBlend, parseForecast } from "../../lib/api/open-meteo";
import { checkWarnings, type EngineIO } from "../../lib/alerting/engine";
import { checkRules } from "../../lib/alerting/rules";
import { forPhoneClock, widgetSnapshot, carryNote, keepLastGood, type WidgetSnapshot } from "../../lib/alerting/widget";
import { askList, type WarnedList } from "../../lib/alerting/known-list";
import { CURRENT_PLACE_ID, type AppNotification, type WatchConfig } from "../../lib/alerting/types";
import { briefs, homePlace } from "../../lib/alerting/watch";
import { BLEND_RUN_URL, parseBlendRun, unlikePlace, type Forecast } from "../../lib/api/forecast-shape";
import { withDayChances } from "../../lib/day-chance";
import { hasForecastData, modelToday } from "../../lib/forecast-source-ids";
import { fetchGoogleForecast } from "../../lib/google-weather";
import { setClock } from "../../lib/feeds/true-time";
import { fetchNwsForecast } from "../../lib/nws-forecast";
import { ownServes, ownStandsIn, ownUrl, readOwn, STAND_IN_OLDEST_MS } from "../../lib/own-forecast";
import { seaNear } from "../../lib/sea-near";
import { STORED_HOME_KEY, STORED_KEY, storedForecast, type StoredForecast } from "../../lib/stored-forecast";
import { blendShare, canadaMixed, mixCanada } from "../../lib/canada-mix";
import { BLEND_KEEP_MS } from "../../lib/forecast-code";
import { type Blend, mixUs, runTooOld } from "../../lib/us-mix";
import { haveOutline, in48 } from "../../lib/us-outline";
import { insideOutline } from "../../lib/us-outline-exact";

haveOutline(insideOutline);

declare const CapacitorKV: {
  get(key: string): { value?: string | null } | null | undefined;
  set(key: string, value: string): void;
};
declare const CapacitorNotifications: { schedule(options: object[]): void };
type Handler = (resolve: (value?: unknown) => void, reject: (reason?: unknown) => void, args: Record<string, unknown> | undefined) => void;
declare function addEventListener(event: string, handler: Handler): void;

const USER_AGENT = "StormCentral/0.1 (github.com/KingCreeper531/StormCentral)";

async function getJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": USER_AGENT, ...headers } });
  if (res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res.status} for ${url.split("?")[0]}`);
  return res.json();
}

function kvGet(key: string): string | null {
  try {
    return CapacitorKV.get(key)?.value ?? null;
  } catch {
    return null;
  }
}

function notify(n: AppNotification) {
  CapacitorNotifications.schedule([
    {
      id: n.id,
      title: n.title,
      body: n.body,
      largeBody: n.body,
      smallIcon: "ic_stat_stormcentral",
      autoCancel: true,
      group: n.kind === "warning" ? "warnings" : "alerts",
    },
  ]);
}

/** How far the phone's clock was off by the last list of warnings. */
let off = 0;

/** What the weather service answered in this check: the warnings, the rules and the widget all ask for the same place. Only one that didn't answer is asked again. */
const answers = new Map<string, Promise<WarnedList>>();
function askNws(lat: number, lon: number): Promise<WarnedList> {
  const key = `${lat},${lon}`;
  const answer = answers.get(key) ?? loadNws(lat, lon).catch((err) => askOurs(lat, lon, err));
  answers.set(key, answer);
  answer.catch((err) => /^Error: HTTP 400 /.test(String(err)) || answers.delete(key));
  return answer;
}

/** The weather service doesn't answer: our server may still know of some warnings, and says itself whether that's all (AlertsWorker.askOurs). If not, it's as it was. */
async function askOurs(lat: number, lon: number, err: unknown): Promise<WarnedList> {
  const server = readConfig()?.server?.replace(/\/+$/, "");
  if (/^Error: HTTP 400 /.test(String(err)) || !server || /^https?:\/\/localhost\b/.test(server)) throw err;
  const list = (await getJson(`${server}/api/alerts?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`).catch(() => null)) as AlertsResponse | null;
  if (!Array.isArray(list?.alerts) || list.covered === false) throw err;
  return list;
}

/** The weather service's list for a place. */
async function loadNws(lat: number, lon: number): Promise<WarnedList> {
  const point = `point=${lat.toFixed(3)},${lon.toFixed(3)}`;
  const ask = (words: string) => getJson(`https://api.weather.gov/alerts/active?${words}${point}`, { Accept: "application/geo+json" });
  // Refused as it's asked: once more with the point alone, as on the page (lib/feeds/alerts.ts).
  const raw = (await ask("status=actual&message_type=alert,update&").catch((err) => (/^Error: HTTP 400 /.test(String(err)) ? ask("") : Promise.reject(err)))) as { features?: RawAlertFeature[]; updated?: string };
  // Without a list it says nothing about warnings, and none is over because of it.
  if (!Array.isArray(raw?.features)) throw new Error("no list of alerts");
  off = clockOff(raw.updated, Date.now());
  // Forecasts are read by the right time too: what is now, and which day is today.
  setClock(off, true);
  const { alerts, unread } = readAlerts(raw.features, io.now());
  return { alerts, unread: unread.length, listChanged: raw.updated };
}

const io: EngineIO = {
  now: () => Date.now() + off,
  fetchAlerts: async (lat, lon) => (await askNws(lat, lon)).alerts,
  fetchWarned: async (lat, lon) => {
    try {
      return await askNws(lat, lon);
    } catch (err) {
      // Not its area: where Canada warns, our server has its list (as AlertsWorker.askCanada). Without that nobody can say.
      if (!/^Error: HTTP 400 /.test(String(err)) || !warnedByCanada({ lat, lon }, null)) throw err;
      const server = readConfig()?.server?.replace(/\/+$/, "");
      if (!server) throw new Error("no server to ask for Canada's warnings");
      const list = (await getJson(`${server}/api/canada-alerts?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}&lang=${readConfig()?.settings.canadaLang === "fr" ? "fr" : "en"}`)) as AlertsResponse;
      if (!Array.isArray(list?.alerts)) throw new Error("no list of alerts");
      return list;
    }
  },
  fetchAtSea: async (lat, lon) => {
    const server = readConfig()?.server?.replace(/\/+$/, "");
    // The bundled app has none of its own to ask: then only the page, which asks the weather service's map, knows of it.
    if (!server || /^https?:\/\/localhost\b/.test(server)) return { alerts: [] };
    const sea = (await getJson(`${server}/api/water-alerts?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`)) as WaterAlertsResponse;
    if (!Array.isArray(sea?.alerts)) throw new Error("no list of alerts at sea");
    return sea;
  },
  nearSea: seaNear,
  fetchForecast: (lat, lon) => fetchChosen(lat, lon),
  fetchAir: async (lat, lon) => parseAirQuality(await getJson(airQualityUrl(lat, lon))),
  kvGet,
  kvSet: (key, value) => CapacitorKV.set(key, value),
  notify,
  log: (m) => console.log(`[stormcentral] ${m}`),
};

async function fetchBest(lat: number, lon: number, model: string | null = null) {
  const loaded = (raw: unknown) => withDayChances({ ...parseForecast(raw), us: in48(lat, lon) === true }, model);
  try {
    return loaded(await getJson(forecastUrl(lat, lon, "full", model)));
  } catch {
    return loaded(await getJson(forecastUrl(lat, lon, "core", model)));
  }
}

/** How long the National Blend may take: Android gives a run little time, and the forecast is worth more without it than not at all. */
const BLEND_MS = 8_000;
/** …and our own forecast, before Open-Meteo is asked instead. */
const OWN_MS = 5_000;
/** `p`, or null when it fails or takes longer. (No AbortSignal in here.) */
const within = <T>(ms: number, p: Promise<T>): Promise<T | null> => Promise.race([p.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), ms))]);

/** How deep the place lies in a valley, as the page found out for it: kept with its last forecast. */
function deepAt(lat: number, lon: number): number {
  for (const key of [STORED_KEY, STORED_HOME_KEY]) {
    try {
      const kept = JSON.parse(kvGet(key) ?? "null") as StoredForecast | null;
      if (kept?.deep != null && Math.abs(kept.lat - lat) < 0.005 && Math.abs(kept.lon - lon) < 0.005) return kept.deep;
    } catch {
      /* none kept */
    }
  }
  return 0;
}

const BLENDS_KEY = "blends";
interface KeptBlend {
  lat: number;
  lon: number;
  at: number;
  blend: Blend;
}
/** A fresh Blend, which is kept with its time for the few places that are watched, or without one the last of the place while it's young enough: as on the page. */
function keptBlend(lat: number, lon: number, fresh: Blend | null): Blend | null {
  const now = Date.now();
  let kept: KeptBlend[] = [];
  try {
    const saved = JSON.parse(kvGet(BLENDS_KEY) ?? "[]") as KeptBlend[];
    // A phone's clock can have been set back since.
    kept = saved.filter((k) => Math.abs(now - k.at) < BLEND_KEEP_MS);
  } catch {
    /* none kept */
  }
  const here = (k: KeptBlend) => samePlace(k, { lat, lon });
  if (!fresh) return kept.find(here)?.blend ?? null;
  CapacitorKV.set(BLENDS_KEY, JSON.stringify([{ lat, lon, at: now, blend: fresh }, ...kept.filter((k) => !here(k))].slice(0, 4)));
  return fresh;
}

/** The best match with the National Blend mixed in where it has one, as the page shows it (lib/forecast-load). */
async function fetchMixed(lat: number, lon: number) {
  const us = in48(lat, lon);
  if (!us && !canadaMixed(lat, lon)) return fetchSteady(lat, lon);
  const ask = (land?: boolean) => getJson(blendUrl(lat, lon, land));
  const own = within(BLEND_MS, ask());
  const began = within(BLEND_MS, getJson(BLEND_RUN_URL).then(parseBlendRun));
  const base = await fetchSteady(lat, lon);
  const raw = await own;
  const fresh = raw == null ? null : await within(BLEND_MS, (async () => parseBlend(raw, undefined, unlikePlace(raw, base.elevation) ? await ask(true) : undefined))());
  if (base.source === "nws" || base.source === "own") return base;
  const nbm = keptBlend(lat, lon, fresh && !runTooOld(await began, io.now()) ? fresh : null);
  if (!nbm) return base;
  return us ? mixUs(base, nbm, undefined, deepAt(lat, lon)) : mixCanada(base, nbm, blendShare(lat, lon));
}

/** Open-Meteo's best match, or the National Weather Service's forecast when that doesn't answer. */
async function fetchSteady(lat: number, lon: number) {
  try {
    return await fetchBest(lat, lon);
  } catch (err) {
    const own = ownStandsIn(lat, lon) ? await within(OWN_MS, getJson(ownUrl(lat, lon)).then((r) => readOwn(r, io.now(), STAND_IN_OLDEST_MS))) : null;
    if (own) return own;
    return fetchNwsForecast(lat, lon, undefined, { getJson: (url) => getJson(url) }).catch(() => {
      throw err;
    });
  }
}

/** The forecast model chosen in the app ("Forecast from"), falling back to the best match where it has nothing. */
async function fetchChosen(lat: number, lon: number) {
  // Stored by the app when it was last open: one that has since left the list is the best match now.
  const model = modelToday(kvGet("forecastModel") ?? "") || null;
  if (ownServes(kvGet("forecastSource"), lat, lon)) {
    const f = await within(OWN_MS, getJson(ownUrl(lat, lon)).then((r) => readOwn(r, io.now())));
    if (f) return f;
  }
  if (model) {
    try {
      const f = await fetchBest(lat, lon, model);
      if (hasForecastData(f.hourly, io.now())) return { ...f, source: kvGet("forecastSource") ?? undefined };
    } catch {
      /* the best match below */
    }
  }
  return kvGet("forecastSource") === "google" ? fetchSteady(lat, lon) : fetchMixed(lat, lon);
}

/** Google's free tier is per key: while the app is closed, refresh the widget from Google at most hourly. */
const GOOGLE_EVERY_MS = 60 * 60_000;

function readConfig(): WatchConfig | null {
  try {
    const raw = kvGet("config");
    return raw ? (JSON.parse(raw) as WatchConfig) : null;
  } catch {
    return null;
  }
}

/** Android's own code reads these (StoredForecast.java), so the widgets and the briefing say what the app says. */
function store(key: string, at: { lat: number; lon: number }, f: Forecast, cfg: WatchConfig) {
  CapacitorKV.set(key, JSON.stringify(withClocks(f, () => storedForecast(at, f, io.now(), briefs(cfg) ? (cfg.lang ?? "en") : undefined))));
}

/** The briefing's place gets a new forecast this often when it isn't the selected one, which every check loads anyway. */
const HOME_EVERY_MS = 60 * 60_000;

/** The briefing can be about another place than the one the widgets show. */
async function storeHome(cfg: WatchConfig, shown: { lat: number; lon: number }, loaded: Map<string, Forecast>) {
  const home = cfg.settings.enabled && cfg.settings.briefing?.enabled ? homePlace(cfg) : null;
  if (!home || samePlace(home, shown)) return;
  const last = readStored(STORED_HOME_KEY);
  const ready = loaded.get(home.id);
  if (!ready && last && samePlace(last, home) && Math.abs(io.now() - Date.parse(last.made)) < HOME_EVERY_MS) return;
  const f = ready ?? (await io.fetchForecast(home.lat, home.lon).catch(() => null));
  if (f) store(STORED_HOME_KEY, home, f, cfg);
}

function storedWidget(): WidgetSnapshot | null {
  try {
    return JSON.parse(kvGet("widget") ?? "null") as WidgetSnapshot | null;
  } catch {
    return null;
  }
}

function readStored(key: string): StoredForecast | null {
  try {
    return JSON.parse(kvGet(key) ?? "null") as StoredForecast | null;
  } catch {
    return null;
  }
}

const samePlace = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.abs(a.lat - b.lat) < 1e-4 && Math.abs(a.lon - b.lon) < 1e-4;

/** Warnings for every watched place, custom alerts, then the widget's snapshot. */
async function check() {
  const cfg = readConfig();
  if (!cfg) return;
  answers.clear();
  const began = Date.now();
  // App 0.4.3+ notifies about warnings natively (AlertsWorker.java); then this only gathers them for the widget.
  const native = kvGet("native-last-run") != null || kvGet("nativeAlerts") === "1";
  const { alerts } = await checkWarnings(native ? { ...cfg, settings: { ...cfg.settings, enabled: false } } : cfg, io);
  const { cache } = await checkRules(cfg, io);

  // One's own town, as the page puts it there (widgetPlace in keep-widget.tsx). Whom no warnings are told for it any more
  // has the town on the screen there, and keeps it.
  const prev = storedWidget();
  const mine = cfg.places.find((p) => p.id === CURRENT_PLACE_ID);
  const warned = cfg.settings.enabled && cfg.settings.watchCurrent;
  const place = mine && (warned || !prev || samePlace(mine, prev.place)) ? mine : prev ? { id: "widget", ...prev.place } : null;
  if (!place) return;
  let f = cache.forecasts.get(place.id) ?? (await io.fetchForecast(place.lat, place.lon).catch(() => null));
  const { list, says } = await askList(place, io);
  const placeAlerts = list?.alerts ?? alerts.get(place.id) ?? null;
  // The phone's own clock, and the right time as far as the list of warnings told it.
  const own = Date.now();
  const now = io.now();
  const note = carryNote(prev, place, now);
  const warnings = says === "nobody" ? null : says === "all" ? { at: new Date(own - (list!.old ?? 0) * 1000).toISOString() } : { at: null, unsure: true as const };
  // One of the weather service's servers can be behind the others: its list is as old as it says, and none is newer than the question.
  const changed = Date.parse(list?.listChanged ?? "") - (now - own);
  const got = { alerts: says !== "some", listAt: changed < began ? changed : began };
  // Android's own check and our server's messages may have put a warning there since this check began.
  const put = (s: WidgetSnapshot, forecast: boolean) => {
    const last = storedWidget();
    // And the page another town: nothing else would bring that one back while the app is closed.
    if (!(mine && warned) && last && !samePlace(last.place, place)) return;
    CapacitorKV.set("widget", JSON.stringify(keepLastGood(forPhoneClock(s, now, own), last, { forecast, ...got }, Date.now())));
  };

  // Google chosen: its forecast over the model one, hourly at most; in between, keep the last forecast and refresh only the warning.
  const key = kvGet("forecastSource") === "google" ? kvGet("googleKey") : null;
  if (key) {
    const last = Number(kvGet("widgetGoogleAt") ?? 0);
    if (prev?.now && samePlace(prev.place, place) && own - last < GOOGLE_EVERY_MS) {
      const fresh = { ...widgetSnapshot(place, prev.unit, null, placeAlerts, now, note, cfg.lang ?? "en"), warnings };
      put(fresh, false);
      await storeHome(cfg, place, cache.forecasts);
      return;
    }
    if (f) {
      try {
        f = await fetchGoogleForecast(key, f);
        CapacitorKV.set("widgetGoogleAt", String(own));
      } catch {
        /* a rejected key or no network: the model forecast */
      }
    }
  }

  if (f) store(STORED_KEY, place, f, cfg);
  const snapshot = { ...widgetSnapshot(place, prev?.unit ?? cfg.units.temp, f, placeAlerts, now, note, cfg.lang ?? "en"), warnings };
  // A failed download (no network while the phone dozes) keeps the last forecast and warning rather than blanking the widget.
  put(snapshot, f != null);
  await storeHome(cfg, place, cache.forecasts);
}

addEventListener("sync", (resolve, reject, args) => {
  try {
    if (args?.config) CapacitorKV.set("config", JSON.stringify(args.config));
    if (args?.forecast) CapacitorKV.set(STORED_KEY, JSON.stringify(args.forecast));
    const widget = args?.widget as WidgetSnapshot | undefined;
    if (widget) {
      // The page may have no answer about the warnings yet, or none at all: then the last one stands, with its age.
      const known = !!widget.warnings?.at || widget.warnings === null;
      CapacitorKV.set("widget", JSON.stringify(keepLastGood(widget, storedWidget(), { forecast: true, alerts: known, page: true }, Date.now())));
    }
    resolve();
  } catch (err) {
    reject(String(err));
  }
});

addEventListener("check", (resolve, reject) => {
  check().then(
    () => resolve(),
    (err) => reject(String(err)),
  );
});
