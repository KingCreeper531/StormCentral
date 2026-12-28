/**
 * What an alert's outline is made of, for those issued for whole zones: beside the alert, not in it, since only what draws
 * and what sends the map needs it. An alert without parts has only its own outline (its polygon, or a zone nobody knows).
 */
import type { WeatherAlert } from "../api/types";
import type { PolygonalGeometry } from "../geo";
import type { Shapes } from "./format";

export interface Parts {
  /** Which build of the shapes the numbers are of. */
  build: string;
  /** Zones by their number. */
  zones: readonly number[];
  /** What of it is no zone we know, as the service drew it. */
  rest: PolygonalGeometry | null;
}
/** Where a browser finds the zones of a pack: their shapes for the country, and the files with those for close up. */
export interface PackZones {
  shapes: Shapes;
  /** By zone: the file's address. */
  files: ReadonlyMap<number, string>;
}

interface Kept {
  parts: WeakMap<WeatherAlert, Parts>;
  packs: WeakMap<WeatherAlert, PackZones>;
}
/** One for the process: Next.js makes a copy of a module for each route. */
const kept = ((globalThis as { __stormcentralZones?: Kept }).__stormcentralZones ??= { parts: new WeakMap(), packs: new WeakMap() });

export const partsOf = (a: WeatherAlert): Parts | undefined => kept.parts.get(a);
export const packZonesOf = (a: WeatherAlert): PackZones | undefined => kept.packs.get(a);
export function setParts(a: WeatherAlert, parts: Parts, pack?: PackZones): void {
  kept.parts.set(a, parts);
  if (pack) kept.packs.set(a, pack);
}
/** The same alert in another object. */
export function sameParts(from: WeatherAlert, to: WeatherAlert): WeatherAlert {
  const parts = partsOf(from);
  if (parts && from !== to) setParts(to, parts, packZonesOf(from));
  return to;
}

const polygons = (g: PolygonalGeometry | null) => (!g ? [] : g.type === "Polygon" ? [g.coordinates] : g.coordinates);
/** Several outlines as one. */
export function together(outlines: readonly (PolygonalGeometry | null)[]): PolygonalGeometry | null {
  const all = outlines.flatMap(polygons);
  return !all.length ? null : ((all.length === 1 ? { type: "Polygon", coordinates: all[0]! } : { type: "MultiPolygon", coordinates: all }) as PolygonalGeometry);
}
