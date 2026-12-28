import type { WeatherAlert } from "./api/types";
import { geometryContains, type LatLon } from "./geo";

/**
 * In a Tornado Warning no rotation has a small triangle. Our server says so too, but its list is made every two minutes
 * and the page has a new warning sooner. Only ever towards large.
 */
export function largeInWarning<T extends LatLon & { small?: boolean }>(found: readonly T[], alerts: readonly Pick<WeatherAlert, "event" | "geometry" | "source">[]): readonly T[] {
  if (!found.some((c) => c.small)) return found;
  const inside = (c: T) => alerts.some((a) => /^tornado warning/i.test(a.event) && a.source !== "spotter" && geometryContains(a.geometry, c));
  return found.map((c) => (c.small && inside(c) ? { ...c, small: undefined } : c));
}
