/** A warning's shape in terms of the squares: which it touches, and which of a square's cells lie in it. */
import type { Geometry, Position } from "geojson";
import { pointInPolygon } from "../geo";
import { LINES, type Square } from "./format";
import { EVERY, turns } from "./turns";

type Ring = [number, number][];

/** A polygon, its holes after its outline. Longitudes run on past 180 instead of jumping to -180, and begin in -180 to 180. */
export interface Part {
  rings: Ring[];
  west: number;
  east: number;
  south: number;
  north: number;
}

/** A square a shape touches. `parts`: which of its polygons do, and the longitude of the square's west side as they count it. */
export interface Touched {
  lat: number;
  lon: number;
  parts: { part: Part; west: number }[];
}

/** The degree from -180 to 179 that means the same as `lon`. */
export const wrapped = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;

/** The ring without the jump at the date line. Null: not a ring of points on the earth, or one around a pole. */
function unwrap(ring: readonly Position[]): Ring | null {
  const out: Ring = [];
  for (const [lon, lat] of ring) {
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lat!) > 90 || Math.abs(lon!) > 540) return null;
    const before = out[out.length - 1];
    // The short way round.
    out.push([before ? lon! - 360 * Math.round((lon! - before[0]) / 360) : lon!, lat!]);
  }
  const first = out[0];
  return first && Math.abs(out[out.length - 1]![0] - first[0]) <= 180 ? out : null;
}

/** Twice the ring's area in square degrees. */
function area(ring: Ring): number {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) sum += (ring[j]![0] - ring[i]![0]) * (ring[j]![1] + ring[i]![1]);
  return Math.abs(sum);
}
/** A line or a point, as far as anyone living there goes (less than about 10 square metres). */
const FLAT = 1e-9;

function partOf(polygon: readonly (readonly Position[])[]): Part | "flat" | null {
  const rings: Ring[] = [];
  for (const raw of polygon) {
    const ring = unwrap(raw);
    if (!ring) return null;
    if (area(ring) > FLAT) rings.push(ring);
    else if (!rings.length) return "flat";
  }
  const outline = rings[0];
  if (!outline) return "flat";
  const range = (ring: Ring, axis: 0 | 1) => ring.reduce(([least, most], p) => [Math.min(least, p[axis]), Math.max(most, p[axis])], [Infinity, -Infinity]) as [number, number];
  const shift = (ring: Ring, by: number) => by && ring.forEach((p) => (p[0] += by));
  shift(outline, -360 * Math.floor((range(outline, 0)[0] + 180) / 360));
  const [west, east] = range(outline, 0);
  const [south, north] = range(outline, 1);
  if (east - west >= 360) return null;
  // Its holes may be written on the other side of the date line.
  for (const hole of rings.slice(1)) {
    const [w, e] = range(hole, 0);
    shift(hole, 360 * Math.round((west + east - w - e) / 720));
  }
  return { rings, west, east, south, north };
}

/** The polygons of a shape. Null: it has no area, or it is broken. */
export function partsOf(shape: Geometry): Part[] | null {
  const polygons = shape.type === "Polygon" ? [shape.coordinates] : shape.type === "MultiPolygon" ? shape.coordinates : [];
  const parts: Part[] = [];
  for (const polygon of polygons) {
    const part = partOf(polygon);
    if (!part) return null;
    if (part !== "flat") parts.push(part);
  }
  return parts.length ? parts : null;
}

/** Whether any of the edge a-b runs through the inside of the square, not just along its side. */
function crosses(a: [number, number], b: [number, number], west: number, south: number): boolean {
  let from = 0;
  let to = 1;
  for (const [p, d, low] of [
    [a[0], b[0] - a[0], west],
    [a[1], b[1] - a[1], south],
  ] as const) {
    if (d === 0) {
      if (p <= low || p >= low + 1) return false;
      continue;
    }
    const t = [(low - p) / d, (low + 1 - p) / d];
    from = Math.max(from, Math.min(t[0]!, t[1]!));
    to = Math.min(to, Math.max(t[0]!, t[1]!));
  }
  return to - from > 1e-9;
}

function touches(part: Part, west: number, south: number): boolean {
  for (const ring of part.rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (crosses(ring[j]!, ring[i]!, west, south)) return true;
  // No edge in it: it is all in or all out.
  return pointInPolygon(west + 0.5, south + 0.5, part.rings);
}

/** Every square the shape reaches into, one at a time, so that whoever asks can stop when it is enough. */
export function* squaresUnder(parts: readonly Part[]): Generator<{ lat: number; lon: number; part: Part; west: number }> {
  for (const part of parts)
    for (let lat = Math.floor(part.south); lat < part.north; lat++)
      for (let west = Math.floor(part.west); west < part.east; west++) if (touches(part, west, lat)) yield { lat, lon: wrapped(west), part, west };
}

/**
 * For each line of steps in a square, where a ring crosses it (in steps from the square's west side, not in order).
 * A step is inside when an odd number of crossings lies east of it.
 */
type Crossings = (number[] | undefined)[];

function crossings(ring: Ring, west: number, south: number): Crossings {
  const lines: Crossings = new Array(LINES);
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const x = (ring[j]![0] - west) * LINES;
    const y = (ring[j]![1] - south) * LINES - 0.5;
    const dy = (ring[i]![1] - south) * LINES - 0.5 - y;
    const slope = ((ring[i]![0] - west) * LINES - x) / dy;
    const first = Math.max(0, Math.ceil(Math.min(y, y + dy)));
    const end = Math.min(LINES, Math.ceil(Math.max(y, y + dy)));
    for (let line = first; line < end; line++) (lines[line] ??= []).push(x + (line - y) * slope);
  }
  return lines;
}

/** Adds up what `count` has for the cells inside the shape, once each. `col` and `row`: where they are, in steps. */
export async function sumInside({ parts }: Touched, { lat, col, row, people }: Pick<Square, "lat" | "col" | "row" | "people">): Promise<number> {
  const turn = turns();
  const inside = new Uint8Array(people.length);
  for (const { part, west } of parts) {
    const here: Uint8Array[] = [];
    for (const ring of part.rings) {
      const lines = crossings(ring, west, lat);
      const odd = new Uint8Array(people.length);
      for (let i = 0; i < odd.length; i++) {
        if (i % EVERY === 0) await turn();
        const line = lines[row[i]!];
        if (!line) continue;
        const x = col[i]! + 0.5;
        for (let k = 0; k < line.length; k++) if (line[k]! > x) odd[i]! ^= 1;
      }
      here.push(odd);
    }
    const [outline, ...holes] = here;
    for (let i = 0; i < inside.length; i++) if (outline![i] && !holes.some((hole) => hole[i])) inside[i] = 1;
  }
  let sum = 0;
  for (let i = 0; i < inside.length; i++) if (inside[i]) sum += people[i]!;
  return sum;
}
