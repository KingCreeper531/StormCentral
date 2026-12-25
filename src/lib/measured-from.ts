import { type LatLon, haversineKm } from "./geo";

/** Items measured from `p` again, nearest first: feeds measure from a rounded point, so neighbours can share their answers. */
export function measuredFrom<T extends LatLon & { distanceKm: number }>(items: readonly T[], p: LatLon): T[] {
  return items.map((i) => ({ ...i, distanceKm: haversineKm(p, i) })).sort((a, b) => a.distanceKm - b.distanceKm);
}
