"use client";

import { useMemo } from "react";
import type { RiverSite } from "@/lib/api/types";
import { waterHere } from "@/lib/water-here";
import { useAppStore } from "@/store/app-store";
import { useWaterTemps } from "./later-queries";

/** What the gauges say of the water at the place on screen (lib/water-here). `asked`: they have answered. */
export function useWaterHere(sites: readonly RiverSite[], now: number): ReturnType<typeof waterHere> & { asked: boolean } {
  const { data: temps } = useWaterTemps();
  const place = useAppStore((s) => s.location);
  const picks = useAppStore((s) => s.riverGauges);
  const here = useMemo(() => waterHere({ place, temps, sites, picks, now }), [place, temps, sites, picks, now]);
  return { ...here, asked: !!temps };
}
