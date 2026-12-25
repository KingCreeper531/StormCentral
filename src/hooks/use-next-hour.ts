"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { isFresh, type NextHourMap } from "@/lib/next-hour/fresh";
import type { StormCell } from "@/lib/feeds/storm-cells";
import type { StormReport } from "@/lib/feeds/storm-reports";
import { IS_STATIC_BUNDLE } from "@/lib/platform";
import { useAppStore } from "@/store/app-store";

/** What it loads with comes with the switch, not with Radar. */
const loader = () => import("@/lib/next-hour/load");

/** `missing`: this server doesn't make one. `old`: the newest is too old to show. Neither says anything about the weather. */
export type NextHourState = { status: "off" | "loading" | "missing" | "old" | "failed" | "warned"; map: null; keep?: undefined } | { status: "ready"; map: NextHourMap; /** The map is at an older scan or a later forecast, where its lines don't show. */ past?: boolean; /** Which small marks stay on the map beside it. */ keep?: Keep };
export interface Keep {
  cell: (c: StormCell) => boolean;
  report: (r: StormReport) => boolean;
}
const NOTHING = { off: { status: "off", map: null }, loading: { status: "loading", map: null }, missing: { status: "missing", map: null }, old: { status: "old", map: null }, failed: { status: "failed", map: null } } as const satisfies Record<string, NextHourState>;

/** Beside a warning for the place, red or orange, a chance would only compete with it. */
export const UNDER_WARNING: NextHourState = { status: "warned", map: null };

/** What may be shown. `list`: null where the server has none, undefined before an answer. */
export function nextHourState(enabled: boolean, list: { time: number } | null | undefined, map: NextHourMap | undefined, failed: boolean, now: number): NextHourState {
  if (!enabled) return NOTHING.off;
  if (list === null) return NOTHING.missing;
  // The last one stays while the next one loads, and also when nothing new comes: until it's too old.
  if (map && isFresh(map.time, now)) return { status: "ready", map };
  if (map || (list && !isFresh(list.time, now))) return NOTHING.old;
  return failed ? NOTHING.failed : NOTHING.loading;
}

/** Whether this server makes it, for the switch: false until it's known. One small question when the Layers panel opens. */
export const useHasNextHour = (): boolean => useQuery({ queryKey: ["next-hour"] as const, queryFn: async ({ signal }) => (await loader()).loadList(signal), staleTime: 60_000, enabled: !IS_STATIC_BUNDLE }).data?.time != null;

/** The chance for the next hour while its layer is on. `now`: the time of day, ticking. */
export function useNextHour(enabled: boolean, now: number): NextHourState {
  const on = useAppStore((s) => s.hydrated) && enabled;
  const list = useQuery({
    queryKey: ["next-hour"] as const,
    queryFn: async ({ signal }) => (await loader()).loadList(signal),
    enabled: on,
    refetchInterval: 30_000,
    staleTime: 20_000,
  });
  const newest = list.data;
  const map = useQuery({
    queryKey: ["next-hour", newest?.file] as const,
    queryFn: async ({ signal }) => (await loader()).loadMap(newest!, signal),
    enabled: on && !!newest && isFresh(newest.time, now),
    staleTime: Infinity,
    // Six megabytes each: the one before goes soon.
    gcTime: 60_000,
    placeholderData: keepPreviousData,
  });
  const failed = list.isError || map.isError;
  return useMemo(() => nextHourState(enabled, newest, map.data, failed, now), [enabled, newest, map.data, failed, now]);
}
