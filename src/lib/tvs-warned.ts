import type { WeatherAlert } from "./api/types";
import { geometryContains, haversineKm, type LatLon } from "./geo";

/** A report of a tornado or a funnel cloud this near a rotation and its scan counts for it, as when the rule was tested. */
export const REPORT_KM = 10;
export const REPORT_MS = 30 * 60_000;

/**
 * What makes a triangle small was looked at when the list was made: in an older one all are large. A list is up to five
 * and a half minutes old by the time the next one comes, so with less they'd change to and fro.
 */
const LIST_MS = 6 * 60_000;

/** The weather service's (`kind`, `time`) or a spotter's (`category`, `createdAt`). */
interface Seen extends LatLon {
  kind?: string;
  time?: string;
  category?: string;
  createdAt?: number;
  hidden?: boolean;
}

/**
 * In a Tornado Warning, beside a tornado somebody reported, and in an old list no rotation has a small triangle. Our
 * server says the first two as well, but its list is made every two minutes and the page knows sooner. Only ever towards
 * large: a triangle is small only when this has said `pale`. `made`: when the list was. The radar's map loads this late
 * (radar/map-basics): until it's here, all are large.
 */
export function paleOnes<T extends LatLon & { small?: true; time: string }>(found: readonly T[], alerts: readonly Pick<WeatherAlert, "event" | "geometry" | "source">[], seen: readonly Seen[], made: string | undefined, now: number): readonly (T & { pale?: true })[] {
  // Most of the time there is none: the same list.
  if (!(now - Date.parse(made ?? "") <= LIST_MS) || !found.some((c) => c.small)) return found;
  const signs = seen.filter((r) => /tornado|funnel/.test(`${r.kind}${r.category}`) && !r.hidden);
  const large = (c: T) =>
    alerts.some((a) => /^tornado warning/i.test(a.event) && a.source !== "spotter" && geometryContains(a.geometry, c)) ||
    signs.some((r) => haversineKm(r, c) <= REPORT_KM && Math.abs((r.createdAt ?? Date.parse(r.time!)) - Date.parse(c.time)) <= REPORT_MS);
  return found.map((c) => (c.small && !large(c) ? { ...c, pale: true } : c));
}
