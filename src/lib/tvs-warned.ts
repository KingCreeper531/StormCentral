import type { WeatherAlert } from "./api/types";
import { geometryContains, haversineKm, type LatLon } from "./geo";

/** A report of a tornado or a funnel cloud this near a rotation and its scan counts for it, as when the rule was tested. */
export const REPORT_KM = 10;
export const REPORT_MS = 30 * 60_000;

/** What makes a triangle small was looked at when the list was made: in an older one all are large. */
const LIST_MS = 5 * 60_000;

/** A Tornado Warning, or a Severe Thunderstorm Warning that says "tornado possible". */
export const speaksOfTornado = (a: Pick<WeatherAlert, "event" | "source" | "tags">) => a.source !== "spotter" && (/^tornado warning/i.test(a.event) || a.tags.includes("TORNADO POSSIBLE"));

/** The weather service's (`kind`, `time`) or a spotter's (`category`, `createdAt`). */
interface Seen extends LatLon {
  kind?: string;
  time?: string;
  category?: string;
  createdAt?: number;
  hidden?: boolean;
}

/** The storms the page tells of: those with a line, and the one that leads, also overhead, where it has none. */
export interface Told {
  lines?: readonly { storm: { id: string } }[];
  lead?: { storm?: { id: string } } | null;
}

/**
 * A triangle is small only when NOAA's fresh word is there and nothing else speaks for the storm: no warning that speaks
 * of a tornado, no tornado somebody reported beside it, and not the page itself (`told`; page and map never say two things about one storm). Our server says the first two as well, but its list is made every two minutes and the page knows sooner. Only ever towards
 * large: a triangle is small only when this has said `pale`. `made`: when the list was. The radar's map loads this late
 * (radar/map-basics): until it's here, all are large.
 */
export function paleOnes<T extends LatLon & { id: string; small?: true; time: string }>(found: readonly T[], alerts: readonly Pick<WeatherAlert, "event" | "geometry" | "source" | "tags">[], seen: readonly Seen[], told: Told, made: string | undefined, now: number): readonly (T & { pale?: true })[] {
  // Most of the time there is none: the same list.
  if (!(now - Date.parse(made ?? "") <= LIST_MS) || !found.some((c) => c.small)) return found;
  const signs = seen.filter((r) => /tornado|funnel/.test(`${r.kind}${r.category}`) && !r.hidden);
  const large = (c: T) =>
    told.lead?.storm?.id === c.id ||
    told.lines?.some((l) => l.storm.id === c.id) ||
    alerts.some((a) => speaksOfTornado(a) && geometryContains(a.geometry, c)) ||
    signs.some((r) => haversineKm(r, c) <= REPORT_KM && Math.abs((r.createdAt ?? Date.parse(r.time!)) - Date.parse(c.time)) <= REPORT_MS);
  return found.map((c) => (c.small && !large(c) ? { ...c, pale: true } : c));
}
