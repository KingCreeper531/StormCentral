import { NO_TOWN, PART, placeNames, RURAL } from "./broadcast/places";
import { distanceToGeometryKm, geometryContains, haversineKm, type PolygonalGeometry } from "./geo";

/**
 * The towns an official warning names, for the map while that warning is open: read from its own text, looked up in our
 * own list of places, and only those in or at its area. What isn't found, or could be one of two, is left out.
 */

/** "* Locations impacted include...", "Some locations that will experience flash flooding include...", "Other locations in the path of this storm include" (without dots). */
const LISTS = /\b(?:locations|cities|communities|areas|places)\b[^.]{0,80}?\binclude[sd]?(?:\.{3}|:)?[^\S\n]*\n?([\s\S]*?)(?:(?<!\.|\b(?:St|Ste|Mt|Ft|Pt))\.\s*(?:\n|$)|\n\s*\n|$)/gi;
/** "* This dangerous storm will be near...\n  Collins and Lone Star around 135 PM CDT." */
const NEAR = /\bwill be (?:near|over)\.{3}\s*\n([\s\S]*?)(?:\n\s*\n|$)/gi;
const WHEN = /\s+(?:around|about|by|at)\s+\d{3,4}\s*[AP]M\b.*$|\s+(?:around|about|by|at)\s+(?:noon|midnight)\b.*$/i;
/** More than any warning lists. */
export const MOST_NAMES = 80;
/** The widest box their places are looked up in, in degrees: a line of storms is well within. */
export const WIDEST = 4;

export function namedTowns(text: string): string[] {
  const near = [...text.matchAll(NEAR)].flatMap((m) => m[1]!.split(/\.\s*(?:\n|$)/).flatMap((line) => placeNames(line.replace(/\s+/g, " ").replace(WHEN, ""))));
  const listed = [...text.matchAll(LISTS)].flatMap((m) => placeNames(m[1]!));
  const all = [...near, ...listed].map((n) => n.replace(/^(?:and|or)\s+|[.\s]+$/g, "")).filter((n) => /^\p{Lu}/u.test(n) && !RURAL.test(n) && !NO_TOWN.test(n));
  return [...new Set(all)].slice(0, MOST_NAMES);
}

/** "Southeastern Moore", "Downtown Tulsa", "Pickens in White County" and "Mc Curtain" as our list has them. */
export const wholeTown = (name: string) =>
  name
    .replace(PART, "")
    .replace(/^Downtown\s+/i, "")
    .replace(/\s+in\s+.+\s(?:County|Parish)$/i, "")
    .replace(/^Mc\s+(?=\p{Lu})/u, "Mc");

/** A place of that name in our list. `weight`: 30 for every tenfold in people, 60 for a hundred (place-search/format). */
export interface Candidate {
  name: string;
  lat: number;
  lon: number;
  weight: number;
}
export type NamedAnswer = Record<string, Candidate[]>;

/** How far from its middle a town of that size reaches, in km: a warning names it for its edge. */
const reach = (weight: number) => (weight < 90 ? 2 : weight < 120 ? 4 : weight < 150 ? 8 : 15);
/** The same town listed twice, as a town and as a part of one. */
const SAME_KM = 4;
/** One of two by the same name is meant without a doubt when it has five times the people. */
const PLAINLY = 21;

/** The one that's meant, or null: none is there, or two are and nobody can say which. */
function meant(found: readonly Candidate[], area: PolygonalGeometry): Candidate | null {
  const near = found.filter((c) => geometryContains(area, c) || distanceToGeometryKm(area, c) <= reach(c.weight));
  const within = near.filter((c) => geometryContains(area, c));
  const [first, ...others] = [...(within.length ? within : near)].sort((a, b) => b.weight - a.weight);
  if (!first || others.some((c) => haversineKm(c, first) > SAME_KM && first.weight - c.weight < PLAINLY)) return null;
  // "O'Fallon" in a warning for St. Louis is the city just outside, not the neighborhood of that name within. Which one isn't always sure.
  if (near.some((c) => c.weight - first.weight >= PLAINLY)) return null;
  return first;
}

/** Where to look for them: around the area by as much as the largest town reaches. Null for an area too wide to be a storm's. */
export function boxAround(area: PolygonalGeometry, widest: number): [west: number, south: number, east: number, north: number] | null {
  const points = area.type === "Polygon" ? area.coordinates.flat() : area.coordinates.flat(2);
  const [lons, lats] = [points.map((p) => p[0]!), points.map((p) => p[1]!)];
  const out = (v: number, by: number) => Math.round((v + by) * 100) / 100;
  const box = [out(Math.min(...lons), -0.2), out(Math.min(...lats), -0.15), out(Math.max(...lons), 0.2), out(Math.max(...lats), 0.15)] as [number, number, number, number];
  return box.every(Number.isFinite) && box[2] - box[0] <= widest && box[3] - box[1] <= widest ? box : null;
}

/** Their places, the largest first, each town once. */
export function townsOnMap(names: readonly string[], found: NamedAnswer, area: PolygonalGeometry): Candidate[] {
  const out = new Map<string, Candidate>();
  for (const n of names) {
    const c = meant(found[n] ?? [], area);
    if (c) out.set(`${c.name} ${c.lat} ${c.lon}`, c);
  }
  return [...out.values()].sort((a, b) => b.weight - a.weight);
}
