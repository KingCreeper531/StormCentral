"use client";

import { usePart } from "@/hooks/use-part";
import type { RadarData } from "./use-radar-data";

const load = () => import("./next-hour").then((m) => m.NextHourSaid);

/** What the chance for the next hour (Experiment) says, once somebody has switched it on. */
export function NextHour(props: { as: "part" | "legend" | "line"; data: RadarData }) {
  const { Part } = usePart(load);
  return Part ? <Part {...props} /> : null;
}
