"use client";

import { useMemo } from "react";
import type { AirQuality } from "@/lib/api/open-meteo";
import { leading, measuredAir, type Measured } from "@/lib/science/measured-air";
import { useAirStations } from "./queries";

export interface AirNow {
  /** The index to lead with: a station's, or the model's. */
  aqi: number | null;
  /** Whose it is, when it's a station's. */
  measured: Measured | null;
  /** The nearest index for fine particles, whichever leads. */
  fine: Measured["fine"];
  /** The model's for this hour. */
  model: number | null;
  /** Why it's the model's, once stations were asked for: AirNow has none within reach, or none for fine particles. */
  none: "stations" | "fine" | null;
}

/** The model's index for this hour. */
export function modelAqi(air: AirQuality | null | undefined, now: number): number | null {
  const i = air ? air.hourly.time.findLastIndex((s) => s * 1000 <= now) : -1;
  return i >= 0 && now - air!.hourly.time[i]! * 1000 < 3_600_000 ? (air!.hourly.usAqi[i] ?? null) : null;
}

/** The air quality index here and now: measured nearby where that is, else from the model. */
export function useAirNow(air: AirQuality | null | undefined, now: number): AirNow {
  const { data, isPlaceholderData } = useAirStations();
  const model = modelAqi(air, now);
  return useMemo(() => {
    const all = isPlaceholderData ? null : measuredAir(data?.stations, now);
    const measured = leading(all, model);
    return { aqi: measured?.aqi ?? model, measured, fine: all?.fine ?? null, model, none: isPlaceholderData || !data?.stations || all?.fine ? null : all ? "fine" : "stations" };
  }, [data, isPlaceholderData, model, now]);
}
