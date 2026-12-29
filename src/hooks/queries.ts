"use client";

/**
 * Data hooks. Query keys round coordinates to ~1 km so tiny GPS jitter
 * doesn't bust the cache (the place's warnings to ~100 m: their edges are
 * sharp); refetch intervals come from the mode registry so the active mode
 * polls its feeds hard while everything else idles.
 */
import { useContext, useMemo } from "react";
import { keepPreviousData, useQuery, useQueryClient, type QueryClient, type QueryFunctionContext } from "@tanstack/react-query";
import { getJson, HttpError } from "@/lib/api/http";
import { inTime } from "@/lib/in-time";
import { PollAs, usePageMode } from "./poll-as";
import { urlLocation } from "./use-url-sync";
import { COMMUNITY_ENABLED, IS_STATIC_BUNDLE } from "@/lib/platform";
import { forecastCode, keyTag, standsIn } from "@/lib/forecast-code";
import { translator } from "@/lib/i18n/core";
import { currentLang } from "@/lib/i18n/use-t";
import type { AlertSource, AlertsResponse, GnssResponse, OutlookKind, RiversResponse, SpaceWeatherResponse } from "@/lib/api/types";
import type { StormCellsResponse } from "@/lib/feeds/storm-cells";
import type { StormEtaResponse } from "@/lib/storm-eta";
import type { StormReportsResponse } from "@/lib/feeds/storm-reports";
import { haversineKm, type LatLon } from "@/lib/geo";
import { cleanLocation, DEFAULT_LOCATION, MAX_GAUGE_RADIUS_KM, useAppStore } from "@/store/app-store";
import { pollFor, type Feed, type ModeId } from "@/modes/registry";
import { askedEarly, LSR_HOURS, peekEarly, placeAlertsPath, pointAlertsUrl, STORM_CELLS_PATH, stormReportsPath, whenRestAsked } from "@/lib/early";
import type { HazardsResponse } from "@/lib/feeds/hazards";
import { keepWarnings, keptKey, readKeptWarnings } from "@/lib/kept-warnings";
import { knownAt, newest } from "@/lib/warnings-age";
import { lastKnown, newestHazards, sameHazards, withOthers, POLYGON_EVENTS, type KnownAlerts, type SpotAnswer } from "@/lib/alerts";
import type { WeatherAlert } from "@/lib/api/types";
import { hearAnswer } from "@/lib/device-clock";
import { desktopBridge } from "@/lib/native/desktop";
import { trueNow } from "@/lib/feeds/true-time";

// Request URLs use the same rounding as their query keys, so nearby users share the CDN's cached response.
export const r2 = (v: number) => Math.round(v * 100) / 100;
/** For warnings, as the notifications ask for them: r2 can be 700 m off, on the other side of a warning's edge. */
const r3 = (v: number) => Math.round(v * 1000) / 1000;
export const r1 = (v: number) => Math.round(v * 10) / 10;
export const q4 = (v: number) => Math.round(v * 4) / 4;

export const qk = {
  /**
   * Includes the chosen source (and, for Google, which key), so switching never shows the wrong one.
   * Not the language: switching it mustn't refetch or lose the forecast saved for offline use (a
   * fallback notice catches up on the next refresh).
   */
  forecast: (p: LatLon) => {
    const { forecastSource, googleKey } = useAppStore.getState();
    return ["forecast", r2(p.lat), r2(p.lon), forecastSource, forecastSource === "google" ? keyTag(googleKey.trim()) : ""] as const;
  },
  air: (p: LatLon) => ["air", r2(p.lat), r2(p.lon)] as const,
  localAlerts: (p: LatLon) => ["alerts", "local", r3(p.lat), r3(p.lon)] as const,
  nationalAlerts: ["alerts", "national"] as const,
  kp: ["kp"] as const,
  news: ["news"] as const,
  newsStory: (id: string) => ["news", "story", id] as const,
  rivers: (p: LatLon) => ["rivers", r2(p.lat), r2(p.lon)] as const,
  gnss: (p: LatLon) => ["gnss", q4(p.lat), q4(p.lon)] as const,
  outlook: (day: number, kind: OutlookKind) => ["outlook", day, kind] as const,
  stormReports: (hours: number, end: number | null = null) => ["stormReports", hours, end] as const,
  stormCells: ["stormCells"] as const,
  tropical: ["tropical"] as const,
  recentPrecip: (p: LatLon) => ["recentPrecip", r2(p.lat), r2(p.lon)] as const,
  floodGauges: (p: LatLon, radiusKm: number) => ["floodGauges", r1(p.lat), r1(p.lon), radiusKm] as const,
  forecasterNotes: (p: LatLon) => ["forecasterNotes", r2(p.lat), r2(p.lon)] as const,
  forecastRecord: (p: LatLon) => ["forecast-record", r1(p.lat), r1(p.lon)] as const,
  climate: (p: LatLon) => ["climate", q4(p.lat), q4(p.lon)] as const,
  wildfires: (p: LatLon) => ["wildfires", q4(p.lat), q4(p.lon)] as const,
  session: ["session"] as const,
  spotterWarnings: ["spotterWarnings"] as const,
  chasers: ["chasers"] as const,
  posts: (params: Record<string, string>) => ["posts", params] as const,
};

/**
 * The last answer stays up while the next loads, but only for the same area:
 * another town's weather under this one's name is wrong, however briefly.
 * (The keys hold the coordinates after the name; about 25 km is a GPS drift
 * or a drive across town.)
 */
export function keepSameArea(loc: LatLon) {
  return <T>(last: T | undefined, query?: { queryKey: readonly unknown[] }): T | undefined => {
    const [, lat, lon] = query?.queryKey ?? [];
    return typeof lat === "number" && typeof lon === "number" && haversineKm({ lat, lon }, loc) < 25 ? last : undefined;
  };
}

export function usePoll(feed: Feed) {
  const open = usePageMode();
  const mode = useContext(PollAs) ?? open;
  const hydrated = useAppStore((s) => s.hydrated);
  const interval = pollFor(feed, mode);
  return { enabled: hydrated && interval !== false, refetchInterval: interval || undefined };
}

export function useForecast() {
  const loc = useAppStore((s) => s.location);
  const source = useAppStore((s) => s.forecastSource);
  const googleKey = useAppStore((s) => s.googleKey.trim());
  const { enabled, refetchInterval } = usePoll("forecast");
  // Google's free tier is per key (10,000 calls a month, 4 per refresh): refresh it at most every 30 minutes.
  const google = source === "google" && !!googleKey;
  return useQuery({
    queryKey: qk.forecast(loc),
    meta: { place: loc }, // for border-forecast.ts
    queryFn: async ({ signal }) => (await forecastCode()).loadForecast(loc.lat, loc.lon, source, googleKey, signal, translator(currentLang())),
    enabled,
    // After a failed load (the service busy, the connection gone), keep trying every minute
    // instead of waiting for the next scheduled refresh; while the NWS stands in, look for Open-Meteo every three.
    refetchInterval: (q) =>
      // Our own forecast can also be somebody's choice: then it has no notice, and nobody else is looked for.
      !enabled ? false : q.state.status === "error" ? 60_000 : q.state.data && standsIn(q.state.data) && (q.state.data.source !== "own" || q.state.data.notice) ? 3 * 60_000 : google && refetchInterval ? Math.max(refetchInterval, 30 * 60_000) : (refetchInterval ?? false),
    staleTime: google ? 30 * 60_000 : 5 * 60_000,
    placeholderData: keepSameArea(loc),
  });
}

export function useAirQuality(force = false) {
  const loc = useAppStore((s) => s.location);
  const hydrated = useAppStore((s) => s.hydrated);
  const { enabled, refetchInterval } = usePoll("air");
  return useQuery({
    queryKey: qk.air(loc),
    queryFn: async ({ signal }) => (await forecastCode()).fetchAirQuality(loc.lat, loc.lon, signal),
    enabled: hydrated && (enabled || force),
    // As the forecast: after a failed load, again every minute.
    refetchInterval: (q) => (q.state.status === "error" ? 60_000 : refetchInterval),
    staleTime: 15 * 60_000,
    placeholderData: keepSameArea(loc),
  });
}

/** The last answer, wherever it was for. The cache drops it half an hour after its place was left; on the road without a signal it's all there is, for as long as that takes. */
const lastAnswers = new WeakMap<QueryClient, SpotAnswer>();
/** Whether anybody has answered this page for any place. What the device kept is no answer. */
export const hasAnswered = (client: QueryClient) => lastAnswers.has(client);

/** An answer for the place, as the newest that is known of it. */
export const takeLocal = (client: QueryClient, loc: LatLon) => (answer: AlertsResponse) => {
  hearAnswer(answer);
  const before = client.getQueryState<AlertsResponse>(qk.localAlerts(loc));
  return withOthers(newest(answer, before, Date.now()), before);
};

/**
 * Asks for a place's alerts, and gives back the newest that is known of them: that may be what the page has already.
 * `anew`: a list from up to a minute ago won't do. `late`: gets what the weather service still says after our server has
 * answered for it, in the same way.
 */
export async function askLocalAlerts(client: QueryClient, loc: LatLon, { signal, anew = false, late }: { signal?: AbortSignal; anew?: boolean; late: (data: AlertsResponse) => void }): Promise<AlertsResponse> {
  const take = takeLocal(client, loc);
  const answer = await getJson<AlertsResponse>(`${placeAlertsPath(loc)}${anew ? "&now=1" : ""}`, { signal, helpings: { part: (d: AlertsResponse) => late(take(d)) } }).catch((err): AlertsResponse => {
    // The NWS answers 400 for places outside the area it covers: nothing failed, but it can't say there are no warnings there.
    if (err instanceof HttpError && err.status === 400) return { alerts: [], updated: new Date(trueNow()).toISOString(), covered: false };
    throw err;
  });
  return take(answer);
}

const PARTIAL_AGAIN_MS = 30_000;
/** After neither the weather service nor our server answered: about as soon. Each device has its own time for it, so that they don't all ask a server that's just back in the same second. */
const FAILED_AGAIN_MS = 30_000 * (0.75 + Math.random() * 0.5);

/** Notes an answer for whoever loses its place or the connection later. */
export const keepLocal = (client: QueryClient, loc: LatLon) => (data: AlertsResponse) => {
  const at = knownAt({ data, dataUpdatedAt: Date.now() });
  lastAnswers.set(client, { ...data, asked: loc, at });
  keepWarnings(qk.localAlerts(loc), at, data);
  return data;
};

/** When the last answer came for a place left meanwhile. */
const LATE = ["late"];
/** Puts an answer there that isn't the page's own question's. Of a place left meanwhile, it isn't noted once the open one's is. */
export const putLocal = (client: QueryClient, loc: LatLon) => (data: AlertsResponse) => {
  client.setQueryData(qk.localAlerts(loc), data);
  const open = `${qk.localAlerts(useAppStore.getState().location)}`;
  const left = `${qk.localAlerts(loc)}` !== open;
  if (left) client.setQueryData(LATE, Date.now());
  if (!left || keptKey !== open) keepLocal(client, loc)(data);
};

const localAlertsQuery = (client: QueryClient, loc: LatLon) => ({
  queryKey: qk.localAlerts(loc),
  queryFn: async ({ signal }: { signal: AbortSignal }) =>
    keepLocal(client, loc)(
      await askLocalAlerts(client, loc, { signal, late: putLocal(client, loc) }).catch((err) => {
        // Refused as the page opens: what the device kept is there before the page says that nobody can check. (While they're only slow, app/providers waits.)
        if (!signal.aborted && !hasAnswered(client)) showKeptWarnings(client, loc);
        throw err;
      }),
    ),
  // Back from another spot that was asked for since: at once, that answer may have what this one doesn't.
  staleTime: () => (`${qk.localAlerts(lastAnswers.get(client)?.asked ?? loc)}` !== `${qk.localAlerts(loc)}` ? 0 : 60_000),
});

export const STORM_WARNINGS = POLYGON_EVENTS.filter((event) => event.endsWith("Warning"));

/**
 * With a storm's warning for the place that opens, its answer is read before React has drawn anything. An effect would
 * be late: it waits for the first drawing, and on a return visit all code is there, so that one has the whole radar in
 * it. The head's script has asked already (lib/opening-boot); a look at the words is enough to know. Without such a
 * warning nothing is read here, and the page goes its usual way: reading first held the forecast up.
 * `saved`: the settings as they lie in storage, which the store reads only after that.
 */
export async function readWarningsFirst(client: QueryClient, saved: string | null): Promise<void> {
  let place = DEFAULT_LOCATION;
  try {
    place = cleanLocation((JSON.parse(saved ?? "{}") as { state?: { location?: unknown } } | null)?.state?.location) ?? place;
  } catch {
    /* unreadable: the app starts with its defaults then */
  }
  // A link to another place opens there.
  place = urlLocation(new URLSearchParams(window.location.search), place) || place;
  const words = await peekEarly(pointAlertsUrl(`${r3(place.lat).toFixed(3)},${r3(place.lon).toFixed(3)}`));
  if (words && STORM_WARNINGS.some((event) => words.includes(`"${event}"`))) await client.prefetchQuery(localAlertsQuery(client, place));
}

export function useLocalAlerts() {
  const loc = useAppStore((s) => s.location);
  const { enabled, refetchInterval } = usePoll("localAlerts");
  const client = useQueryClient();
  return useQuery({
    ...localAlertsQuery(client, loc),
    enabled,
    // After a failure, or with something missing (`partial`), it's asked for again sooner.
    refetchInterval: ({ state }) => (refetchInterval && state.error ? FAILED_AGAIN_MS : state.data?.partial && refetchInterval ? PARTIAL_AGAIN_MS : refetchInterval),
    // The desktop app's icon tells the place's warning while the window is out of sight, too.
    refetchIntervalInBackground: !!desktopBridge(),
  });
}

/**
 * Opened without a signal, the page shows the warnings it had for the place when it was closed, with their age: only
 * while it has no list yet (app/providers waits three seconds for one, or until the first question is refused).
 */
export function showKeptWarnings(client: QueryClient, location: LatLon = useAppStore.getState().location) {
  const key = qk.localAlerts(location);
  const kept = !client.getQueryData(key) && readKeptWarnings(key, location, Date.now());
  if (kept) client.setQueryData<AlertsResponse>(key, kept.data, { updatedAt: kept.at });
}

/** The place's answer from useLocalAlerts, as far as it has one. */
type OwnAnswer = { data?: AlertsResponse; dataUpdatedAt: number };

/** The place's alerts to show (`useKnownAlerts`). */
export const useAlertsHere = (): WeatherAlert[] => useKnownAlerts(useLocalAlerts()).here;

const NOTHING_YET: KnownAlerts = { here: [], around: [], answered: false, latest: undefined };

/**
 * What's known of the place's alerts: its own answer, and until that is here, can't be had or is older than another
 * spot's, what the last answers say of it (`lastKnown`). So nobody loses a warning while their position is refreshed.
 */
export function useKnownAlerts({ data, dataUpdatedAt }: OwnAnswer): KnownAlerts {
  const client = useQueryClient();
  const loc = useAppStore((s) => s.location);
  // Until the saved settings are read, `loc` is the place the app starts with, not the person's: an answer that's here
  // already (readWarningsFirst) may cover both, and would be shown, or read out, for the wrong one.
  // With no storage there's nothing to read (app/providers: restoreStores).
  const read = useAppStore((s) => s.hydrated) || !useAppStore.persist;
  // The answer for a place left meanwhile may have a warning that holds this one too, or say that one is over: then it's looked at again.
  const { data: late = 0 } = useQuery<number>({ queryKey: LATE, enabled: false });
  return useMemo(() => (late >= 0 && read ? knownAlerts(client, loc, { data, dataUpdatedAt }) : NOTHING_YET), [read, late, client, loc, data, dataUpdatedAt]);
}

export function knownAlerts(client: QueryClient, loc: LatLon, own: OwnAnswer | undefined = client.getQueryState<AlertsResponse>(qk.localAlerts(loc))): KnownAlerts {
  // None is from after now: a clock that was fast is put right, and the next answers would count as older than it.
  const upToNow = (at: number) => Math.min(at, Date.now());
  const cached = client.getQueryCache().findAll({ queryKey: ["alerts", "local"], predicate: (q) => q.state.data != null });
  const answers = cached.map(({ queryKey, state }): SpotAnswer => {
    const [, , lat, lon] = queryKey as ReturnType<typeof qk.localAlerts>;
    return { ...(state.data as AlertsResponse), asked: { lat, lon }, at: upToNow(knownAt(state as OwnAnswer)) };
  });
  const last = lastAnswers.get(client);
  return lastKnown(last ? [...answers, { ...last, at: upToNow(last.at) }] : answers, loc, own?.data && { ...own.data, asked: loc, at: upToNow(knownAt(own)) });
}

/** Storm-based warnings from our server's copy of the country's list, while the weather service is slow to answer for the place (./early-warnings). */
export const useEarlyWarnings = (loc: LatLon, enabled: boolean) =>
  useQuery({
    queryKey: ["early", loc.lat, loc.lon],
    queryFn: async ({ client }) => {
      // It has this long; most of the time that's enough.
      await new Promise((r) => setTimeout(r, 400));
      return client.getQueryData(qk.localAlerts(loc)) ? null : (await import("./early-warnings")).earlyWarnings(client, loc);
    },
    enabled: enabled && !IS_STATIC_BUNDLE,
    staleTime: Infinity,
  }).data;

/** An answer for the whole country, as the newest that is known of it. */
export const takeNational = (client: QueryClient) => (answer: AlertsResponse) => {
  hearAnswer(answer);
  return newest(answer, client.getQueryState<AlertsResponse>(qk.nationalAlerts), Date.now());
};

const nationalQuery = (client: QueryClient) => ({
  queryKey: qk.nationalAlerts,
  queryFn: async ({ signal }: { signal: AbortSignal }) => {
    const take = takeNational(client);
    return take(await getJson<AlertsResponse>("/api/alerts?scope=national", { signal, timeoutMs: 25_000, helpings: { part: (late: AlertsResponse) => void client.setQueryData(qk.nationalAlerts, take(late)) } }));
  },
});

export function useNationalAlerts(force = false) {
  const hydrated = useAppStore((s) => s.hydrated);
  const { enabled, refetchInterval } = usePoll("nationalAlerts");
  return useQuery({
    ...nationalQuery(useQueryClient()),
    enabled: hydrated && (enabled || force),
    refetchInterval: refetchInterval ?? (force ? 60_000 : undefined),
    staleTime: 40_000,
  });
}

export const US_HAZARDS = ["nws", "spc", "wpc"] as const;
export const FOREIGN_HAZARDS = ["eccc", "dwd"] as const;
/**
 * Whether Germany's warnings come to Radar by the old way (feeds/hazards.ts): only while the new one, by which every other
 * country's come (lib/world), can't be had. The map's layer of those says so. On the maps without that layer (Daily's,
 * Professional's, on air) they always come by the old way. No version of the app, no bad hour of our server and no map may
 * be without warnings that were there before.
 */
export const OLD_GERMANY = ["old"];
export const useOldGermany = () => useQuery({ queryKey: OLD_GERMANY, enabled: false }).data;
/** The app on a phone loads the map itself, on battery and maybe a slow connection: it asks less often. */
export const HAZARDS_MS = IS_STATIC_BUNDLE ? 5 * 60_000 : 2 * 60_000;

/** One source's list of hazards. */
export const hazardsOf = (source: AlertSource) => ({
  queryKey: ["hazards", source] as const,
  queryFn: async ({ signal, client, queryKey }: QueryFunctionContext) => {
    // A slow phone may need most of a minute for the US map.
    const before = client.getQueryState<HazardsResponse>(queryKey);
    const next = await getJson<HazardsResponse>(`/api/hazards?sources=${source}`, {
      signal,
      timeoutMs: source === "nws" ? 60_000 : 40_000,
      // At the start, what's around the place is drawn before the rest of the country is here. Only of the US map: other
      // countries' lists also say that there are no warnings, which half a list can't.
      helpings: { near: useAppStore.getState().location, part: source !== "nws" || before?.data ? undefined : (data) => void client.setQueryData(queryKey, data) },
    });
    const now = client.getQueryState<HazardsResponse>(queryKey);
    const last = now?.data?.part ? before : now;
    const answer = newestHazards(next, last?.data);
    if (!answer.failed.length && !answer.read) return answer;
    // When that code can't be had, an answer with nothing in it counts as none: the page keeps the list it has.
    const kept = await import("@/lib/hazards-kept").catch((err: unknown) => {
      if (last?.data && !answer.alerts.length) throw err;
      return null;
    });
    return kept ? kept.keepFailedSources(answer, last?.data, last?.dataUpdatedAt ?? 0) : answer;
  },
  structuralSharing: sameHazards,
});

/** Environment Canada's warnings, for a place in Canada: on every page, not only with the radar's map. */
export function useCanadaWarnings(enabled: boolean) {
  const hydrated = useAppStore((s) => s.hydrated);
  return useQuery({ ...hazardsOf("eccc"), enabled: hydrated && enabled, refetchInterval: HAZARDS_MS, staleTime: 90_000 });
}

/**
 * Canada's and Germany's warnings as Radar's map left them: nothing is asked for here. Germany's only while they come by the old way there: a place's page has them from lib/world, and once is enough. The US ones stay out: the
 * place's own answer and the national list have those.
 */
export function useForeignHazards(): { data?: Pick<HazardsResponse, "alerts" | "kept">; dataUpdatedAt: number } {
  const shown = useAppStore((s) => s.radar.intlAlerts);
  const canada = useQuery({ ...hazardsOf("eccc"), enabled: false });
  const germany = useQuery({ ...hazardsOf("dwd"), enabled: false });
  const old = useOldGermany();
  const here = [canada, germany].filter((q) => shown && q.data && (old || q === canada));
  const [ours, theirs] = shown ? [canada.data, old ? germany.data : null] : [];
  const data = useMemo(() => {
    const lists = [ours, theirs].filter((d) => d != null);
    return lists.length ? { alerts: lists.flatMap((d) => d.alerts).sort((a, b) => b.rank - a.rank), kept: Object.assign({}, ...lists.map((d) => d.kept)) as HazardsResponse["kept"] } : undefined;
  }, [ours, theirs]);
  return { data, dataUpdatedAt: here.length ? Math.min(...here.map((q) => q.dataUpdatedAt)) : 0 };
}

/** One key and request for the gauges, shared by the hook and the angler mode's prefetch. */
export function riversQuery(loc: LatLon, radius: number) {
  const radiusKm = Math.round(Math.min(MAX_GAUGE_RADIUS_KM, radius));
  return {
    queryKey: [...qk.rivers(loc), radiusKm],
    queryFn: ({ signal }: { signal: AbortSignal }) => getJson<RiversResponse>(`/api/rivers?lat=${r2(loc.lat)}&lon=${r2(loc.lon)}&radiusKm=${radiusKm}`, { signal, timeoutMs: 25_000 }),
  };
}

const reportChanges = inTime(() => import("@/lib/report-changes"));
export const stormReportsQuery = (hours: number, end: number | null) => ({
  queryKey: qk.stormReports(hours, end),
  queryFn: async ({ signal, client }: { signal: AbortSignal; client: QueryClient }) => {
    const [path, get] = [stormReportsPath(hours, end), <T>(p: string) => getJson<T>(p, { signal, timeoutMs: 25_000 })];
    const before = end != null ? undefined : client.getQueryData<StormReportsResponse>(qk.stormReports(hours, end));
    // Asked again, only what's new comes over the line. The code for that comes with the first such question; without it, or when it takes too long, the whole list does.
    const changes = before?.version ? await reportChanges() : null;
    return changes ? changes.newestReports(path, before, get) : get<StormReportsResponse>(path);
  },
  staleTime: end != null ? Infinity : 60_000,
});

const stormCellsQuery = {
  queryKey: qk.stormCells,
  queryFn: ({ signal }: { signal: AbortSignal }) => getJson<StormCellsResponse>(STORM_CELLS_PATH, { signal, timeoutMs: 25_000 }),
  staleTime: 60_000,
};

/** Latest NEXRAD storm-cell attributes (hail, rotation, motion). */
export function useStormCells(enabled: boolean) {
  const { enabled: polling, refetchInterval } = usePoll("stormCells");
  return useQuery({
    ...stormCellsQuery,
    enabled: enabled && polling,
    refetchInterval,
    placeholderData: keepPreviousData,
  });
}

export interface SessionUser {
  id: string;
  username: string;
  displayName: string;
  avatarHue: number;
  avatarUrl: string | null;
  moderator: boolean;
  suspendedUntil: number | null;
}

export function useSession() {
  return useQuery({
    queryKey: qk.session,
    queryFn: ({ signal }) => getJson<{ user: SessionUser | null }>("/api/auth/me", { signal }).then((r) => r.user),
    enabled: COMMUNITY_ENABLED,
    staleTime: 5 * 60_000,
  });
}

/**
 * Warm the caches a mode needs (called on mode-tab hover/focus) so the
 * switch renders with data instead of skeletons.
 */
export function prefetchMode(qc: QueryClient, mode: ModeId, loc: LatLon) {
  const opts = { staleTime: 60_000 };
  if (mode === "air") void qc.prefetchQuery({ queryKey: qk.air(loc), queryFn: async ({ signal }) => (await forecastCode()).fetchAirQuality(loc.lat, loc.lon, signal), ...opts });
  if (mode === "severe" || mode === "professional") void qc.prefetchQuery({ ...nationalQuery(qc), ...opts });
  if (mode === "drone") {
    void qc.prefetchQuery({ queryKey: qk.kp, queryFn: ({ signal }) => getJson<SpaceWeatherResponse>("/api/space-weather", { signal }), ...opts });
    void qc.prefetchQuery({ queryKey: qk.gnss(loc), queryFn: ({ signal }) => getJson<GnssResponse>(`/api/gnss?lat=${q4(loc.lat)}&lon=${q4(loc.lon)}`, { signal }), ...opts });
  }
  if (mode === "angler") void qc.prefetchQuery({ ...riversQuery(loc, useAppStore.getState().radiusKm), ...opts });
}

/**
 * Reads the reports and storms the page asks for itself (lib/opening-boot: at once on a wide screen, while the radar's
 * code is still on its way, else as soon as that's in). They decide which tab its panel opens on: there when it's
 * drawn first, it doesn't change tabs a moment later.
 */
export function readEarlyStorms(qc: QueryClient): () => void {
  const read = () => {
    if (askedEarly(stormReportsPath(LSR_HOURS))) void qc.prefetchQuery(stormReportsQuery(LSR_HOURS, null));
    if (askedEarly(STORM_CELLS_PATH)) void qc.prefetchQuery(stormCellsQuery);
  };
  read();
  return whenRestAsked(read);
}

/** Strong radar storms heading for the selected location within the hour (every 2 minutes while the page shows). */
export function useIncomingStorms(enabled = true) {
  const loc = useAppStore((s) => s.location);
  const hydrated = useAppStore((s) => s.hydrated);
  return useQuery({
    queryKey: ["stormEta", r2(loc.lat), r2(loc.lon)] as const,
    queryFn: ({ signal }) => getJson<StormEtaResponse>(`/api/storm-eta?lat=${r2(loc.lat)}&lon=${r2(loc.lon)}`, { signal }),
    enabled: hydrated && enabled,
    refetchInterval: 2 * 60_000,
    staleTime: 60_000,
  });
}

