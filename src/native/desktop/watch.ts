/**
 * The desktop app's watcher. With the window closed to the tray the app puts its page away, and the browser with it, which
 * takes hundreds of megabytes. What the page did meanwhile, this does: the same checks (components/alerts/alert-checks), as
 * often, with the same questions to the same services (lib/alerting/asks), and the icon in the tray. What was told already
 * comes from the page's storage and goes back there. Built into the app by scripts/build-watcher.mjs.
 */
import { begin, type HostNote } from "./host";
import { temperatureIcon } from "./icon";
import "../../lib/i18n/all";
import { checkAsks, withDaysNow } from "../../lib/alerting/asks";
import { checkWarnings, type EngineIO } from "../../lib/alerting/engine";
import { checkRules } from "../../lib/alerting/rules";
import { checkActivity, checkBriefing, checkLightning, checkRainSoon, checkSpotterReports, checkStorms, type ExtrasIO } from "../../lib/alerting/extras";
import { CURRENT_PLACE_ID } from "../../lib/alerting/types";
import { oneAtATime } from "../../lib/alerting/watch";
import { getJson, HttpError } from "../../lib/api/http";
import type { AlertsResponse, RiversResponse, WeatherAlert } from "../../lib/api/types";
import { MIN_MOVE_KM } from "../../lib/device-position";
import { hearAnswer } from "../../lib/device-clock";
import { ownTime, trueNow } from "../../lib/feeds/true-time";
import { haversineKm } from "../../lib/geo";
import { loadForecast } from "../../lib/forecast-load";
import { translator } from "../../lib/i18n/core";
import { measuredFrom } from "../../lib/measured-from";
import { NAMELESS } from "../../lib/nameless";
import type { TrayStatus } from "../../lib/native/desktop";
import { topWarning, trayWords, type TrayWords } from "../../lib/native/tray-words";
import { WATCH_NOTE_KEY, type WatchNote } from "../../lib/native/watch-note";
import { nameOf } from "../../lib/place-search/naming";
import { squareAt } from "../../lib/place-search/square-at";
import { squareOf } from "../../lib/place-search/squares";
import type { WaterTempsResponse } from "../../lib/science/water-gauges";
import { haveOutline } from "../../lib/us-outline";
import { insideOutline } from "../../lib/us-outline-exact";
import { waterHere } from "../../lib/water-here";

haveOutline(insideOutline);

/** As the page has them (alert-checks; modes/registry: localAlerts, forecast). */
/** From one answer to the next question, for every place: for a minute the same answer is kept (lib/feeds/alerts), so a little more. */
const WARNINGS_MS = 61_000;
const EXTRAS_MS = 5 * 60_000;
const RULES_MS = 30 * 60_000;
const PLACE_MS = 61_000;
const FORECAST_MS = 10 * 60_000;
const GOOGLE_MS = 30 * 60_000;
/** After nobody answered. */
const AGAIN_MS = 30_000;
/** How often it's looked what is due. By the time of day, not by timers: those stand still while the computer sleeps. */
const LOOK_MS = 2_000;

const KV_PREFIX = "stormcentral:alerts:kv:";
/** As the page (lib/follow-phone): the place moves without its town's name after this long. */
const NAME_WAIT_MS = 4_000;
const WATER_FRESH_MS = 25 * 60_000;
const tagOf = (id: number) => `stormcentral-${id}`;
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Nobody's answer, but this script: something it takes for granted isn't here. The page has it. */
function ours<E>(err: E): E {
  if (err instanceof ReferenceError || (err instanceof TypeError && !/Failed to fetch/.test(err.message))) host.broken(String(err));
  return err;
}

/** Windows takes a notification and says a moment later that it isn't shown. So long nothing is noted as told. */
const REFUSED_WITHIN_MS = 500;
/** So long after the last answer, or word that there's none, something here has got stuck. */
const STUCK_MS = 150_000;
let heardAt = 0;
const unsure = new Map<string, (shown: boolean) => void>();
function tell(note: HostNote): boolean | Promise<boolean> {
  if (!host.notify(JSON.stringify(note))) return false;
  return new Promise((resolve) => {
    const done = (shown: boolean) => {
      clearTimeout(timer);
      unsure.delete(note.tag);
      resolve(shown);
    };
    const timer = setTimeout(() => done(true), REFUSED_WITHIN_MS);
    unsure.set(note.tag, done);
  });
}

function watch(note: WatchNote) {
  let cfg = note.watch;
  let { tray } = note;
  const t = translator(note.lang);
  const asks = checkAsks({ canadaLang: () => note.canadaLang });
  let failed = false;

  const io: EngineIO = {
    now: trueNow,
    ...asks.engine,
    fetchAlerts: async (lat, lon) => (await io.fetchWarned!(lat, lon)).alerts,
    fetchWarned: async (lat, lon) => {
      try {
        const list = await asks.engine.fetchWarned(lat, lon);
        hearAnswer(list);
        return list;
      } catch (err) {
        if (!(err instanceof HttpError && err.status === 400)) failed = true;
        throw ours(err);
      } finally {
        heardAt = host.even();
      }
    },
    kvGet: (key) => localStorage.getItem(KV_PREFIX + key),
    kvSet: (key, value) => localStorage.setItem(KV_PREFIX + key, value),
    notify: (n) => tell({ title: n.title, body: n.body, tag: tagOf(n.id), silent: !!n.silent, stays: n.kind === "warning" }),
    // As alerting/notify-web: replaceWebNotification.
    replace: (id, n, place) => {
      const listAt = place ? ownTime((n ? asks.changedAt : asks.listAt)(place)) : Infinity;
      let done = true;
      for (const mine of (JSON.parse(host.showing()) as { tag: string; title: string; body: string; at: number }[]).filter((x) => x.tag === tagOf(id))) {
        if (!n) {
          if (mine.at < listAt) host.close(mine.tag);
          else done = false;
        } else if (!(mine.at >= listAt) && (mine.title !== n.title || mine.body !== n.body)) void io.notify({ ...n, id, silent: true });
      }
      return done;
    },
    listAt: asks.listAt,
    log: (m) => host.log(m),
  };

  /* The water for a bite index, as alert-checks: waterFor. */
  const water = new Map<string, { at: number; answer: Promise<unknown> }>();
  function askWater<T>(url: string): Promise<T> {
    const had = water.get(url);
    if (had && Date.now() - had.at < WATER_FRESH_MS) return had.answer as Promise<T>;
    const answer = getJson<T>(url, { timeoutMs: 25_000 });
    water.set(url, { at: Date.now(), answer });
    answer.catch(() => water.delete(url));
    return answer;
  }
  const fetchWater: EngineIO["fetchWater"] = async (place) => {
    const at = `lat=${r2(place.lat)}&lon=${r2(place.lon)}`;
    const [temps, rivers] = await Promise.allSettled([askWater<WaterTempsResponse>(`/api/water-temps?${at}`), askWater<RiversResponse>(`/api/rivers?${at}&radiusKm=${Math.round(Math.min(160, note.gauges.radiusKm))}`)]);
    const { water: found, flowChange24h } = waterHere({
      place,
      temps: temps.status === "fulfilled" ? temps.value : undefined,
      sites: rivers.status === "fulfilled" ? measuredFrom(rivers.value.sites, place) : [],
      picks: note.gauges.picks,
      now: trueNow(),
    });
    return { tempC: found?.tempC ?? null, flowChange24h };
  };

  const warnings = oneAtATime(async () => {
    // A round goes by what was so when it began, also when the place moves meanwhile.
    const c = cfg;
    if (!c) return;
    failed = false;
    try {
      await checkWarnings(c, io);
    } catch (err) {
      failed = true;
      ours(err);
    } finally {
      next.warnings = Math.max(next.warnings, Date.now() + WARNINGS_MS);
      if (failed) next.warnings = Math.min(next.warnings, Date.now() + AGAIN_MS);
      host.log(failed ? "looked for warnings: not every place was answered for" : "looked for warnings");
    }
  });
  const extras = oneAtATime(async () => {
    const c = cfg;
    if (!c) return;
    const s = c.settings;
    const x: ExtrasIO = { now: io.now, fetchForecast: io.fetchForecast, fetchWarned: io.fetchWarned, ...asks.extras, kvGet: io.kvGet, kvSet: io.kvSet, notify: io.notify };
    const said = (err: unknown) => host.log(`a check failed: ${String(ours(err))}`);
    if (s.lightning?.enabled) await checkLightning(c, x).catch(said);
    if (s.spotter?.enabled && c.community) await checkSpotterReports(c, x).catch(said);
    if (s.briefing?.enabled) await checkBriefing(c, x).catch(said);
    if (s.rain?.enabled) await checkRainSoon(c, x).catch(said);
    if (s.storms?.enabled && c.server) await checkStorms(c, x).catch(said);
    if (s.activity?.enabled && c.community?.username) await checkActivity(c, x).catch(said);
  });
  const rules = oneAtATime(async () => {
    if (cfg && cfg.settings.custom !== false && cfg.rules.some((r) => r.enabled)) await checkRules(cfg, { ...io, fetchWater }).catch(ours);
  });

  /* ---------- The icon in the tray ---------- */

  let here: AlertsResponse | null = null;
  /** Whether anybody warns there, and of what. Until then the icon stays as it was: a temperature alone would take a warning away. */
  let known = false;
  let current: { temp: number | null; code: number | null } | null = null;
  let shown = "";
  function show() {
    const now = trueNow();
    if (!known) return;
    // Until the first forecast is here the icon stays as the page left it, but for a warning.
    const warning = tray.example ? null : topWarning(here?.alerts, now);
    if (!current && !warning) return;
    const words = JSON.stringify(trayWords({ place: tray.place, tempC: current?.temp ?? null, code: current?.code ?? null, warning, now, unit: tray.unit, h24: tray.h24, t }));
    if (words === shown) return;
    shown = words;
    const { text, tooltip, label, badge } = JSON.parse(words) as TrayWords;
    host.tray(JSON.stringify({ text, tooltip, ...(label && { iconDataUrl: temperatureIcon(label, badge) }), ...(badge && { badge }) } satisfies TrayStatus));
  }
  const place = oneAtATime(async () => {
    const at = tray.place;
    try {
      const list = (await io.fetchWarned!(at.lat, at.lon)) as AlertsResponse;
      if (at !== tray.place) return;
      const isNew = (a: WeatherAlert) => !here?.alerts.some((b) => b.id === a.id);
      // Just issued: told now, not with the next round.
      if (here && list.alerts.some(isNew)) warnings();
      here = list;
      known = true;
      next.place = Date.now() + PLACE_MS;
    } catch (err) {
      if (at !== tray.place) return;
      if (err instanceof HttpError && err.status === 400) known = true;
      else next.place = Math.min(next.place, Date.now() + AGAIN_MS);
    }
    show();
  });
  const forecast = oneAtATime(async () => {
    const at = tray.place;
    try {
      const f = withDaysNow(await loadForecast(at.lat, at.lon, tray.source, tray.googleKey, undefined, t));
      if (at !== tray.place) return;
      current = { temp: f.current.temp ?? null, code: f.current.code ?? null };
    } catch (err) {
      ours(err);
      next.forecast = Math.min(next.forecast, Date.now() + 60_000);
    }
    show();
  });

  /* ---------- When ---------- */

  const rounds = { warnings, extras, rules, place, forecast };
  const every = { warnings: WARNINGS_MS, extras: EXTRAS_MS, rules: RULES_MS, place: PLACE_MS, forecast: tray.googleKey ? GOOGLE_MS : FORECAST_MS };
  const next = { warnings: 0, extras: 0, rules: 0, place: 0, forecast: 0 };
  let last = Date.now();
  const look = () => {
    const now = Date.now();
    // It slept, or the clock was set: what is known is from before.
    const jumped = Math.abs(now - last - LOOK_MS) > 60_000;
    last = now;
    if (jumped) heardAt = host.even();
    for (const k of Object.keys(rounds) as (keyof typeof rounds)[]) {
      if (now < next[k] && !jumped) continue;
      next[k] = now + every[k];
      rounds[k]();
    }
  };
  /** As the page names it (lib/api/place-names), by our own outlines only. */
  const named = async (p: { lat: number; lon: number }) => nameOf(p, await squareAt(squareOf(p.lat, p.lon)), { metric: cfg?.units.distance === "km", spanish: note.lang === "es" }) ?? NAMELESS;
  /** The computer is here now. */
  let moves = 0;
  async function moved(lat: number, lon: number) {
    const far = haversineKm(tray.place, { lat, lon }) >= MIN_MOVE_KM;
    if (!far && tray.place.name !== NAMELESS) return;
    const mine = ++moves;
    const name = await Promise.race([named({ lat, lon }).catch(() => NAMELESS), new Promise<string>((r) => setTimeout(r, NAME_WAIT_MS, NAMELESS))]);
    if (mine !== moves || (!far && name === NAMELESS)) return;
    const spot = far ? { lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4 } : { lat: tray.place.lat, lon: tray.place.lon };
    tray = { ...tray, example: false, place: { ...spot, name, source: "gps" } };
    host.place?.(JSON.stringify(tray.place));
    if (cfg) cfg = { ...cfg, places: cfg.places.map((p) => (p.id === CURRENT_PLACE_ID ? { id: p.id, name, ...spot } : p)) };
    if (far) {
      here = current = null;
      known = false;
      host.log("the place moved");
    }
    shown = "";
    for (const k of Object.keys(rounds) as (keyof typeof rounds)[]) next[k] = 0;
    look();
  }
  Object.assign(globalThis, { moved: (lat: number, lon: number) => void moved(lat, lon) });

  heardAt = host.even();
  look();
  setInterval(look, LOOK_MS);
}

/** False: this isn't something to watch by, and the app keeps its page. */
Object.assign(globalThis, {
  refused: (tag: string) => unsure.get(tag)?.(false),
  /** False: it has got stuck, and the page has to watch. */
  well: () => host.even() - heardAt < STUCK_MS,
  /** The watcher is about to end: what was shown counts as shown. */
  settle: () => [...unsure.values()].forEach((done) => done(true)),
  start(site: string, saved: string): boolean {
    begin(site, JSON.parse(saved) as Record<string, string>);
    const note = JSON.parse(localStorage.getItem(WATCH_NOTE_KEY) ?? "null") as WatchNote | null;
    if (note?.v !== 1 || !note.appTells || (note.follows && !host.follows)) return false;
    watch(note);
    return true;
  },
});
