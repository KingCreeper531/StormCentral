"use client";

import { useMemo } from "react";
import type { RiverSite } from "@/lib/api/types";
import { waterTempGauge } from "@/lib/river-gauges";
import { waterGauge, type WaterKind } from "@/lib/science/water-gauges";
import { useWaterTemps } from "./queries";

export interface WaterHere {
  name: string;
  /** Null for the gauge the person picked: the list beside it has that. */
  km: number | null;
  kind: WaterKind | null;
  tempC: number;
  at: number;
}

/**
 * The water's measured temperature: of the gauge the person picked, when it measures that, else of the nearest that does.
 * USGS's own list (`sites`) only helps out while that isn't there. `asked`: the gauges have answered.
 */
export function useWaterHere(place: string, sites: readonly RiverSite[], picked: RiverSite | null, now: number): { water: WaterHere | null; asked: boolean } {
  const { data } = useWaterTemps();
  const water = useMemo((): WaterHere | null => {
    const of = (g: ReturnType<typeof waterTempGauge>, km: number | null): WaterHere | null => g && { name: g.name, km, kind: "river", tempC: g.waterTemp.latest, at: Date.parse(g.waterTemp.latestTime) };
    const other = waterTempGauge(sites, null);
    return of(waterTempGauge([], picked), null) ?? waterGauge(data?.gauges, place, now) ?? of(other, other?.distanceKm ?? null);
  }, [data, place, sites, picked, now]);
  return { water, asked: !!data };
}
