"use client";

import { useContext } from "react";
import { usePart } from "@/hooks/use-part";
import { isIce } from "@/lib/day-chance";
import type { Forecast } from "@/lib/api/open-meteo";
import { Doubt, UNANSWERED } from "./doubt";
import type { RainTotalProps } from "./rain-total-line";
import type { RiskProps } from "./risk-line";

export interface OutsideProps {
  f: Forecast;
  now: number;
  className?: string;
}

const load = () => import("./outside-line").then((m) => m.OutsideLine);
/** Milder than 12 °F and cooler than 79 °F nothing is said: the chart's 30 minutes begin at 10 °F in a gale. */
const COLD_C = -11;
const WARM_C = 26;
const SOON_S = 24 * 3600;
/** m/s, just under the 50 mph from which the wind is told of (lib/wind-today). */
const GUST_MS = 22;

const loadRisk = () => import("./outside-line").then((m) => m.RiskLine);
/** How severe the thunderstorms could be that a sentence names, `at` (ms) when they begin. Not beside a warning or a watch, which say it themselves. */
export function RiskLine({ f, at, ...rest }: Omit<RiskProps, "at" | "place"> & { f: Forecast; at: number | null | undefined }) {
  const doubt = useContext(Doubt);
  const quiet = doubt == null || doubt === UNANSWERED;
  const { Part } = usePart(loadRisk, quiet && at != null);
  return quiet && at != null && Part ? <Part place={f} at={at} {...rest} /> : null;
}

const loadTotal = () => import("./outside-line").then((m) => m.RainTotalLine);
/** How hard and how much more it rains: its code comes with the rain. */
export function RainTotalLine(props: RainTotalProps) {
  const { Part } = usePart(loadTotal);
  return Part ? <Part {...props} /> : null;
}

/** Danger from cold, heat or wind in the hours to come, and from ice that fell, and before it what a Canadian station reports. Its code loads only for a place that has some. */
export function OutsideLine(props: OutsideProps) {
  const { f, now } = props;
  const wanted = !!f.current.station || f.hourly.temp.some((c, i) => (isIce(f.hourly.code?.[i] ?? 0) || (c != null && (c < COLD_C || c > WARM_C)) || (f.mixed && (f.hourly.gust10?.[i] ?? 0) > GUST_MS)) && Math.abs(f.hourly.time[i]! - now / 1000) < SOON_S);
  const { Part } = usePart(load, wanted);
  return wanted && Part ? <Part {...props} /> : null;
}
