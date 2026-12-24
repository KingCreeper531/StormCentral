import type { WeatherAlert } from "./api/types";
import type { PolygonalGeometry } from "./geo";
import { PLACE_KINDS } from "./place-words";
import { SHOWN_KINDS, type AreaAnswer, type PlaceKind } from "./places/places";

/** The kinds of warnings drawn around one storm. Emergencies are these too, with a tag. */
const STORM_WARNINGS: ReadonlySet<string> = new Set(["Tornado Warning", "Severe Thunderstorm Warning", "Flash Flood Warning"]);

export type CountedKind = keyof typeof PLACE_KINDS;
/** What is counted, in the order of the list: what holds the most people first. */
const ORDER: readonly CountedKind[] = ["school", "care", "mobileHomes", "airport"];
export const COUNTED_KINDS: readonly CountedKind[] = ORDER.filter((k) => SHOWN_KINDS.includes(k));

/**
 * The area to count people and places in: an official storm warning's own drawn shape. Null for everything else: a watch
 * or an advisory covers whole counties, and next to a spotter's warning the numbers would look official.
 */
export function areaToCount(a: Pick<WeatherAlert, "event" | "source" | "area" | "geometry">): PolygonalGeometry | null {
  if (!STORM_WARNINGS.has(a.event) || (a.source ?? "nws") !== "nws" || a.area) return null;
  return a.geometry?.coordinates.length ? a.geometry : null;
}

/** The same for the same shape: every look at the feed makes new objects. */
export const shapeKey = (g: PolygonalGeometry) => JSON.stringify(g.coordinates);

/** How many of each kind, hospitals never. */
export function countPlaces(places: AreaAnswer["places"]): Record<CountedKind, number> {
  const n: Record<CountedKind, number> = { airport: 0, school: 0, care: 0, mobileHomes: 0 };
  for (const p of places) if (p.kind !== "hospital" && p.kind in n) n[p.kind]++;
  return n;
}

/**
 * Where a list has next to nothing: Puerto Rico and the Virgin Islands (4 homes and no mobile home park for 3.3 million
 * people), and Hawaii's mobile home parks. "None mapped" would sound as if there were none.
 */
const HARDLY_LISTED: readonly { box: readonly [west: number, south: number, east: number, north: number]; kinds: readonly CountedKind[] }[] = [
  { box: [-68.5, 17, -64, 19.5], kinds: ["care", "mobileHomes"] },
  { box: [-179, 18, -154, 29], kinds: ["mobileHomes"] },
];
export function hardlyListed(shape: PolygonalGeometry): readonly CountedKind[] {
  const [lon, lat] = (shape.type === "Polygon" ? shape.coordinates[0]?.[0] : shape.coordinates[0]?.[0]?.[0]) ?? [];
  if (lon == null || lat == null) return [];
  return HARDLY_LISTED.find(({ box: [w, s, e, n] }) => lon >= w && lon <= e && lat >= s && lat <= n)?.kinds ?? [];
}

/** The first and last year of the lists that were counted. */
export function listYears(years: Record<PlaceKind, string>, kinds: readonly CountedKind[] = COUNTED_KINDS): { from: string; to: string } {
  const all = kinds.flatMap((k) => years[k].match(/\d{4}/g) ?? []).sort();
  return { from: all[0] ?? "", to: all.at(-1) ?? "" };
}
