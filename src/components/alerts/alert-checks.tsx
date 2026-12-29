"use client";

import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { knownAlerts, qk, useSession } from "@/hooks/queries";
import { onNewAlert } from "@/hooks/new-alerts";
import { useOutlineHere } from "@/hooks/use-in48";
import { usePart } from "@/hooks/use-part";
import { isExample } from "@/lib/first-visit";
import { knownAt } from "@/lib/warnings-age";
import { getJson } from "@/lib/api/http";
import type { Forecast } from "@/lib/api/open-meteo";
import type { AlertsResponse } from "@/lib/api/types";
import { checkAsks, withDaysNow } from "@/lib/alerting/asks";
import { ALARM_KEY, checkRules, checkWarnings, forPhoneClock, TOLD_KEYS, widgetSnapshot, type EngineIO, type WidgetSnapshot } from "@/lib/alerting/engine";
import { saysAll } from "@/lib/alerting/known-list";
import { warnedByCanada } from "@/lib/canada";
import { canadaLangOf } from "@/lib/canada-details";
import { deviceLangs } from "@/lib/i18n/lang";
import { ownTime, trueNow } from "@/lib/feeds/true-time";
import { checkActivity, checkBriefing, checkLightning, checkRainSoon, checkSpotterReports, checkStorms, type ExtrasIO } from "@/lib/alerting/extras";
import type { BlockedUserDto } from "@/lib/community";
import { translator, type Lang } from "@/lib/i18n/core";
import { useLang } from "@/lib/i18n/use-t";
import { desktopBridge } from "@/lib/native/desktop";
import { nativeAlerts, nativeAlertsAvailable } from "@/lib/native/storm-alerts";
import { askIfNeverAsked, nativePermission, showNativeNotification } from "@/lib/alerting/notify-native";
import { announcePermission, PERMISSION_EVENT, replaceWebNotification, showWebNotification, subscribePermission, webPermission } from "@/lib/alerting/notify-web";
import { CURRENT_PLACE_ID, type WatchConfig } from "@/lib/alerting/types";
import { placesFor } from "@/lib/alerting/my-place";
import { oneAtATime, roundKeys, ROUNDS, type Round } from "@/lib/alerting/watch";
import { toldHere } from "@/lib/push/told-here";
import { readShared, syncRunner, writeShared } from "@/lib/native/runner-bridge";
import { storedForecast } from "@/lib/stored-forecast";
import { NAMELESS } from "@/lib/nameless";
import { untilThere } from "@/lib/until-there";
import { COMMUNITY_ENABLED, isNativeApp } from "@/lib/platform";
import type { ClimateResponse } from "@/lib/feeds/climate";
import type { ForecasterNotesResponse } from "@/lib/feeds/forecaster-notes";
import { widgetNote } from "@/lib/widget-note";
import type { wordNear } from "@/hooks/word-near";
import { forecastSource } from "@/lib/forecast-sources";
import { selectActiveTheme, useAddonsStore } from "@/store/addons-store";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore, type AppLocation } from "@/store/app-store";
import { useMyPlaceStore } from "@/store/my-place-store";

/** What makes a place one's own. Until it's here the town on the screen is watched, as before there was one. */
const loadKeeping = untilThere(() => import("./notify-me"));
const loadNames = () => import("../shell/names-later").then((m) => m.NamesLater);

const WARNING_EVERY_MS = 2 * 60_000;
/** In the desktop apps, where a minimized window's page rests: its own question every minute, which told of a new warning at once, rests with it. An answer is kept for a minute from when it came (lib/feeds/alerts), and it can take a few seconds to come: a round sooner than that would get the old one again. */
const WARNING_EVERY_DESKTOP_MS = 65_000;
const RULES_EVERY_MS = 30 * 60_000;
/** Lightning, nearby reports and the briefing (each fetches only when it has something to do). */
const EXTRAS_EVERY_MS = 5 * 60_000;
/** How long settings stay as they are before the checks that go by them run again. */
const SETTLE_MS = 1500;
const KV_PREFIX = "stormcentral:alerts:kv:";
/** Engine state shared with the Android background runner, so a warning isn't announced twice. */
const SHARED_KV_KEYS = [...TOLD_KEYS, ALARM_KEY, "fired-rules", "lightning-at", "seen-reports", "briefing-day", "rain-notified", "rain-checked", "storms-seen", "activity-since"];
/** Checks the Android app may run natively (StormAlerts status().features); the page runs any it lacks while open. */
type NativeFeature = "canada" | "warnings" | "lightning" | "spotter" | "briefing" | "rain" | "storms" | "activity";
const LEGACY_NATIVE: NativeFeature[] = ["warnings", "lightning", "spotter", "briefing"];

/** The engine's view of the stores: one's own place, the saved ones and, for whom that is watched, the town on the screen. */
export function useWatchConfig(): WatchConfig | null {
  const alertsHydrated = useAlertsStore((s) => s.hydrated);
  const appHydrated = useAppStore((s) => s.hydrated);
  const hydrated = alertsHydrated && appHydrated;
  const places = useAlertsStore((s) => s.places);
  const settings = useAlertsStore((s) => s.settings);
  const rules = useAlertsStore((s) => s.rules);
  const mine = useMyPlaceStore();
  const location = useAppStore((s) => s.location);
  const exampleWatched = useAppStore((s) => s.exampleWatched);
  const units = useAppStore((s) => s.units);
  const drone = useAppStore((s) => s.drone);
  const clock = useAppStore((s) => s.clock);
  // Nearby-report alerts need the spotter network, who's signed in and whom they blocked.
  const { data: session } = useSession();
  const blocked = useQuery({
    queryKey: ["blocks"],
    queryFn: ({ signal }) => getJson<{ blocked: BlockedUserDto[] }>("/api/blocks", { signal }).then((r) => r.blocked),
    enabled: COMMUNITY_ENABLED && !!session,
    staleTime: 10 * 60_000,
  }).data;
  const username = session?.username ?? null;
  const mutedKey = (blocked ?? []).map((b) => b.username).join(",");
  const lang = useLang();
  return useMemo(() => {
    if (!hydrated) return null;
    // Of the example's place (lib/first-visit) only those are told who were before: by the page, the phone and our server, which all go by this.
    return {
      settings,
      ...placesFor({ shown: location, example: isExample(location), exampleWatched, settings, mine, saved: places, rules }),
      units: { temp: units.temp, wind: units.wind, distance: units.distance, precip: units.precip },
      clock,
      drone: { altitudeM: drone.altitudeM, profileId: drone.profileId },
      community:
        COMMUNITY_ENABLED && typeof window !== "undefined"
          ? { url: window.location.origin, username, muted: mutedKey ? mutedKey.split(",") : [] }
          : null,
      // Radar storm tracking lives on our own server (the site, or the Windows app's local one).
      server: typeof window !== "undefined" && /^https?:$/.test(window.location.protocol) ? window.location.origin : null,
      lang,
    };
  }, [hydrated, places, mine, settings, rules, location, exampleWatched, units.temp, units.wind, units.distance, units.precip, clock, drone.altitudeM, drone.profileId, username, mutedKey, lang]);
}

/** The place the widget shows: one's own, once warnings are on, and else the one on the screen. */
export const widgetPlace = (cfg: WatchConfig, shown: AppLocation): AppLocation => {
  const own = cfg.settings.enabled && cfg.settings.watchCurrent && cfg.places.find((p) => p.id === CURRENT_PLACE_ID);
  return own && !own.example && !(own.lat === shown.lat && own.lon === shown.lon) ? { name: own.name, lat: own.lat, lon: own.lon, country: own.country, source: "search" } : shown;
};

/** The forecast as Daily has it, with the word and the temperature of an airport nearby once one has answered (hooks/use-now-word), and until when that's good; null where it changes neither. */
function withWord(qc: QueryClient, loc: AppLocation, f: Forecast, now: number): { f: Forecast; until: number | null } {
  const word = qc.getQueryData<Awaited<ReturnType<typeof wordNear>>>(["aviation", "word", loc.lat, loc.lon]);
  if (!word) return { f, until: null };
  const said = word.onto(f, now);
  const changed = said.current.temp !== f.current.temp || said.current.code !== f.current.code;
  return { f: said, until: changed && word.until > now && word.until < Infinity ? word.until : null };
}

/** The widget snapshot for a place from whatever the app has loaded, with today's highlight. */
export function buildWidget(qc: QueryClient, loc: AppLocation, unit: "F" | "C", lang: Lang = "en") {
  const now = trueNow();
  const loaded = qc.getQueryData<Forecast>(qk.forecast(loc));
  const f = loaded ? withDaysNow(loaded) : null;
  const local = knownAlerts(qc, loc).here;
  const climate = qc.getQueryData<ClimateResponse>(qk.climate(loc)) ?? null;
  const notes = qc.getQueryData<ForecasterNotesResponse>(qk.forecasterNotes(loc)) ?? null;
  const note = widgetNote(f, climate, notes, unit, now, translator(lang));
  const page = f && withWord(qc, loc, f, now);
  const widget = widgetSnapshot({ id: CURRENT_PLACE_ID, name: loc.name, lat: loc.lat, lon: loc.lon }, unit, page?.f ?? null, local, now, note, lang, page?.until);
  return { ...forPhoneClock(widget, now, ownTime(now)), warnings: widgetWarnings(qc, loc, f?.timezone ?? null) };
}

/** Whether the widget's silence about warnings means none, and since when: undefined while nobody has answered yet. */
function widgetWarnings(qc: QueryClient, loc: AppLocation, zone: string | null): WidgetSnapshot["warnings"] {
  const own = qc.getQueryState<AlertsResponse>(qk.localAlerts(loc));
  const unsure = { at: null, unsure: true } as const;
  if (!own?.data) return own?.error ? unsure : undefined;
  // Canada's are put there by the background check: this page's list isn't on the widget.
  if (own.data.covered === false) return warnedByCanada(loc, zone) ? undefined : null;
  return saysAll(own.data) ? { at: new Date(knownAt(own)).toISOString() } : unsure;
}

/** The forecast the app has loaded for a location, for Android's own code (lib/stored-forecast); null until there is one. */
function loadedForecast(qc: QueryClient, loc: AppLocation) {
  const f = qc.getQueryData<Forecast>(qk.forecast(loc));
  return f ? storedForecast(loc, withWord(qc, loc, withDaysNow(f), trueNow()).f, trueNow()) : null;
}

/**
 * What the widget gets with the settings. While another town is on the screen the page may have nothing of one's own: then
 * the widget keeps what it has, and the phone's own check brings the rest.
 */
function widgetOf(qc: QueryClient, cfg: WatchConfig, shown: AppLocation, unit: "F" | "C") {
  const place = widgetPlace(cfg, shown);
  const forecast = loadedForecast(qc, place);
  return [place === shown || forecast ? buildWidget(qc, place, unit, cfg.lang ?? "en") : null, forecast] as const;
}

/** What the checks ask, as both the page and the desktop app's watcher do (lib/alerting/asks). */
const asks = checkAsks({
  canadaLang: () => canadaLangOf(useAlertsStore.getState().settings.canadaLang, deviceLangs()),
});
const { changedAt, listAt } = asks;

export const pageIO: EngineIO = {
  now: trueNow,
  ...asks.engine,
  kvGet: (key) => {
    try {
      return localStorage.getItem(KV_PREFIX + key);
    } catch {
      return null;
    }
  },
  kvSet: (key, value) => {
    try {
      localStorage.setItem(KV_PREFIX + key, value);
    } catch {
      /* storage full or blocked: worst case a notification repeats */
    }
  },
  notify: (n) => showWebNotification(n, n.silent),
  turn: (tell) => toldHere(pageIO, tell),
  replace: (id, n, place) => replaceWebNotification(id, n, place ? ownTime((n ? changedAt : listAt)(place)) : Infinity),
  listAt,
};

/** The newer checks in the page: the same storage and notifier as the engine, plus lightning and reports. */
function extrasIO(io: EngineIO): ExtrasIO {
  return {
    now: io.now,
    fetchForecast: io.fetchForecast,
    fetchWarned: io.fetchWarned,
    ...asks.extras,
    kvGet: io.kvGet,
    kvSet: io.kvSet,
    notify: io.notify,
  };
}

/**
 * Android, app open: run the engine in the page and notify through Local
 * Notifications, reading and writing the runner's own storage so the runner
 * (which keeps checking while the app is closed) knows what was already sent.
 */
async function withNativeIO<T>(run: (io: EngineIO) => Promise<T>): Promise<T> {
  const store = new Map<string, string | null>();
  for (const k of SHARED_KV_KEYS) store.set(k, await readShared(k).catch(() => null));
  const dirty = new Set<string>();
  const io: EngineIO = {
    ...pageIO,
    kvGet: (k) => store.get(k) ?? null,
    kvSet: (k, v) => {
      store.set(k, v);
      dirty.add(k);
    },
    notify: (n) => showNativeNotification(n),
    replace: undefined,
    turn: undefined,
  };
  try {
    return await run(io);
  } finally {
    if (dirty.size) await writeShared(Object.fromEntries([...dirty].map((k) => [k, store.get(k) ?? ""]))).catch(() => {});
  }
}

/** Whether notifications are allowed, kept current (prompts, settings changes, returning to the app). */
function useNotificationsAllowed(native: boolean): boolean {
  const web = useSyncExternalStore(
    (cb) => (typeof window === "undefined" ? () => {} : subscribePermission(cb)),
    () => webPermission() === "granted",
    () => false,
  );
  const [nativeOk, setNativeOk] = useState(false);
  useEffect(() => {
    if (!native) return;
    let live = true;
    const read = () => void nativePermission(false).then((p) => live && setNativeOk(p === "granted"), () => {});
    read();
    window.addEventListener(PERMISSION_EVENT, read);
    document.addEventListener("visibilitychange", read);
    return () => {
      live = false;
      window.removeEventListener(PERMISSION_EVENT, read);
      document.removeEventListener("visibilitychange", read);
    };
  }, [native]);
  return native ? nativeOk : web;
}

/**
 * Runs the alert engine for the whole app (mounted once, by ./alert-watcher).
 * - Web and Windows: checks in the page. Only one tab runs it (Web Locks), and
 *   the Windows app keeps it running while hidden in the tray.
 * - Android: mirrors the config to the background runner, which checks while
 *   the app is closed; while it's open, asks the runner to check every 5 minutes.
 */
export function AlertChecks() {
  const cfg = useWatchConfig();
  const qc = useQueryClient();
  const cfgRef = useRef(cfg);
  // The first place after warnings were turned on, and the phone's own as it moves.
  const [home, settings, on] = [useMyPlaceStore((s) => s.home), useAlertsStore((s) => s.settings), !!cfg];
  const shown = useAppStore((s) => s.location);
  const outline = useOutlineHere();
  useEffect(() => {
    if (!on) return;
    let live = true;
    void loadKeeping().then((m) => {
      if (!live) return;
      m.adoptPlace();
      m.keepMyPlace();
    });
    return () => {
      live = false;
    };
  }, [on, home, settings, shown, outline]);
  // The phone's own goes on with it while another town is on the screen (else shell/location-follower does that), and gets its town's name.
  const follow = useAppStore((s) => s.followLocation) && settings.enabled && home?.source === "gps" && shown.source !== "gps";
  useEffect(() => {
    if (!on || !follow || !("geolocation" in navigator)) return;
    let stop: (() => void) | null = () => {};
    void import("@/lib/follow-phone").then((m) => stop && (stop = m.followPhone()), () => {});
    return () => {
      stop?.();
      stop = null;
    };
  }, [on, follow]);
  const nameless = home?.name === NAMELESS && shown.name !== NAMELESS;
  const { Part: Names } = usePart(loadNames, nameless);
  useEffect(() => {
    cfgRef.current = cfg;
  });

  // ── Android: keep the runner's copy (and the widget's seed data) current ──
  const location = useAppStore((s) => s.location);
  const unit = useAppStore((s) => s.units.temp);
  useEffect(() => {
    if (!isNativeApp() || !cfg) return;
    const t = setTimeout(() => {
      // Android's own checks can't tell which languages the page goes by.
      const settings = { ...cfg.settings, canadaLang: canadaLangOf(cfg.settings.canadaLang, deviceLangs()) };
      void syncRunner({ ...cfg, settings }, ...widgetOf(qc, cfg, location, unit))
        .catch(() => {})
        // Native notifications (0.4.3+): reschedule and check with the new settings.
        .then(() => (nativeAlertsAvailable() ? nativeAlerts.sync() : undefined))
        .catch(() => {});
    }, 800);
    return () => clearTimeout(t);
  }, [cfg, qc, location, unit]);

  // The widgets match the app's light/dark/system setting (a custom theme's base wins), clock and background choice.
  const themePref = useAppStore((s) => s.theme);
  const customBase = useAddonsStore((s) => selectActiveTheme(s)?.base);
  const widgetTheme = customBase ?? themePref;
  const clock = useAppStore((s) => s.clock);
  const widgetBg = useAppStore((s) => s.widgetBackground);
  const source = useAppStore((s) => s.forecastSource);
  const googleKey = useAppStore((s) => s.googleKey.trim());
  const hydrated = useAppStore((s) => s.hydrated);
  useEffect(() => {
    // After rehydration, so the saved choice isn't overwritten by the default.
    if (!isNativeApp() || !hydrated) return;
    void writeShared({
      theme: widgetTheme,
      clock,
      widgetBg,
      // The forecast source, so the widgets and the background runner use it while the app is closed.
      forecastSource: source,
      forecastModel: forecastSource(source).model ?? "",
      // Only while Google is chosen: otherwise the key has no business outside the app.
      googleKey: source === "google" ? googleKey : "",
    }).catch(() => {});
  }, [widgetTheme, clock, widgetBg, source, googleKey, hydrated]);

  // Refresh the widget whenever new warnings, a new forecast, climate table or forecaster discussion land for the selected location.
  useEffect(() => {
    if (!isNativeApp()) return;
    return qc.getQueryCache().subscribe((e) => {
      const kind = e.query.queryKey[0];
      if (e.type !== "updated" || e.action.type !== "success" || !cfgRef.current) return;
      if (kind !== "forecast" && kind !== "climate" && kind !== "forecasterNotes" && !(kind === "alerts" && e.query.queryKey[1] === "local")) return;
      const { location: shown, units } = useAppStore.getState();
      if (!qc.getQueryData<Forecast>(qk.forecast(widgetPlace(cfgRef.current, shown)))) return;
      void syncRunner(cfgRef.current, ...widgetOf(qc, cfgRef.current, shown, units.temp)).catch(() => {});
      if (kind !== "forecast" && kind !== "climate" && kind !== "forecasterNotes" && !(kind === "alerts" && e.query.queryKey[1] === "local") && !(kind === "aviation" && e.query.queryKey[1] === "word")) return;
      const loc = useAppStore.getState().location;
      if (!qc.getQueryData<Forecast>(qk.forecast(loc))) return;
      void syncRunner(cfgRef.current, buildWidget(qc, loc, useAppStore.getState().units.temp, cfgRef.current.lang ?? "en"), loadedForecast(qc, loc)).catch(() => {});
    });
  }, [qc]);

  const enabled = !!cfg?.settings.enabled;
  const native = useSyncExternalStore(
    () => () => {},
    isNativeApp,
    () => false,
  );
  const allowed = useNotificationsAllowed(native);
  // Only by how the switch stood when the app opened: whoever turns it on now is asked by the settings.
  const opened = useRef(false);
  useEffect(() => {
    if (!cfg || opened.current) return;
    opened.current = true;
    if (native && enabled) void askIfNeverAsked().then((asked) => asked && announcePermission(), () => {});
  }, [cfg, native, enabled]);
  // Android with native notifications: Android checks everything but custom alerts, open or closed.
  const nativeChecks = useSyncExternalStore(
    () => () => {},
    nativeAlertsAvailable,
    () => false,
  );
  // Which checks this Android build does natively (older builds: the original four).
  const [nativeFeatures, setNativeFeatures] = useState<NativeFeature[] | null>(null);
  useEffect(() => {
    if (!nativeChecks) return;
    let live = true;
    void nativeAlerts
      .status()
      .then((s) => live && setNativeFeatures(Array.isArray(s.features) ? (s.features as NativeFeature[]) : LEGACY_NATIVE))
      .catch(() => live && setNativeFeatures(LEGACY_NATIVE));
    return () => {
      live = false;
    };
  }, [nativeChecks]);
  // Null until it has said so: the page mustn't tell what Android tells too.
  const nativeKey = nativeChecks ? (nativeFeatures?.join(",") ?? null) : "";

  // A round whose settings changed runs right away: an extra switched on is told within seconds, not on its next turn.
  const rounds = useRef<{ run: Record<Round, () => void>; by: Record<Round, string> | null } | null>(null);
  const keys = useMemo(() => cfg && roundKeys(cfg), [cfg]);
  useEffect(() => {
    if (!keys) return;
    // After the last of a few quick changes (typing a time, stepping through distances).
    const t = setTimeout(() => {
      const r = rounds.current;
      if (!r) return;
      const changed = ROUNDS.filter((id) => r.by?.[id] !== keys[id]);
      r.by = keys;
      for (const id of changed) r.run[id]();
    }, SETTLE_MS);
    return () => clearTimeout(t);
  }, [keys]);

  // ── Run the engine in the page: web, Windows, and Android while open ──
  // Starts as soon as both the setting and the permission are on (the
  // permission prompt usually answers after the switch is flipped).
  useEffect(() => {
    if (!enabled || !allowed || nativeKey == null) return;
    let stopped = false;
    let release: (() => void) | null = null;
    const timers: ReturnType<typeof setInterval>[] = [];
    const cleanups: (() => void)[] = [];

    const start = () => {
      // Android checks only while the app is in front; the runner covers the rest.
      const active = () => !native || document.visibilityState === "visible";
      const run = (fn: (io: EngineIO) => Promise<unknown>) => (native ? withNativeIO(fn) : fn(pageIO));
      // Checks Android already runs natively are skipped here.
      const byNative = new Set(nativeKey ? (nativeKey.split(",") as NativeFeature[]) : []);
      const mine = (f: NativeFeature) => !byNative.has(f);
      const country = () => qc.getQueryData<AlertsResponse>(qk.nationalAlerts)?.alerts ?? [];
      const warnings = oneAtATime(async () => {
        const c = cfgRef.current;
        if (c && !stopped && active() && mine("warnings")) await run((io) => checkWarnings(c, io));
      });
      const extras = oneAtATime(async () => {
        const c = cfgRef.current;
        if (!c || stopped || !active()) return;
        const s = c.settings;
        const want = {
          lightning: !!s.lightning?.enabled && mine("lightning"),
          spotter: !!(s.spotter?.enabled && c.community) && mine("spotter"),
          briefing: !!s.briefing?.enabled && mine("briefing"),
          rain: !!s.rain?.enabled && mine("rain"),
          storms: !!s.storms?.enabled && !!c.server && mine("storms"),
          activity: !!(s.activity?.enabled && c.community?.username) && mine("activity"),
        };
        if (!Object.values(want).some(Boolean)) return;
        await run(async (io) => {
          const x = { ...extrasIO(io), country };
          if (want.lightning) await checkLightning(c, x).catch(() => {});
          if (want.spotter) await checkSpotterReports(c, x).catch(() => {});
          if (want.briefing) await checkBriefing(c, x).catch(() => {});
          if (want.rain) await checkRainSoon(c, x).catch(() => {});
          if (want.storms) await checkStorms(c, x).catch(() => {});
          if (want.activity) await checkActivity(c, x).catch(() => {});
        });
      });
      const rules = oneAtATime(async () => {
        const c = cfgRef.current;
        if (c && !stopped && active() && c.rules.some((r) => r.enabled) && c.settings.custom !== false) await run((io) => checkRules(c, { ...io, country, fetchWater: async (place) => (await import("./water-for")).waterFor(qc, place) }));
      });
      rounds.current = { run: { warnings, extras, rules }, by: cfgRef.current && roundKeys(cfgRef.current) };
      warnings();
      rules();
      extras();
      timers.push(setInterval(warnings, desktopBridge() ? WARNING_EVERY_DESKTOP_MS : WARNING_EVERY_MS), setInterval(rules, RULES_EVERY_MS), setInterval(extras, EXTRAS_EVERY_MS));
      // The page asks for its own place every minute, and for that long a round gets the same answer: what the page
      // just learned is told now, not two minutes on.
      cleanups.push(onNewAlert(qc, warnings));
      // The connection is back (lib/back-again too): one that was issued meanwhile for a saved place rings now.
      window.addEventListener("online", warnings);
      cleanups.push(() => window.removeEventListener("online", warnings));
      // Coming back to the Android app: check right away.
      if (native) {
        const onVisible = () => {
          if (document.visibilityState !== "visible") return;
          warnings();
          extras();
        };
        document.addEventListener("visibilitychange", onVisible);
        cleanups.push(() => document.removeEventListener("visibilitychange", onVisible));
      }
    };

    // One tab checks; the others wait for the lock (and take over if that tab closes).
    if (!native && typeof navigator !== "undefined" && navigator.locks) {
      void navigator.locks
        .request("stormcentral:alert-watcher", () => {
          if (stopped) return;
          start();
          return new Promise<void>((resolve) => (release = resolve));
        })
        .catch(() => {});
    } else {
      start();
    }
    return () => {
      stopped = true;
      rounds.current = null;
      timers.forEach(clearInterval);
      cleanups.forEach((f) => f());
      release?.();
    };
  }, [enabled, allowed, native, nativeKey, qc]);

  return nameless && Names ? <Names /> : null;
}
