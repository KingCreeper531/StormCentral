"use client";

import { useEffect, useMemo } from "react";
import type { RadarLoop } from "@/hooks/use-radar-loop";
import { inItsHour } from "@/lib/next-hour/fresh";
import { UNDER_WARNING, useNextHour, type Keep, type NextHourState } from "@/hooks/use-next-hour";
import type { WeatherAlert } from "@/lib/api/types";
import { cellSeverity } from "@/lib/feeds/storm-parse";
import type { LatLon } from "@/lib/geo";
import { slabLevel } from "@/lib/warning-advice";
import { NextHourLayer } from "../map/layers/next-hour-layer";
import type { RadarData } from "./use-radar-data";

/** Small marks would cover the edges of the chance for the next hour; the switch's text says which (radar-controls). Floods, rotation, tornadoes, hail, wind and every warning stay. */
const KEEP: Keep = { cell: (c) => cellSeverity(c) > 1 || !!c.tvs, report: (r) => r.kind !== "rain" && r.kind !== "snow" };
const OFF: NextHourState = { status: "off", map: null };

/**
 * Loads the chance for the next hour while its switch is on, tells the page's other parts what may be shown
 * (`data.nextHour`), and draws it. Never beside a warning for the place, a severe thunderstorm's or a flash flood's
 * either. `alerts`: the place's. `avoid`: marks that no word should lie on.
 */
export function NextHourMap({ data: { nextHour, setNextHour, radar, bbox, now, loc, alerts: { map: drawn } }, alerts, avoid, loop }: { data: RadarData; alerts: readonly WeatherAlert[] | undefined; avoid: readonly LatLon[]; loop: Pick<RadarLoop, "drawn" | "liveCount"> }) {
  const shown = inItsHour(loop.drawn.frames, loop.drawn.index, loop.liveCount);
  // It goes with the national picture it was made from.
  const found = useNextHour(radar.source === "mosaic", now);
  const warned = useMemo(() => !!alerts?.some((a) => slabLevel(a)), [alerts]);
  const state = useMemo<NextHourState>(() => (warned && found.status !== "off" ? UNDER_WARNING : found.status === "ready" ? { ...found, past: !shown, keep: KEEP } : found), [warned, found, shown]);
  useEffect(() => setNextHour(state), [setNextHour, state]);
  useEffect(() => () => setNextHour(OFF), [setNextHour]);
  const marks = useMemo(() => [loc, ...avoid], [loc, avoid]);
  const [warnings, outlines] = useMemo(() => {
    const rings = (list: readonly WeatherAlert[]) => list.flatMap(({ geometry: g }) => (!g ? [] : g.type === "Polygon" ? g.coordinates : g.coordinates.flat()));
    return [rings(drawn.filter((a) => slabLevel(a))), rings(drawn.filter((a) => !slabLevel(a)))];
  }, [drawn]);
  return state.map && nextHour.map && <NextHourLayer key={radar.nextHourKind} cells={state.map.cells} kind={radar.nextHourKind} view={bbox} now={now} avoid={marks} warnings={warnings} outlines={outlines} shown={shown} />;
}
