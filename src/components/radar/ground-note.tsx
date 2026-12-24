"use client";

import { useT } from "@/lib/i18n/use-t";
import { deviceSavesData, GROUND_YEARS, overUS, sharpGround } from "@/lib/radar/sharp-ground";
import type { RadarData } from "./use-radar-data";

/** The sharp pictures of the ground are on the map now. */
export function groundInView(d: RadarData): boolean {
  const zoom = d.zoom();
  return d.radar.satelliteMap && !!d.bbox && zoom != null && zoom >= sharpGround(deviceSavesData()).from && overUS(d.bbox);
}

/** Close in on the satellite map: how old its pictures are, so nobody looks for a storm's damage in them. `brief`: a line in the phone's one box. */
export function GroundNote({ data: d, brief = false }: { data: RadarData; brief?: boolean }) {
  const t = useT();
  if (!groundInView(d)) return null;
  if (brief) return <span className="block">{t("Ground pictures: {from} to {to}, not today", GROUND_YEARS)}</span>;
  return <p className="overlay px-2.5 py-1 text-xs text-ink-2 tabular">{t("Ground pictures from {from} to {to}, not of today", GROUND_YEARS)}</p>;
}
