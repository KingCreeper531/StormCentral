import type { WeatherAlert } from "./api/types";
import type { PolygonalGeometry } from "./geo";
import { PLACE_KINDS } from "./place-words";
import type { AreaAnswer, Gap } from "./places/places";
import { SHOWN_KINDS } from "./places/kinds";

/** The kinds of warnings drawn around one storm. Emergencies are these too, with a tag. */
const STORM_WARNINGS: ReadonlySet<string> = new Set(["Tornado Warning", "Severe Thunderstorm Warning", "Flash Flood Warning"]);

export type CountedKind = keyof typeof PLACE_KINDS;
/** What is counted, in the order of the list: hospitals, then what holds the most people. */
const ORDER: readonly CountedKind[] = ["hospital", "emergencyHospital", "school", "care", "mobileHomes", "airport"];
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

/** How many of each kind. */
export function countPlaces(places: AreaAnswer["places"]): Record<CountedKind, number> {
  const n: Record<CountedKind, number> = { hospital: 0, emergencyHospital: 0, airport: 0, school: 0, care: 0, mobileHomes: 0 };
  for (const p of places) if (p.kind in n) n[p.kind]++;
  return n;
}

/** What a list lacks in some states, by the kind it's about. */
const GAPS: Partial<Record<CountedKind, Gap>> = { care: "assistedLiving", mobileHomes: "mobileHomes" };

/** A kind's line: what it's called there, and what is said of the number. Where the list has a gap never "none mapped". */
export function countLine(kind: CountedKind, n: number, missing: readonly Gap[]): { label: string; value: string } {
  const gap = GAPS[kind];
  const lacks = !!gap && missing.includes(gap);
  return {
    label: kind === "school" && missing.includes("privateSchools") ? "Public schools" : PLACE_KINDS[kind].many,
    value: n ? (lacks ? "{n} mapped, not all" : "{n} mapped") : !lacks ? "none mapped" : gap === "assistedLiving" ? "not all on our lists" : "not on our lists",
  };
}
