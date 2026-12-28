import { deviceSavesData, overUS, sharpGround } from "@/lib/radar/sharp-ground";
import type { RadarData } from "./use-radar-data";

/** The sharp pictures of the ground are on the map now. */
export function groundInView(d: RadarData): boolean {
  const zoom = d.zoom();
  return d.radar.satelliteMap && !!d.bbox && zoom != null && zoom >= sharpGround(deviceSavesData()).from && overUS(d.bbox);
}
