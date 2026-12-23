"use client";

import { useT } from "@/lib/i18n/use-t";
import { deviceSavesData, GROUND_YEARS, overUS, sharpGround } from "@/lib/radar/sharp-ground";
import type { RadarData } from "./use-radar-data";

/** Close in on the satellite map: how old its pictures are, so nobody looks for a storm's damage in them. */
export function GroundNote({ data: d }: { data: RadarData }) {
  const t = useT();
  const zoom = d.zoom();
  if (!d.radar.satelliteMap || !d.bbox || zoom == null || zoom < sharpGround(deviceSavesData()).from || !overUS(d.bbox)) return null;
  return <p className="overlay px-2.5 py-1 text-xs text-ink-2 tabular">{t("Ground pictures from {from} to {to}, not of today", GROUND_YEARS)}</p>;
}
