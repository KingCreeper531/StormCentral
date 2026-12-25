import { bearingDeg, destination, haversineKm, type LatLon } from "./geo";
import type { IncomingStorm, PassingStorm } from "./storm-eta";

// A file of its own: every page needs it, and only Radar the sums in lib/storm-eta.
/**
 * Where an arriving or passing storm is at `now`, seen from the place. An
 * answer can be minutes old (longer when refreshing fails), so its own
 * `distanceKm` is out of date by then; this counts back along its track from
 * the moment it is closest.
 */
export function stormPosition(s: IncomingStorm | PassingStorm, p: LatLon, now: number): LatLon & { distanceKm: number; bearingDeg: number } {
  const closestAt = "arrivesAt" in s ? s.arrivesAt : s.passesAt;
  const off = ((bearingDeg(s, p) - s.headingDeg) * Math.PI) / 180;
  const alongKm = haversineKm(s, p) * Math.cos(off);
  const leftKm = (s.speedKt * 1.852 * (closestAt - now)) / 3_600_000;
  const at = destination(s, s.headingDeg, alongKm - leftKm);
  return { ...at, distanceKm: haversineKm(p, at), bearingDeg: bearingDeg(p, at) };
}
