"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { BBox } from "@/lib/geo";
import type { GridPlan } from "@/lib/model-fields/grid";
import type { ModelFieldSetting } from "@/lib/model-fields/scales";
import type { ModelFieldState } from "@/lib/model-fields/state";
import { trueNow } from "@/lib/feeds/true-time";
import { untilThere } from "@/lib/until-there";
import { useNow } from "./use-now";

/** Few have a model map on: its code comes with the switch. */
const gridCode = untilThere(() => import("@/lib/model-fields/grid"));

/** Milliseconds per hour step while the model map plays. */
const PLAY_MS = 700;
const NO_TIMES: number[] = [];
const planKey = (p: GridPlan) => ["modelGrid", p.bbox.west, p.bbox.south, p.bbox.east, p.bbox.north, p.cols, p.rows] as const;

/**
 * The model map's data and time slider (lib/model-fields): nothing is
 * fetched while it's off. The grid follows the map once it has settled, and
 * a pan or zoom the current grid still covers fetches nothing. The answer is a
 * new object only when something in it is (the page keeps it: radar/layer-feeds).
 */
export function useModelField(field: ModelFieldSetting, view: BBox | null): ModelFieldState {
  const on = field !== "off";
  const [code, setCode] = useState<Awaited<ReturnType<typeof gridCode>> | null>(null);
  useEffect(() => {
    if (!on || code) return;
    let here = true;
    void gridCode().then((m) => here && setCode(m));
    return () => void (here = false);
  }, [on, code]);
  const [settled, setSettled] = useState<BBox | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setSettled(on ? view : null), 600);
    return () => clearTimeout(t);
  }, [on, view]);

  const [plan, setPlan] = useState<GridPlan | null>(null);
  // Keep the grid while it still serves the view (adjusting state during render, as React recommends).
  if (code && settled && !(plan && code.planServes(plan, settled))) {
    const next = code.planGrid(settled);
    if (!plan || planKey(next).join() !== planKey(plan).join()) setPlan(next);
  }

  const query = useQuery({
    queryKey: plan ? planKey(plan) : ["modelGrid", "none"],
    queryFn: ({ signal }) => code!.fetchModelGrid(plan!, signal),
    enabled: on && !!code && !!plan,
    // Open-Meteo refreshes its models hourly at most; the slider counts from the current hour.
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    retry: 1,
    placeholderData: keepPreviousData,
  });

  // The chosen hour, as a time so it survives a refetch; null follows now.
  const [at, setAt] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const now = useNow(60_000);
  const grid = on ? (query.data ?? null) : null;
  const times = grid?.times ?? NO_TIMES;
  const index = code?.hourIndex(times, at ?? now) ?? 0;
  const count = times.length;

  useEffect(() => {
    if (!playing || count < 2 || !code) return;
    const id = setInterval(() => {
      // Hidden (a background tab, the desktop app in the tray): hold the hour, nobody's watching.
      if (document.hidden) return;
      setAt((cur) => {
        const i = code.hourIndex(times, cur ?? trueNow());
        return times[(i + 1) % count]!;
      });
    }, PLAY_MS);
    return () => clearInterval(id);
  }, [playing, count, times, code]);

  const setIndex = useCallback(
    (i: number) => {
      setPlaying(false);
      setAt(times[i] ?? null);
    },
    [times],
  );
  const togglePlay = useCallback(() => setPlaying((p) => !p), []);
  const { refetch } = query;
  const retry = useCallback(() => void refetch(), [refetch]);
  const isFetching = on && (!code || query.isFetching);
  const error = on ? query.error : null;
  return useMemo(
    () => ({ on, grid, index, times, setIndex, playing: playing && on, togglePlay, isFetching, error, retry }),
    [on, grid, index, times, setIndex, playing, togglePlay, isFetching, error, retry],
  );
}

/** Tells the page (`onState`) what it reads. Here for the file of the model's map, which it comes in. */
export function ModelFieldFeed({ field, view, onState }: { field: ModelFieldSetting; view: BBox | null; onState: (state: ModelFieldState) => void }) {
  const state = useModelField(field, view);
  useEffect(() => onState(state), [onState, state]);
  return null;
}
