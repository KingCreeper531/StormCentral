"use client";

import { useContext } from "react";
import { usePart } from "@/hooks/use-part";
import type { Forecast } from "@/lib/api/open-meteo";
import { Doubt } from "./doubt";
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

const loadRisk = () => import("./risk-line").then((m) => m.RiskLine);
/** How severe the thunderstorms could be that a sentence names, `at` (ms) when they begin. Not beside a warning or a watch, which say it themselves. */
export function RiskLine({ f, at, ...rest }: Omit<RiskProps, "at" | "place"> & { f: Forecast; at: number | null | undefined }) {
  const quiet = useContext(Doubt) == null;
  const { Part } = usePart(loadRisk, quiet && at != null);
  return quiet && at != null && Part ? <Part place={f} at={at} {...rest} /> : null;
}

/** Danger from cold or heat in the hours to come. Its code loads only for a place that is cold or warm enough. */
export function OutsideLine(props: OutsideProps) {
  const { f, now } = props;
  const wanted = f.hourly.temp.some((c, i) => c != null && (c < COLD_C || c > WARM_C) && Math.abs(f.hourly.time[i]! - now / 1000) < SOON_S);
  const { Part } = usePart(load, wanted);
  return wanted && Part ? <Part {...props} /> : null;
}
