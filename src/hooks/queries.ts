"use client";

/**
 * Data hooks. Query keys round coordinates to ~1 km so tiny GPS jitter
 * doesn't bust the cache (the place's warnings to ~100 m: their edges are
 * sharp); refetch intervals come from the mode registry so the active mode
 * polls its feeds hard while everything else idles.
 */
import { useContext, useMemo } from "react";
import { keepPreviousData, useInfiniteQuery, useQueries, useQuery, useQueryClient, type QueryClient, type QueryFunctionContext } from "@tanstack/react-query";
import { useState } from "react";
import { getJson, HttpError } from "@/lib/api/http";
import { inTime } from "@/lib/in-time";
import { PollAs, usePageMode } from "./poll-as";
import { useIn48 } from "./use-in48";
import { urlLocation } from "./use-url-sync";
import { COMMUNITY_ENABLED, IS_STATIC_BUNDLE } from "@/lib/platform";
import { fetchAirGrid, fetchAirQuality, fetchRecentPrecip, type GridVariable } from "@/lib/api/open-meteo";
import { keyTag, loadForecast, standsIn } from "@/lib/forecast-load";
import { translator } from "@/lib/i18n/core";
import type { WaterTempsResponse } from "@/lib/science/water-gauges";
import { currentLang } from "@/lib/i18n/use-t";
import type { AlertSource,
  AlertsResponse,
  GnssResponse,
  OutlookKind,
  OutlookResponse,
  ProductsResponse,
  RiversResponse,
  ScansResponse,
  SpaceWeatherResponse,
} from "@/lib/api/types";
import type { FeedResponse, PostDto } from "@/lib/community";
import type { StormCellsResponse } from "@/lib/feeds/storm-cells";
import type { StormEtaResponse } from "@/lib/storm-eta";
import type { StormReportsResponse } from "@/lib/feeds/storm-reports";
import type { TropicalResponse } from "@/lib/feeds/tropical";
import { bearingDeg, haversineKm, measuredFrom, type BBox, type LatLon } from "@/lib/geo";
import { cleanLocation, DEFAULT_LOCATION, MAX_GAUGE_RADIUS_KM, useAppStore } from "@/store/app-store";
import { pollAgain, pollFor, type Feed, type ModeId } from "@/modes/registry";
import type { IntlTimesResponse, NoaaTimesResponse } from "@/lib/feeds/radar";
import type { IntlRadarId } from "@/lib/radar/intl";
import { askedEarly, LSR_HOURS, noaaTimesPath, peekEarly, placeAlertsPath, pointAlertsUrl, STORM_CELLS_PATH, stormReportsPath, whenRestAsked } from "@/lib/early";
import { hasNormals } from "@/lib/climate";
import type { ClimateResponse } from "@/lib/feeds/climate";
import type { OutlookRecord } from "@/lib/auto-outlook/record-file";
import type { ForecastRecord } from "@/lib/forecast-record";
import { worstCategory, type FloodGaugesResponse } from "@/lib/feeds/flood-gauges";
import type { ForecasterNotesResponse } from "@/lib/feeds/forecaster-notes";
import type { WildfiresResponse } from "@/lib/feeds/wildfires";
import type { HazardsResponse } from "@/lib/feeds/hazards";
import { keepWarnings, readKeptWarnings } from "@/lib/kept-warnings";
import { knownAt, newest } from "@/lib/warnings-age";
import { joinHazards, keepFailedSources, lastKnown, newestHazards, sameHazards, withOthers, POLYGON_EVENTS, type KnownAlerts, type SpotAnswer } from "@/lib/alerts";
import type { AlertTextResponse } from "@/lib/feeds/alerts";
import type { NewsItem, NewsResponse, NewsStoryResponse } from "@/lib/feeds/news";
import type { PastWarnings } from "@/lib/feeds/past-warnings-parse";
import type { StormHistory } from "@/lib/feeds/storm-history";
import type { RecentWarnings } from "@/lib/feeds/recent-warnings";
import type { WhatCame } from "@/lib/what-came";
import type { WarningKey } from "@/lib/what-came-key";
import type { WeatherAlert } from "@/lib/api/types";
import type { SpotterWarningsResponse } from "@/lib/warngen/schema";
import type { ChasersResponse } from "@/lib/chasers";
import type { ChaserStreamsResponse } from "@/lib/chaser-streams";
import { hearAnswer } from "@/lib/device-clock";
import { trueNow } from "@/lib/feeds/true-time";

// Request URLs use the same rounding as their query keys, so nearby users share the CDN's cached response.
const r2 = (v: number) => Math.round(v * 100) / 100;
/** For warnings, as the notifications ask for them: r2 can be 700 m off, on the other side of a warning's edge. */
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r1 = (v: number) => Math.round(v * 10) / 10;
const q4 = (v: number) => Math.round(v * 4) / 4;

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
  airGrid: (b: BBox, v: GridVariable) => ["airGrid", v, b.west.toFixed(1), b.south.toFixed(1), b.east.toFixed(1), b.north.toFixed(1)] as const,
  localAlerts: (p: LatLon) => ["alerts", "local", r3(p.lat), r3(p.lon)] as const,
  nationalAlerts: ["alerts", "national"] as const,
  scans: (site: string, product: string, minutes: number, end: number | null = null) => ["scans", site, product, minutes, end] as const,
  products: (site: string) => ["products", site] as const,
  kp: ["kp"] as const,
  news: ["news"] as const,
  newsStory: (id: string) => ["news", "story", id] as const,
  pastWarnings: (lat: number, lon: number) => ["past-warnings", lat.toFixed(2), lon.toFixed(2)] as const,
  stormHistory: (lat: number, lon: number, date: string) => ["storm-history", lat.toFixed(2), lon.toFixed(2), date] as const,
  rivers: (p: LatLon) => ["rivers", r2(p.lat), r2(p.lon)] as const,
  gnss: (p: LatLon) => ["gnss", q4(p.lat), q4(p.lon)] as const,
  outlook: (day: number, kind: OutlookKind) => ["outlook", day, kind] as const,
  stormReports: (hours: number, end: number | null = null) => ["stormReports", hours, end] as const,
  stormCells: ["stormCells"] as const,
  tropical: ["tropical"] as const,
  typhoons: ["typhoons"] as const,
  recentPrecip: (p: LatLon) => ["recentPrecip", r2(p.lat), r2(p.lon)] as const,
  floodGauges: (p: LatLon, radiusKm: number) => ["floodGauges", r1(p.lat), r1(p.lon), radiusKm] as const,
  forecasterNotes: (p: LatLon) => ["forecasterNotes", r2(p.lat), r2(p.lon)] as const,
  forecastRecord: (p: LatLon) => ["forecast-record", r1(p.lat), r1(p.lon)] as const,
  climate: (p: LatLon) => ["climate", Math.round(p.lat * 4) / 4, Math.round(p.lon * 4) / 4] as const,
  wildfires: (p: LatLon) => ["wildfires", Math.round(p.lat * 4) / 4, Math.round(p.lon * 4) / 4] as const,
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
function keepSameArea(loc: LatLon) {
  return <T>(last: T | undefined, query?: { queryKey: readonly unknown[] }): T | undefined => {
    const [, lat, lon] = query?.queryKey ?? [];
    return typeof lat === "number" && typeof lon === "number" && haversineKm({ lat, lon }, loc) < 25 ? last : undefined;
  };
}

function usePoll(feed: Feed) {
  const open = usePageMode();
  const mode = useContext(PollAs) ?? open;
  const hydrated = useAppStore((s) => s.hydrated);
  const interval = pollFor(feed, mode);
  return { enabled: hydrated && interval !== false, refetchInterval: interval === false ? undefined : interval };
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
    queryFn: ({ signal }) => loadForecast(loc.lat, loc.lon, source, googleKey, signal, translator(currentLang())),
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
    queryFn: ({ signal }) => fetchAirQuality(loc.lat, loc.lon, signal),
    enabled: hydrated && (enabled || force),
    // As the forecast: after a failed load, again every minute.
    refetchInterval: (q) => (q.state.status === "error" ? 60_000 : (refetchInterval ?? false)),
    staleTime: 15 * 60_000,
    placeholderData: keepSameArea(loc),
  });
}

/**
 * Open-Meteo counts every grid point as one API call (free limit about 600 a
 * minute per IP), so the grid is small and snapped outward to whole degrees:
 * small pans reuse the cached grid instead of spending another ~80 calls.
 */
export function useAirGrid(view: BBox | null, variable: GridVariable, { pad = 0 }: { pad?: number } = {}) {
  // `pad` widens the sampled area by that fraction on each side, so small zooms and pans stay covered.
  const w = view ? (view.east - view.west) * pad : 0;
  const h = view ? (view.north - view.south) * pad : 0;
  const bbox = view && {
    west: Math.floor(view.west - w),
    south: Math.floor(view.south - h),
    east: Math.ceil(view.east + w),
    north: Math.ceil(view.north + h),
  };
  return useQuery({
    queryKey: bbox ? qk.airGrid(bbox, variable) : ["airGrid", "none"],
    queryFn: ({ signal }) => fetchAirGrid(bbox!, variable, 10, 8, signal),
    enabled: !!bbox,
    staleTime: 20 * 60_000,
    placeholderData: keepPreviousData,
  });
}

/** The last answer, wherever it was for. The cache drops it half an hour after its place was left; on the road without a signal it's all there is, for as long as that takes. */
const lastAnswers = new WeakMap<QueryClient, SpotAnswer>();

/**
 * Asks for a place's alerts, and gives back the newest that is known of them: that may be what the page has already.
 * `anew`: a list from up to a minute ago won't do. `late`: gets what the weather service still says after our server has
 * answered for it, in the same way.
 */
export async function askLocalAlerts(client: QueryClient, loc: LatLon, { signal, anew = false, late }: { signal?: AbortSignal; anew?: boolean; late: (data: AlertsResponse) => void }): Promise<AlertsResponse> {
  const take = (answer: AlertsResponse) => {
    hearAnswer(answer);
    const before = client.getQueryState<AlertsResponse>(qk.localAlerts(loc));
    return withOthers(newest(answer, before, Date.now()), before);
  };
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

const localAlertsQuery = (client: QueryClient, loc: LatLon) => ({
  queryKey: qk.localAlerts(loc),
  queryFn: async ({ signal }: { signal: AbortSignal }) => {
    const keep = (data: AlertsResponse) => {
      const at = knownAt({ data, dataUpdatedAt: Date.now() });
      lastAnswers.set(client, { ...data, asked: loc, at });
      keepWarnings(qk.localAlerts(loc), at, data);
      return data;
    };
    return keep(await askLocalAlerts(client, loc, { signal, late: (data) => void client.setQueryData(qk.localAlerts(loc), keep(data)) }));
  },
  // Back from another spot that was asked for since: at once, that answer may have what this one doesn't.
  staleTime: ({ state }: { state: { data?: AlertsResponse; dataUpdatedAt: number } }) => ((lastAnswers.get(client)?.at ?? 0) > knownAt(state) ? 0 : 60_000),
});

const STORM_WARNINGS = POLYGON_EVENTS.filter((event) => event.endsWith("Warning"));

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
  });
}

/**
 * Opened without a signal, the page shows the warnings it had for the place when it was closed, with their age: only
 * while it has no list yet (app/providers waits for one).
 */
export function showKeptWarnings(client: QueryClient) {
  const { location } = useAppStore.getState();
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
  return useMemo(() => (read ? knownAlerts(client, loc, { data, dataUpdatedAt }) : NOTHING_YET), [read, client, loc, data, dataUpdatedAt]);
}

export function knownAlerts(client: QueryClient, loc: LatLon, own: OwnAnswer | undefined = client.getQueryState<AlertsResponse>(qk.localAlerts(loc))): KnownAlerts {
  const cached = client.getQueryCache().findAll({ queryKey: ["alerts", "local"], predicate: (q) => q.state.data != null });
  const answers = cached.map(({ queryKey, state }): SpotAnswer => {
    const [, , lat, lon] = queryKey as ReturnType<typeof qk.localAlerts>;
    return { ...(state.data as AlertsResponse), asked: { lat, lon }, at: knownAt(state as OwnAnswer) };
  });
  const last = lastAnswers.get(client);
  return lastKnown(last ? [...answers, last] : answers, loc, own?.data && { ...own.data, asked: loc, at: knownAt(own) });
}

/** Calls `tell` when a place's answer has an alert that its answer before didn't have: one just issued or updated. */
export function onNewAlert(client: QueryClient, tell: () => void): () => void {
  const before = new WeakMap<object, AlertsResponse | undefined>();
  return client.getQueryCache().subscribe((e) => {
    if (e.type !== "updated" || e.query.queryKey[0] !== "alerts" || e.query.queryKey[1] !== "local") return;
    const data = e.query.state.data as AlertsResponse | undefined;
    if (e.action.type === "fetch") before.set(e.query, data);
    const had = before.get(e.query);
    if (e.action.type === "success" && had && data?.alerts.some((a) => !had.alerts.some((b) => b.id === a.id))) tell();
  });
}

/** The storm-based warnings in effect at a past time (the archive). */
export function useArchivedAlerts(at: number | null) {
  return useQuery({
    queryKey: ["alerts", "at", at] as const,
    queryFn: ({ signal }) => getJson<AlertsResponse>(`/api/alerts?at=${new Date(at!).toISOString()}`, { signal, timeoutMs: 25_000 }),
    enabled: at != null,
    staleTime: Infinity,
    retry: 1,
  });
}

/** An answer for the whole country, as the newest that is known of it. */
const takeNational = (client: QueryClient) => (answer: AlertsResponse) => {
  hearAnswer(answer);
  return newest(answer, client.getQueryState<AlertsResponse>(qk.nationalAlerts), Date.now());
};

const askingCountry = new WeakSet<QueryClient>();
/** Asks for the country's list without waiting for its turn, nor for one kept from a moment ago. One that fails changes nothing: the next turn asks again. */
export async function askNationalNow(client: QueryClient): Promise<void> {
  if (askingCountry.has(client)) return;
  askingCountry.add(client);
  const take = takeNational(client);
  const put = (answer: AlertsResponse) => void client.setQueryData(qk.nationalAlerts, take(answer));
  await getJson<AlertsResponse>("/api/alerts?scope=national&now=1", { timeoutMs: 25_000, helpings: { part: put } })
    .then(put, () => {})
    .finally(() => askingCountry.delete(client));
}

export function useNationalAlerts(force = false) {
  const hydrated = useAppStore((s) => s.hydrated);
  const { enabled, refetchInterval } = usePoll("nationalAlerts");
  const client = useQueryClient();
  return useQuery({
    queryKey: qk.nationalAlerts,
    queryFn: async ({ signal }) => {
      const take = takeNational(client);
      const part = (late: AlertsResponse) => void client.setQueryData(qk.nationalAlerts, take(late));
      return take(await getJson<AlertsResponse>("/api/alerts?scope=national", { signal, timeoutMs: 25_000, helpings: { part } }));
    },
    enabled: hydrated && (enabled || force),
    refetchInterval: refetchInterval ?? (force ? 60_000 : undefined),
    staleTime: 40_000,
  });
}

const US_HAZARDS = ["nws", "spc", "wpc"] as const;
const FOREIGN_HAZARDS = ["eccc", "dwd"] as const;
/** The app on a phone loads the map itself, on battery and maybe a slow connection: it asks less often. */
const HAZARDS_MS = IS_STATIC_BUNDLE ? 5 * 60_000 : 2 * 60_000;
/** The server keeps the US map ready (feeds/held-shapes.ts) and only sends it again when something changed. */
const US_MAP_MS = IS_STATIC_BUNDLE ? HAZARDS_MS : 60_000;

/** One source's list of hazards. */
const hazardsOf = (source: AlertSource) => ({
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
    return keepFailedSources(newestHazards(next, last?.data), last?.data, last?.dataUpdatedAt ?? 0);
  },
  structuralSharing: sameHazards,
});

/** Environment Canada's warnings, for a place in Canada: on every page, not only with the radar's map. */
export function useCanadaWarnings(enabled: boolean) {
  const hydrated = useAppStore((s) => s.hydrated);
  return useQuery({ ...hazardsOf("eccc"), enabled: hydrated && enabled, refetchInterval: HAZARDS_MS, staleTime: 90_000 });
}

/**
 * Every hazard polygon (watches, advisories, statements, marine, SPC/WPC
 * discussions, other countries' warnings) for the radar maps. Each source is
 * asked for on its own and drawn as it arrives (joinHazards). Polls gently:
 * these products change far less often than storm-based warnings. `us`: with
 * no US kind picked, only the other countries' warnings are asked for.
 */
export function useHazards(enabled: boolean, us = true) {
  const hydrated = useAppStore((s) => s.hydrated);
  const intl = useAppStore((s) => s.radar.intlAlerts);
  return useQueries({
    queries: [...(us ? US_HAZARDS : []), ...(intl ? FOREIGN_HAZARDS : [])].map((source) => ({
      ...hazardsOf(source),
      enabled: hydrated && enabled,
      // The US map isn't whole yet, or old: soon again.
      refetchInterval: ({ state: { data } }: { state: { data?: HazardsResponse } }) =>
        data?.failed.includes("nws") || data?.asOf || data?.part ? 10_000 : source === "nws" || !IS_STATIC_BUNDLE ? US_MAP_MS : HAZARDS_MS,
      staleTime: ({ state: { data } }: { state: { data?: HazardsResponse } }) => (data?.part ? 0 : 45_000),
    })),
    combine: joinHazards,
  });
}

/** The same for the US products alone: another country's service being down says nothing about warnings here. */
export function usOnly(h: ReturnType<typeof joinHazards>): ReturnType<typeof joinHazards> {
  const us = (s: string) => (US_HAZARDS as readonly string[]).includes(s);
  return { ...h, data: h.data && { ...h.data, failed: h.data.failed.filter(us) }, sources: h.sources.slice(0, US_HAZARDS.length) };
}

/**
 * The full text of a hazard-map alert, which arrives without it: the NWS
 * alert from api.weather.gov, or an SPC/WPC discussion from IEM's archive.
 */
export function useAlertText(alert: WeatherAlert | null | undefined) {
  const product = alert?.lean && alert.url?.includes("/nwstext/") ? alert.url.split("/nwstext/")[1] : null;
  const id = alert?.lean && alert.source === "nws" ? alert.id : null;
  return useQuery({
    queryKey: ["alertText", id ?? product ?? "-"] as const,
    queryFn: ({ signal }) => getJson<AlertTextResponse>(id ? `/api/alerts?id=${encodeURIComponent(id)}` : `/api/alerts?product=${encodeURIComponent(product!)}`, { signal }),
    enabled: !!(id || product),
    // An alert can be updated or cancelled any minute, and its answer says so, also while it's open.
    refetchInterval: ({ state }) => id != null && !state.data?.replaced && 60_000,
    staleTime: id ? 60_000 : 10 * 60_000,
    retry: 1,
  });
}

/** MRMS / super-res NEXRAD times from NOAA (lib/radar/noaa), when that source is in use. */
export function useNoaaTimes(layer: { workspace: string; layer: string } | null, minutes: number, enabled: boolean) {
  const { refetchInterval } = usePoll("radar");
  const hydrated = useAppStore((s) => s.hydrated);
  return useQuery({
    queryKey: ["noaa-times", layer?.workspace ?? "-", layer?.layer ?? "-", minutes] as const,
    queryFn: ({ signal }) => getJson<NoaaTimesResponse>(noaaTimesPath(layer!, minutes), { signal }),
    enabled: hydrated && enabled && !!layer,
    // MRMS updates every 2 minutes.
    refetchInterval: refetchInterval ?? 60_000,
    staleTime: 30_000,
    // A longer or shorter loop of the same radar keeps its frames up meanwhile; another radar's times aren't this one's.
    placeholderData: (last, q) => (q?.queryKey[1] === layer?.workspace && q?.queryKey[2] === layer?.layer ? last : undefined),
    retry: 1,
  });
}

/** `end`: the window ends at this past time (the archive) instead of now. */
export function useRadarScans(site: string | null, product: string, minutes: number, end: number | null = null) {
  // Only mounted by radar views, so availability is gated by the component tree;
  // the mode only decides how hard to poll.
  const { refetchInterval } = usePoll("radar");
  const hydrated = useAppStore((s) => s.hydrated);
  return useQuery({
    queryKey: qk.scans(site ?? "-", product, minutes, end),
    queryFn: ({ signal }) =>
      getJson<ScansResponse>(`/api/radar/scans?site=${site}&product=${product}&minutes=${minutes}${end != null ? `&end=${new Date(end).toISOString()}` : ""}`, { signal }),
    enabled: hydrated && !!site,
    // The past doesn't change.
    refetchInterval: end != null ? false : (refetchInterval ?? 2 * 60_000),
    staleTime: end != null ? Infinity : 30_000,
    // As above: only for the same site and product, and live or past alike.
    placeholderData: (last, q) => (q?.queryKey[1] === site && q?.queryKey[2] === product && (q?.queryKey[4] == null) === (end == null) ? last : undefined),
    retry: 1,
  });
}

export function useRadarProducts(site: string | null) {
  return useQuery({
    queryKey: qk.products(site ?? "-"),
    queryFn: ({ signal }) => getJson<ProductsResponse>(`/api/radar/products?site=${site}`, { signal }),
    enabled: !!site,
    staleTime: 10 * 60_000,
    retry: 1,
  });
}

/** The newest weather stories (refreshed every 10 minutes while the page is open). */
export function useNews() {
  return useQuery({
    queryKey: qk.news,
    queryFn: ({ signal }) => getJson<NewsResponse>("/api/news", { signal, timeoutMs: 25_000 }),
    refetchInterval: 10 * 60_000,
    staleTime: 5 * 60_000,
  });
}

/** The story to show: as the list or its own answer has it now, else as it was when it was opened here. */
export function storyOnPage(id: string | null | undefined, listed: NewsItem | undefined, asked: NewsItem | null | undefined, open: NewsItem | null): NewsItem | null {
  return listed ?? asked ?? (open && open.id === id ? open : null);
}

/**
 * One news story. The list has places for only so many, so a story that isn't in it is asked for by itself. One that
 * is being read stays, also when a refresh no longer has it.
 */
export function useNewsStory(id: string | null | undefined) {
  const news = useNews();
  const listed = news.data?.items.find((i) => i.id === id);
  const asked = useQuery({
    queryKey: qk.newsStory(id || "-"),
    queryFn: ({ signal }) => getJson<NewsStoryResponse>(`/api/news?id=${encodeURIComponent(id!)}`, { signal, timeoutMs: 25_000 }),
    enabled: !!id && !news.isPending && !listed,
    staleTime: 5 * 60_000,
  });
  const [open, setOpen] = useState<NewsItem | null>(null);
  const item = storyOnPage(id, listed, asked.data?.item, open);
  if (item && item !== open) setOpen(item);
  return { item, isPending: !!id && !item && (news.isPending || asked.isPending), error: item ? null : asked.error };
}

/** One place's storm history on one storm day (/history). Past days don't change, so it's kept for the session. */
export function useStormHistory(q: { lat: number; lon: number; date: string } | null) {
  return useQuery({
    queryKey: q ? qk.stormHistory(q.lat, q.lon, q.date) : ["storm-history", "none"],
    queryFn: ({ signal }) => getJson<StormHistory>(`/api/storm-history?lat=${q!.lat.toFixed(4)}&lon=${q!.lon.toFixed(4)}&date=${q!.date}`, { signal, timeoutMs: 45_000 }),
    enabled: q != null,
    staleTime: 10 * 60_000,
    retry: 1,
  });
}

/** The storm warnings of the last 7 days at a place that are over. Only asked for once somebody opens the list. */
export function useRecentWarnings({ lat, lon }: { lat: number; lon: number }) {
  return useQuery({
    queryKey: ["recent-warnings", lat.toFixed(3), lon.toFixed(3)] as const,
    queryFn: ({ signal }) => getJson<RecentWarnings>(`/api/recent-warnings?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`, { signal, timeoutMs: 45_000 }),
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

/** What was reported inside a storm warning that's over (lib/what-came.ts). Only asked for once somebody opens the warning. */
export function useWhatCame({ wfo, year, kind, number }: WarningKey) {
  return useQuery({
    queryKey: ["what-came", wfo, year, kind, number] as const,
    queryFn: ({ signal }) => getJson<WhatCame>(`/api/what-came?wfo=${wfo}&year=${year}&kind=${kind}&number=${number}`, { signal, timeoutMs: 45_000 }),
    staleTime: 10 * 60_000,
    retry: 1,
  });
}

/** The days since 2008 with a storm warning that covered the place (/history). */
export function usePastWarnings(place: { lat: number; lon: number } | null) {
  return useQuery({
    queryKey: place ? qk.pastWarnings(place.lat, place.lon) : ["past-warnings", "none"],
    queryFn: ({ signal }) => getJson<PastWarnings>(`/api/past-warnings?lat=${place!.lat.toFixed(4)}&lon=${place!.lon.toFixed(4)}`, { signal, timeoutMs: 45_000 }),
    enabled: place != null,
    staleTime: 60 * 60_000,
    retry: 1,
  });
}

export function useSpaceWeather() {
  const { enabled, refetchInterval } = usePoll("kp");
  return useQuery({
    queryKey: qk.kp,
    queryFn: ({ signal }) => getJson<SpaceWeatherResponse>("/api/space-weather", { signal }),
    enabled,
    refetchInterval,
    staleTime: 10 * 60_000,
  });
}

/** One key and request for the gauges, shared by the hook and the angler mode's prefetch. */
export function riversQuery(loc: LatLon, radius: number) {
  const radiusKm = Math.round(Math.min(MAX_GAUGE_RADIUS_KM, radius));
  return {
    queryKey: [...qk.rivers(loc), radiusKm],
    queryFn: ({ signal }: { signal: AbortSignal }) => getJson<RiversResponse>(`/api/rivers?lat=${r2(loc.lat)}&lon=${r2(loc.lon)}&radiusKm=${radiusKm}`, { signal, timeoutMs: 25_000 }),
  };
}

export function useRivers() {
  const loc = useAppStore((s) => s.location);
  const radius = useAppStore((s) => s.radiusKm);
  const { enabled, refetchInterval } = usePoll("rivers");
  return useQuery({
    ...riversQuery(loc, radius),
    select: (d) => ({ ...d, sites: measuredFrom(d.sites, loc) }),
    enabled,
    // An older copy comes first, so nobody waits for USGS.
    refetchInterval: (q) => pollAgain(refetchInterval, q.state),
    staleTime: 5 * 60_000,
  });
}

export const waterTempsQuery = (loc: LatLon) => ({
  queryKey: ["waterTemps", r2(loc.lat), r2(loc.lon)] as const,
  queryFn: ({ signal }: { signal: AbortSignal }) => getJson<WaterTempsResponse>(`/api/water-temps?lat=${r2(loc.lat)}&lon=${r2(loc.lon)}`, { signal, timeoutMs: 25_000 }),
});

/** What gauges near the place say of the water's temperature. */
export function useWaterTemps() {
  const loc = useAppStore((s) => s.location);
  const { enabled, refetchInterval } = usePoll("rivers");
  return useQuery({
    ...waterTempsQuery(loc),
    enabled,
    refetchInterval: refetchInterval && 30 * 60_000,
    staleTime: 15 * 60_000,
  });
}

export function useGnss() {
  const loc = useAppStore((s) => s.location);
  const { enabled, refetchInterval } = usePoll("gnss");
  return useQuery({
    queryKey: qk.gnss(loc),
    queryFn: ({ signal }) => getJson<GnssResponse>(`/api/gnss?lat=${q4(loc.lat)}&lon=${q4(loc.lon)}`, { signal, timeoutMs: 30_000 }),
    enabled,
    refetchInterval,
    staleTime: 5 * 60_000,
  });
}

export function useOutlook(enabled: boolean, kind: OutlookKind = "categorical", day: 1 | 2 | 3 = 1) {
  const { enabled: polling, refetchInterval } = usePoll("outlook");
  return useQuery({
    queryKey: qk.outlook(day, kind),
    queryFn: ({ signal }) => getJson<OutlookResponse>(`/api/outlook?day=${day}&kind=${kind}`, { signal }),
    enabled: enabled && polling,
    refetchInterval,
    staleTime: 10 * 60_000,
    placeholderData: keepPreviousData,
  });
}

const reportChanges = inTime(() => import("@/lib/report-changes"));
const stormReportsQuery = (hours: number, end: number | null) => ({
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

/** Official NWS local storm reports over the last `hours`. `end`: those of the hours before this past time (the archive) instead of now. */
export function useStormReports(enabled: boolean, hours = 6, end: number | null = null) {
  const { enabled: polling, refetchInterval } = usePoll("stormReports");
  return useQuery({
    ...stormReportsQuery(hours, end),
    enabled: enabled && (polling || end != null),
    refetchInterval: end != null ? false : refetchInterval,
    placeholderData: keepPreviousData,
  });
}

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

/** The storms the National Weather Service in Guam is writing about, for places and maps in the western Pacific. */
export function useTyphoons(enabled: boolean) {
  const { enabled: polling, refetchInterval } = usePoll("tropical");
  return useQuery({
    queryKey: qk.typhoons,
    queryFn: ({ signal }) => getJson<TropicalResponse>("/api/typhoons", { signal, timeoutMs: 30_000 }),
    enabled: enabled && polling,
    refetchInterval,
    staleTime: 5 * 60_000,
  });
}

/** Active tropical cyclones (NHC). */
export function useTropical(enabled: boolean) {
  const { enabled: polling, refetchInterval } = usePoll("tropical");
  return useQuery({
    queryKey: qk.tropical,
    queryFn: ({ signal }) => getJson<TropicalResponse>("/api/tropical", { signal, timeoutMs: 30_000 }),
    enabled: enabled && polling,
    refetchInterval,
    staleTime: 10 * 60_000,
  });
}

/** Rainfall over the last 31 days and the next 3 (Open-Meteo, direct). */
export function useRecentPrecip() {
  const loc = useAppStore((s) => s.location);
  const { enabled, refetchInterval } = usePoll("recentPrecip");
  return useQuery({
    queryKey: qk.recentPrecip(loc),
    queryFn: ({ signal }) => fetchRecentPrecip(loc.lat, loc.lon, signal),
    enabled,
    refetchInterval,
    staleTime: 15 * 60_000,
    placeholderData: keepSameArea(loc),
  });
}

/** NWS river forecast points near the location, with flood stages. */
export function useFloodGauges() {
  const loc = useAppStore((s) => s.location);
  const radiusKm = Math.round(Math.min(MAX_GAUGE_RADIUS_KM, useAppStore((s) => s.radiusKm)));
  const { enabled, refetchInterval } = usePoll("floodGauges");
  return useQuery({
    queryKey: qk.floodGauges(loc, radiusKm),
    queryFn: ({ signal }) => getJson<FloodGaugesResponse>(`/api/flood-gauges?lat=${r1(loc.lat)}&lon=${r1(loc.lon)}&radiusKm=${radiusKm}`, { signal, timeoutMs: 30_000 }),
    // Still the worst flooding first (feeds/flood-gauges.ts), nearest first within each.
    select: (d) => ({ ...d, gauges: measuredFrom(d.gauges, loc).sort((a, b) => worstCategory(b) - worstCategory(a)) }),
    enabled,
    refetchInterval,
    staleTime: 10 * 60_000,
    retry: 1,
  });
}

/** The local NWS office's latest forecast discussion (US only: 404 elsewhere). */
export function useForecasterNotes() {
  const loc = useAppStore((s) => s.location);
  const { enabled, refetchInterval } = usePoll("forecasterNotes");
  return useQuery({
    queryKey: qk.forecasterNotes(loc),
    queryFn: ({ signal }) => getJson<ForecasterNotesResponse>(`/api/forecaster-notes?lat=${r2(loc.lat)}&lon=${r2(loc.lon)}`, { signal, timeoutMs: 25_000 }),
    enabled,
    refetchInterval,
    staleTime: 10 * 60_000,
  });
}

/** Normals and records from the nearest long-record station (US). */
export function useClimate() {
  const loc = useAppStore((s) => s.location);
  const { enabled } = usePoll("climate");
  const lat = Math.round(loc.lat * 4) / 4;
  const lon = Math.round(loc.lon * 4) / 4;
  return useQuery({
    queryKey: qk.climate(loc),
    queryFn: ({ signal }) => getJson<ClimateResponse>(`/api/climate?lat=${lat}&lon=${lon}`, { signal, timeoutMs: 60_000 }),
    enabled,
    // Without normals (they couldn't be had just then) it's worth asking again soon.
    staleTime: (q) => (q.state.data && !hasNormals(q.state.data) ? 5 * 60_000 : 24 * 3_600_000),
    gcTime: 24 * 3_600_000,
    retry: 1,
  });
}

/** How close the forecast was near the place, and in the whole country (record/). In the 48 states only: elsewhere nobody has counted. */
export function useForecastRecord() {
  const loc = useAppStore((s) => s.location);
  const hydrated = useAppStore((s) => s.hydrated);
  const inside = useIn48(loc);
  return useQuery({
    queryKey: qk.forecastRecord(loc),
    queryFn: ({ signal }) => getJson<ForecastRecord>(`/api/forecast-record?lat=${r1(loc.lat)}&lon=${r1(loc.lon)}`, { signal }),
    enabled: hydrated && inside !== false,
    // It changes once a day.
    staleTime: 3 * 3_600_000,
    gcTime: 24 * 3_600_000,
    retry: 1,
  });
}

/** How the automatic storm outlook did so far (outlook/RECORD.md). It changes once a day. */
export function useOutlookRecord() {
  return useQuery({
    queryKey: ["outlook-record"] as const,
    queryFn: ({ signal }) => getJson<OutlookRecord>("/api/outlook-record", { signal }),
    staleTime: 3 * 3_600_000,
    gcTime: 24 * 3_600_000,
    retry: 1,
  });
}

/** Uncontained wildfires within 250 km (US). */
export function useWildfires() {
  const loc = useAppStore((s) => s.location);
  const { enabled, refetchInterval } = usePoll("wildfires");
  const lat = Math.round(loc.lat * 4) / 4;
  const lon = Math.round(loc.lon * 4) / 4;
  return useQuery({
    queryKey: qk.wildfires(loc),
    queryFn: ({ signal }) => getJson<WildfiresResponse>(`/api/wildfires?lat=${lat}&lon=${lon}`, { signal, timeoutMs: 30_000 }),
    select: (d) => ({ ...d, fires: measuredFrom(d.fires, loc).map((w) => ({ ...w, bearingDeg: bearingDeg(loc, w) })) }),
    enabled,
    refetchInterval,
    staleTime: 15 * 60_000,
    retry: 1,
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

/** Whether the server sends reports on to NOAA's mPING; asked only while the composer is open. */
export function useMpingEnabled(enabled: boolean) {
  return useQuery({
    queryKey: ["mping"],
    queryFn: ({ signal }) => getJson<{ mping?: boolean }>("/api/auth/me", { signal }).then((r) => r.mping === true),
    enabled: COMMUNITY_ENABLED && enabled,
    staleTime: 60 * 60_000,
  });
}

export function useFeed(params: Record<string, string>, enabled = true) {
  return useInfiniteQuery({
    queryKey: qk.posts(params),
    queryFn: ({ pageParam, signal }) =>
      getJson<FeedResponse>(`/api/posts?${new URLSearchParams({ ...params, ...(pageParam ? { cursor: pageParam } : {}) })}`, {
        signal,
      }),
    initialPageParam: "" as string,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: COMMUNITY_ENABLED && enabled,
    staleTime: 30_000,
  });
}

export function useReportsInView(bbox: BBox | null, enabled: boolean) {
  return useQuery<PostDto[]>({
    queryKey: ["posts", "bbox", bbox && [bbox.west, bbox.south, bbox.east, bbox.north].map((v) => v.toFixed(1)).join(",")],
    queryFn: ({ signal }) =>
      getJson<FeedResponse>(
        `/api/posts?sort=bbox&hours=6&bbox=${[bbox!.west, bbox!.south, bbox!.east, bbox!.north].map((v) => v.toFixed(3)).join(",")}`,
        { signal },
      ).then((r) => r.posts),
    enabled: COMMUNITY_ENABLED && enabled && !!bbox,
    refetchInterval: 2 * 60_000,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}

/**
 * Warm the caches a mode needs (called on mode-tab hover/focus) so the
 * switch renders with data instead of skeletons.
 */
export function prefetchMode(qc: QueryClient, mode: ModeId, loc: LatLon) {
  const opts = { staleTime: 60_000 };
  if (mode === "air") void qc.prefetchQuery({ queryKey: qk.air(loc), queryFn: ({ signal }) => fetchAirQuality(loc.lat, loc.lon, signal), ...opts });
  if (mode === "severe" || mode === "professional")
    void qc.prefetchQuery({ queryKey: qk.nationalAlerts, queryFn: ({ signal }) => getJson<AlertsResponse>("/api/alerts?scope=national", { signal, timeoutMs: 25_000 }), ...opts });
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

/** Times of other countries' radar composites (lib/radar/intl), one query per source. */
export function useIntlTimes(sources: readonly IntlRadarId[], minutes: number) {
  const hydrated = useAppStore((s) => s.hydrated);
  return useQueries({
    queries: sources.map((src) => ({
      queryKey: ["intl-times", src, minutes] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) => getJson<IntlTimesResponse>(`/api/radar/intl?src=${src}&minutes=${minutes}`, { signal }),
      enabled: hydrated,
      refetchInterval: 2 * 60_000,
      staleTime: 60_000,
    })),
  });
}

/**
 * Spotter-network warnings (Professional mode's WarnGen): members only, so
 * nothing is fetched until someone is signed in.
 */
export function useSpotterWarnings(enabled = true) {
  const session = useSession();
  return useQuery({
    queryKey: qk.spotterWarnings,
    queryFn: ({ signal }) => getJson<SpotterWarningsResponse>("/api/spotter-warnings", { signal }),
    enabled: COMMUNITY_ENABLED && enabled && !!session.data,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
}

/**
 * Storm chasers sharing their live position (members only, like spotter
 * warnings). Polled each minute while the map layer is on; TanStack pauses
 * the poll while the tab is hidden.
 */
/** Storm chasers live on YouTube (the radar's Chasers panel, and LIVE on the chasers layer). Needs the server. */
export function useChaserStreams(enabled: boolean) {
  return useQuery({
    queryKey: ["chaserStreams"],
    queryFn: ({ signal }) => getJson<ChaserStreamsResponse>("/api/chaser-streams", { signal }),
    enabled: !IS_STATIC_BUNDLE && enabled,
    refetchInterval: 2 * 60_000,
    staleTime: 60_000,
  });
}

export function useChasers(enabled: boolean) {
  const session = useSession();
  return useQuery({
    queryKey: qk.chasers,
    queryFn: ({ signal }) => getJson<ChasersResponse>("/api/chasers", { signal }),
    enabled: COMMUNITY_ENABLED && enabled && !!session.data,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
}

