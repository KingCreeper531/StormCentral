"use client";

/** What only parts of the app ask for that load later (panels under the fold, Radar's and Pro's tools, other pages). In hooks/queries every page would carry it from its first moment. */
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { getJson } from "@/lib/api/http";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import type { GridVariable } from "@/lib/api/open-meteo";
import { fetchAirGrid, fetchRecentPrecip } from "@/lib/api/open-meteo-more";
import type { WaterTempsResponse } from "@/lib/science/water-gauges";
import type { GnssResponse, SpaceWeatherResponse } from "@/lib/api/types";
import type { FeedResponse } from "@/lib/community";
import { bearingDeg, type BBox, type LatLon } from "@/lib/geo";
import { measuredFrom } from "@/lib/measured-from";
import { MAX_GAUGE_RADIUS_KM, useAppStore } from "@/store/app-store";
import { pollAgain } from "@/modes/poll-again";
import { hasNormals } from "@/lib/climate";
import type { ClimateResponse } from "@/lib/feeds/climate";
import type { OutlookRecord } from "@/lib/auto-outlook/record-file";
import { worstCategory, type FloodGaugesResponse } from "@/lib/feeds/flood-gauges";
import type { GaugeFacts } from "@/lib/gauge-post/post";
import type { ForecasterNotesResponse } from "@/lib/feeds/forecaster-notes";
import type { WildfiresResponse } from "@/lib/feeds/wildfires";
import type { AlertTextResponse } from "@/lib/feeds/alerts";
import type { NewsItem, NewsStoryResponse } from "@/lib/feeds/news";
import type { PastWarnings } from "@/lib/feeds/past-warnings-parse";
import type { StormHistory } from "@/lib/feeds/storm-history";
import type { RecentWarnings } from "@/lib/feeds/recent-warnings";
import type { WhatCame } from "@/lib/what-came";
import type { WarningKey } from "@/lib/what-came-key";
import type { WeatherAlert } from "@/lib/api/types";
import { trueTime } from "@/lib/feeds/true-time";
import { seaNear } from "@/lib/sea-near";
import type { WaterAlertsResponse } from "@/lib/feeds/water-alerts";
import { r2, r1, q4, qk, keepSameArea, usePoll, riversQuery } from "./queries";
import { useNews } from "./use-news";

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

/** To a hundred meters: two decimals moved Somerset, Maryland, 7.8 km from the Potomac, out of its Storm Warning's reach. */
export const waterAlertsUrl = ({ lat, lon }: LatLon) => `/api/water-alerts?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`;
/** The last answer says nothing of now after this long. */
const SEA_OLD_MS = 15 * 60_000;
/**
 * What is out for the sea or the Great Lake beside a place on land, whose own list never has it (feeds/water-alerts).
 * `unknown`: there is such water, and nobody can say; `asking`: the first answer is still to come; `partial`: one may be missing in it. Inland nobody is asked.
 */
export function useWaterAlerts(now: number): { alerts: readonly WeatherAlert[]; farther: readonly string[]; canada?: boolean | null; partial?: true; unknown: boolean; asking: boolean } {
  const loc = useAppStore((s) => s.location);
  const { enabled, refetchInterval } = usePoll("waterAlerts");
  const near = seaNear(loc);
  const { data, dataUpdatedAt, failureCount, fetchStatus } = useQuery({
    queryKey: ["waterAlerts", loc.lat.toFixed(3), loc.lon.toFixed(3)] as const,
    queryFn: ({ signal }) => getJson<WaterAlertsResponse>(waterAlertsUrl(loc), { signal, timeoutMs: 25_000 }),
    enabled: enabled && near,
    refetchInterval: ({ state }) => refetchInterval && (state.error || state.data?.partial ? 30_000 : state.data?.canada === false ? 2 * 60_000 : refetchInterval),
    staleTime: 2 * 60_000,
  });
  const failed = failureCount > 0 || fetchStatus === "paused";
  return { alerts: data?.alerts ?? NO_ALERTS, farther: data?.farther ?? NO_IDS, canada: data?.canada, partial: data?.partial, unknown: near && (data ? now - trueTime(dataUpdatedAt) > SEA_OLD_MS : failed), asking: near && !data && !failed };
}
const NO_ALERTS: readonly WeatherAlert[] = [];
const NO_IDS: readonly string[] = [];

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

/** One river gauge for its post (/gauge). `query`: the page's own address, which says which. */
export function useGaugePost(query: string) {
  return useQuery({
    queryKey: ["gauge-post", query] as const,
    queryFn: ({ signal }) => getJson<GaugeFacts>(`/api/gauge?${query}`, { signal, timeoutMs: 45_000 }),
    enabled: !!query,
    refetchInterval: 10 * 60_000,
    staleTime: 5 * 60_000,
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
