"use client";

/** What only Radar asks for, and Pro and Broadcast mode with it. Daily and the other pages start without it. */
import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";
import { getJson } from "@/lib/api/http";
import { COMMUNITY_ENABLED, IS_STATIC_BUNDLE } from "@/lib/platform";
import type { AlertsResponse, ProductsResponse, ScansResponse } from "@/lib/api/types";
import type { FeedResponse, PostDto } from "@/lib/community";
import type { TropicalResponse } from "@/lib/feeds/tropical";
import { type BBox } from "@/lib/geo";
import { useAppStore } from "@/store/app-store";
import type { IntlTimesResponse, NoaaTimesResponse } from "@/lib/feeds/radar";
import type { hrrrFrames } from "@/lib/radar/hrrr";
import { standsIn } from "@/lib/radar/hrrr-when";
import { nextFrameIn, type IntlRadarId } from "@/lib/radar/intl";
import { trueNow } from "@/lib/feeds/true-time";
import { noaaTimesPath } from "@/lib/early";
import type { SpotterWarningsResponse } from "@/lib/warngen/schema";
import type { ChasersResponse } from "@/lib/chasers";
import type { ChaserStreamsResponse } from "@/lib/chaser-streams";
import type { HazardsResponse } from "@/lib/feeds/hazards";
import { joinHazards } from "@/lib/join-hazards";
import { FOREIGN_HAZARDS, HAZARDS_MS, hazardsOf, qk, usePoll, stormReportsQuery, US_HAZARDS, useOldGermany, useSession } from "./queries";

/** The server keeps the US map ready (feeds/held-shapes.ts) and only sends it again when something changed. */
const US_MAP_MS = IS_STATIC_BUNDLE ? HAZARDS_MS : 60_000;

/**
 * Every hazard polygon (watches, advisories, statements, marine, SPC/WPC
 * discussions, other countries' warnings) for the radar maps. Each source is
 * asked for on its own and drawn as it arrives (joinHazards). Polls gently:
 * these products change far less often than storm-based warnings. `us`: with
 * no US kind picked, only the other countries' warnings are asked for. `germany`: this map has no layer of other countries' warnings.
 */
export function useHazards(enabled: boolean, us = true, germany: unknown = true) {
  const hydrated = useAppStore((s) => s.hydrated);
  const intl = useAppStore((s) => s.radar.intlAlerts);
  // Radar has them from lib/world, but for when that can't be had.
  germany = useOldGermany() || germany;
  return useQueries({
    queries: [...(us ? US_HAZARDS : []), ...(intl ? FOREIGN_HAZARDS.slice(0, germany ? 2 : 1) : [])].map((source) => ({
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

/** With the model's run late, or none there: nobody asks again for this long. */
const RUN_AGAIN_MS = 10 * 60_000;

/** When a run began, and what makes frames of it. */
export interface HrrrRun {
  init: number;
  frames: typeof hrrrFrames;
}

/**
 * The HRRR run the model's frames come from: `wanted` (`hrrrInit`; null: none is), or the newest that's there while IEM is
 * late with it. Undefined while that isn't known yet, null when there is none.
 */
export function useHrrrRun(wanted: number | null): HrrrRun | null | undefined {
  // The run that was wanted is asked for once; what stands in for it, or for none, is looked at again.
  const again = ({ state }: { state: { data?: HrrrRun | null } }) => (state.data?.init === wanted ? Infinity : RUN_AGAIN_MS);
  const { data, isPending, fetchStatus } = useQuery({
    queryKey: ["hrrr-run", wanted] as const,
    queryFn: async (): Promise<HrrrRun | null> => {
      const { newestRun, hrrrFrames } = await import("@/lib/radar/hrrr");
      const init = await newestRun(wanted!);
      return init === null ? null : { init, frames: hrrrFrames };
    },
    enabled: wanted != null,
    // The hour's new run is looked for while the last one stays on the bar.
    placeholderData: (last: HrrrRun | null | undefined) => (standsIn(last?.init, wanted) ? last : undefined),
    refetchInterval: again,
    staleTime: again,
    retry: false,
  });
  // Without a line nobody is asked: that isn't "on its way".
  return data ?? (wanted != null && isPending && fetchStatus !== "paused" ? undefined : null);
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

/** The keys (queries: qk) that nothing else needs. */
const radarKeys = {
  scans: (site: string, product: string, minutes: number, end: number | null = null) => ["scans", site, product, minutes, end] as const,
  products: (site: string) => ["products", site] as const,
  typhoons: ["typhoons"] as const,
};

/** `end`: the window ends at this past time (the archive) instead of now. */
export function useRadarScans(site: string | null, product: string, minutes: number, end: number | null = null) {
  // Only mounted by radar views, so availability is gated by the component tree;
  // the mode only decides how hard to poll.
  const { refetchInterval } = usePoll("radar");
  const hydrated = useAppStore((s) => s.hydrated);
  return useQuery({
    queryKey: radarKeys.scans(site ?? "-", product, minutes, end),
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
    queryKey: radarKeys.products(site ?? "-"),
    queryFn: ({ signal }) => getJson<ProductsResponse>(`/api/radar/products?site=${site}`, { signal }),
    enabled: !!site,
    staleTime: 10 * 60_000,
    retry: 1,
  });
}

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

/** The storms the National Weather Service in Guam is writing about, for places and maps in the western Pacific. */
export function useTyphoons(enabled: boolean) {
  const { enabled: polling, refetchInterval } = usePoll("tropical");
  return useQuery({
    queryKey: radarKeys.typhoons,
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

/** Times of other countries' radar composites (lib/radar/intl), one query per source. */
export function useIntlTimes(sources: readonly IntlRadarId[], minutes: number) {
  const hydrated = useAppStore((s) => s.hydrated);
  return useQueries({
    queries: sources.map((src) => ({
      queryKey: ["intl-times", src, minutes] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) => getJson<IntlTimesResponse>(`/api/radar/intl?src=${src}&minutes=${minutes}`, { signal }),
      enabled: hydrated,
      // Right when the next one can be there, and soon again until it is.
      refetchInterval: ({ state }: { state: { data?: IntlTimesResponse } }) => {
        const next = nextFrameIn(src, state.data?.times.at(-1), trueNow());
        return next ? next.due + next.every : 2 * 60_000;
      },
      staleTime: 30_000,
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
