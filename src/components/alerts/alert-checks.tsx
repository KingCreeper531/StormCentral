"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { qk, useSession } from "@/hooks/queries";
import { onNewAlert } from "@/hooks/new-alerts";
import { usePart } from "@/hooks/use-part";
import { isExample } from "@/lib/first-visit";
import { getJson } from "@/lib/api/http";
import type { AlertsResponse } from "@/lib/api/types";
import { checkAsks } from "@/lib/alerting/asks";
import { ALARM_KEY, checkWarnings, TOLD_KEYS, type EngineIO } from "@/lib/alerting/engine";
import { canadaLangOf } from "@/lib/canada-details";
import { deviceLangs } from "@/lib/i18n/lang";
import { ownTime, trueNow } from "@/lib/feeds/true-time";
import type { BlockedUserDto } from "@/lib/community";
import { useLang } from "@/lib/i18n/use-t";
import { desktopBridge } from "@/lib/native/desktop";
import { nativeAlerts, nativeAlertsAvailable } from "@/lib/native/storm-alerts";
import { askIfNeverAsked, nativePermission, showNativeNotification } from "@/lib/alerting/notify-native";
import { announcePermission, PERMISSION_EVENT, replaceWebNotification, showWebNotification, subscribePermission, webPermission } from "@/lib/alerting/notify-web";
import { type WatchConfig } from "@/lib/alerting/types";
import { placesFor } from "@/lib/alerting/my-place";
import { oneAtATime, roundKeys, ROUNDS, type Round } from "@/lib/alerting/watch";
import { toldHere } from "@/lib/push/told-here";
import { readShared, writeShared } from "@/lib/native/runner-bridge";
import { untilThere } from "@/lib/until-there";
import { COMMUNITY_ENABLED, isNativeApp } from "@/lib/platform";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { useMyPlaceStore } from "@/store/my-place-store";

const loadKeeping = untilThere(() => import("./keep-my-place").then((m) => m.KeepMyPlace));
/** Android's background checks go by what this hands them: asked for with the page, for that app alone. */
const loadWidget = untilThere(() => import("./keep-widget").then((m) => m.KeepWidget), true);

type MoreChecks = typeof import("./more-checks");
let more: MoreChecks | undefined;
let coming: Promise<MoreChecks> | undefined;
/** The checks beside the warnings' (custom alerts, lightning, rain, the briefing), which only some have on: their code comes when one is, or once the page is quiet (./alert-watcher). A warning never waits for it. */
export const moreChecks = () => (coming ??= untilThere(() => import("./more-checks"), true)().then((m) => (more = m)));
const waits = new Set<() => void>();
/** A round whose turn came before the code did: once, as soon as it's there. */
function onceThere(round: () => void) {
  if (!waits.size)
    void moreChecks().then(() => {
      const all = [...waits];
      waits.clear();
      for (const run of all) run();
    });
  waits.add(round);
}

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
  const native = useSyncExternalStore(
    () => () => {},
    isNativeApp,
    () => false,
  );
  const { Part: KeepMyPlace } = usePart(loadKeeping, !!cfg);
  const { Part: KeepWidget } = usePart(loadWidget, native && !!cfg);
  useEffect(() => {
    cfgRef.current = cfg;
  });

  const enabled = !!cfg?.settings.enabled;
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
        if (!more) return onceThere(extras);
        const { checkExtras } = more;
        await run((io) => checkExtras(c, { ...io, country }, asks.extras, want));
      });
      let rulesMissed = false;
      const rules = oneAtATime(async () => {
        const c = cfgRef.current;
        if (!c || stopped || !c.rules.some((r) => r.enabled) || c.settings.custom === false) return;
        rulesMissed = !active();
        if (rulesMissed) return;
        if (!more) return onceThere(rules);
        const { checkRules, heldAbroad } = more;
        await run((io) => checkRules(c, { ...io, country, abroad: (p) => heldAbroad(qc, p, io.now()), fetchWater: async (place) => (await import("./water-for")).waterFor(qc, place) }));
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
          // Their next turn can be half an hour away.
          if (rulesMissed) rules();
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

  return (
    cfg && (
      <>
        {KeepMyPlace && <KeepMyPlace />}
        {KeepWidget && <KeepWidget cfg={cfg} />}
      </>
    )
  );
}
