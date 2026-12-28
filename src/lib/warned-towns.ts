import { NO_TOWN, PART, placeNames, RURAL } from "./broadcast/places";
import { distanceToGeometryKm, geometryContains, haversineKm, type PolygonalGeometry } from "./geo";
import { nameKey } from "./place-search/text";
import { US_STATES } from "./us-states";

/**
 * The towns an official warning names, for the map while that warning is open: read from its own text, looked up in our
 * own list of places, and only those in or at its area. What isn't found, or could be one of two, is left out.
 */

/** "* Locations impacted include...", "Some locations that will experience flash flooding include...", "Other locations in the path of this storm include" (without dots). */
const LISTS = /\b(?:locations|cities|communities|areas|places)\b[^.]{0,80}?\binclude[sd]?(?:\.{3}|:)?[^\S\n]*\n?([\s\S]*?)(?:(?<!\.|\b(?:St|Ste|Mt|Ft|Pt))\.\s*(?:\n|$)|\n\s*\n|$)/gi;
/** "* This dangerous storm will be near...\n  Collins and Lone Star around 135 PM CDT." */
const NEAR = /\bwill be (?:near|over)\.{3}\s*\n([\s\S]*?)(?:\n\s*\n|$)/gi;
const WHEN = /\s+(?:around|about|by|at)\s+\d{3,4}\s*[AP]M\b.*$|\s+(?:around|about|by|at)\s+(?:noon|midnight)\b.*$/i;
/** Overland Park and College Park are towns; only what our list has as one is shown. */
const TOWN_PARK = /(?<!\b(?:State|National|County|City|Municipal|Regional|Memorial|Mobile Home|RV|Trailer|Theme|Amusement|Industrial))\s+Park$/i;
/** More than any warning lists. */
export const MOST_NAMES = 80;
/** The widest box their places are looked up in, in degrees: a line of storms is well within. */
export const WIDEST = 4;

export function namedTowns(text: string): string[] {
  const near = [...text.matchAll(NEAR)].flatMap((m) => m[1]!.split(/\.\s*(?:\n|$)/).flatMap((line) => placeNames(line.replace(/\s+/g, " ").replace(WHEN, ""))));
  const listed = [...text.matchAll(LISTS)].flatMap((m) => placeNames(m[1]!));
  const all = [...near, ...listed].map((n) => n.replace(/^(?:and|or)\s+|[.\s]+$/g, "")).filter((n) => /^\p{Lu}/u.test(n) && !RURAL.test(n) && (TOWN_PARK.test(n) || !NO_TOWN.test(n)));
  return [...new Set(all)].slice(0, MOST_NAMES);
}

/** "Southeastern Moore", "Downtown Tulsa", "Pickens in White County" and "Mc Curtain" as our list has them. */
export const wholeTown = (name: string) =>
  name
    .replace(PART, "")
    .replace(/^Downtown\s+/i, "")
    .replace(/\s+in\s+.+\s(?:County|Parish)$/i, "")
    .replace(/^Mc\s+(?=\p{Lu})/u, "Mc");

const STATE_AT_END = new RegExp(`^(.+?),?\\s+(${Object.values(US_STATES).join("|")})$`);
const codeOf = new Map(Object.entries(US_STATES).map(([code, name]) => [name, code]));
const CODE_AT_END = /^(.+?),?\s+([A-Z][A-Za-z])$/;
/** "Kansas City Kansas" is the one in Kansas, "Bristol Tn" the one in Tennessee. */
export function inState(name: string): { name: string; state: string } | null {
  const m = STATE_AT_END.exec(name);
  if (m) return { name: m[1]!, state: codeOf.get(m[2]!)! };
  const [, town, code] = CODE_AT_END.exec(name) ?? [];
  return town && US_STATES[code!.toUpperCase()] ? { name: town, state: code!.toUpperCase() } : null;
}

/** A place of that name in our list. `weight`: 30 for every tenfold in people, 60 for a hundred (place-search/format). */
export interface Candidate {
  name: string;
  lat: number;
  lon: number;
  weight: number;
  /** Its two letters. */
  state?: string;
}
/** `label`: its name with its state, where two of a name are shown. */
export interface Shown extends Candidate {
  label?: string;
}
export type NamedAnswer = Record<string, Candidate[]>;

/** How far from its middle a town of that size reaches, in km: a warning names it for its edge. */
const reach = (weight: number) => (weight < 90 ? 2 : weight < 120 ? 4 : weight < 150 ? 8 : 15);
/** The same town listed twice, as a town and as a part of one. */
const SAME_KM = 4;
/** One of two by the same name is meant without a doubt when it has five times the people. */
const PLAINLY = 21;

/** Two of a name, both in the area or both just outside, are both shown from this size (10,000 people): Kansas City, in Missouri and in Kansas. Of smaller ones, one is often a part of a town. */
const BOTH = 120;

/** Those that are meant: mostly one, or none, where nobody can say which. */
function meant(found: readonly Candidate[], area: PolygonalGeometry): Shown[] {
  const near = found.filter((c) => geometryContains(area, c) || distanceToGeometryKm(area, c) <= reach(c.weight));
  const within = near.filter((c) => geometryContains(area, c));
  const [first, ...others] = [...(within.length ? within : near)].sort((a, b) => b.weight - a.weight);
  if (!first) return [];
  // "O'Fallon" in a warning for St. Louis is the city just outside, not the neighborhood of that name within. Which one isn't always sure.
  if (near.some((c) => c.weight - first.weight >= PLAINLY)) return [];
  const alike = others.filter((c) => haversineKm(c, first) > SAME_KM && first.weight - c.weight < PLAINLY);
  if (!alike.length) return [first];
  const all = [first, ...alike];
  return all.every((c) => c.weight >= BOTH) && new Set(all.map((c) => c.state)).size === all.length ? all.map((c) => ({ ...c, label: `${c.name}, ${c.state}` })) : [];
}

/** Where to look for them: around the area by as much as the largest town reaches. Null for an area too wide to be a storm's. */
export function boxAround(area: PolygonalGeometry, widest: number): [west: number, south: number, east: number, north: number] | null {
  const points = area.type === "Polygon" ? area.coordinates.flat() : area.coordinates.flat(2);
  const [lons, lats] = [points.map((p) => p[0]!), points.map((p) => p[1]!)];
  const out = (v: number, by: number) => Math.round((v + by) * 100) / 100;
  const box = [out(Math.min(...lons), -0.2), out(Math.min(...lats), -0.15), out(Math.max(...lons), 0.2), out(Math.max(...lats), 0.15)] as [number, number, number, number];
  return box.every(Number.isFinite) && box[2] - box[0] <= widest && box[3] - box[1] <= widest ? box : null;
}

/** Their places, the largest first, each town once. `states`: those the warning is for, where it says so; they settle which of two is meant. */
export function townsOnMap(names: readonly string[], found: NamedAnswer, area: PolygonalGeometry, states: readonly string[] = []): Shown[] {
  const out = new Map<string, Shown>();
  // Not "Mount Washington": our list has a town of the whole name.
  const stated = (n: string) => ((found[n] ?? []).some((c) => nameKey(c.name) === nameKey(n)) ? null : inState(n));
  const withState = names.flatMap((n) => stated(n) ?? []);
  for (const n of names) {
    const own = stated(n);
    // With "Kansas City Kansas" in the list too, "Kansas City" is the other one.
    const taken = new Set(withState.filter((s) => s.name === n).map((s) => s.state));
    const all = (found[n] ?? []).filter((c) => (own ? c.state === own.state : !taken.has(c.state ?? "")));
    const first = meant(all, area);
    // Two are left, or none for certain: those in a state the warning is for. "Kansas City" in one for Missouri alone is never the one in Kansas.
    const clear = first.length === 1 || !states.length ? first : meant(all.filter((c) => states.includes(c.state ?? "")), area);
    for (const c of clear) out.set(`${c.name} ${c.lat} ${c.lon}`, own || taken.size ? { ...c, label: `${c.name}, ${c.state}` } : c);
  }
  return [...out.values()].sort((a, b) => b.weight - a.weight);
}
