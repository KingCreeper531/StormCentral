/**
 * The map squares a phone registers in place of its places, a quarter of a degree wide (about 28 by 22 km): "135:-325"
 * is the one from 33.75° N and 81.25° W, up and to the right. A warning goes to every square it touches, and each phone
 * compares it with its exact places itself.
 */
import type { PolygonalGeometry } from "../../geo";

type Ring = readonly (readonly number[])[];
/** The rings of one or more polygons, holes included: inside is inside an odd number of them. */
export type Rings = readonly Ring[];

const PER_DEGREE = 4;
const WORLD = 360 * PER_DEGREE;
/** What lies on a line between two squares is in both. */
const EDGE = 1e-9;

export const ringsOf = (g: PolygonalGeometry): Rings => (g.type === "Polygon" ? g.coordinates : g.coordinates.flat());

const name = (row: number, col: number) => `${row}:${((((col + WORLD / 2) % WORLD) + WORLD) % WORLD) - WORLD / 2}`;
export const squareAt = (lat: number, lon: number) => name(Math.floor(lat * PER_DEGREE), Math.floor(lon * PER_DEGREE));

/** A square's name in the one form there is for it, or null when it isn't one on Earth. */
export function validSquare(s: unknown): string | null {
  const [, lat, lon] = (typeof s === "string" && /^(-?\d{1,3}):(-?\d{1,3})$/.exec(s)) || [];
  if (lat == null || lon == null || Math.abs(Number(lat) + 0.5) > 90 * PER_DEGREE || Math.abs(Number(lon) + 0.5) > WORLD / 2) return null;
  return `${Number(lat)}:${Number(lon)}`;
}

/** The shorter way around. */
const turn = (degrees: number) => degrees - 360 * Math.round(degrees / 360);

/** Without the jump at the date line: each longitude is the one nearest to the last that means the same. */
function unrolled(ring: Ring, near: number): [lon: number, lat: number][] {
  let last = near;
  return ring.map(([lon = 0, lat = 0]) => [(last += turn(lon - last)), lat]);
}

/** Every square these rings touch. */
export function squaresOf(rings: Rings): Set<string> {
  const out = new Set<string>();
  const add = (row: number, west: number, east: number) => {
    for (let col = Math.floor((west - EDGE) * PER_DEGREE); col <= Math.floor((east + EDGE) * PER_DEGREE); col++) out.add(name(row, col));
  };
  /** Where outlines cross the middle of each row: what lies between two of them is inside. */
  const crossings = new Map<number, number[]>();
  for (const ring of rings) {
    const points = unrolled(ring, rings[0]?.[0]?.[0] ?? 0);
    points.forEach(([x1, y1], i) => {
      const [x2, y2] = points[(i + 1) % points.length]!;
      const [south, north] = [Math.min(y1, y2), Math.max(y1, y2)];
      const lonAt = (lat: number) => x1 + ((x2 - x1) * (Math.min(north, Math.max(south, lat)) - y1)) / (y2 - y1);
      for (let row = Math.floor((south - EDGE) * PER_DEGREE); row <= Math.floor((north + EDGE) * PER_DEGREE); row++) {
        const [a, b] = y1 === y2 ? [x1, x2] : [lonAt(row / PER_DEGREE), lonAt((row + 1) / PER_DEGREE)];
        add(row, Math.min(a, b), Math.max(a, b));
        const middle = (row + 0.5) / PER_DEGREE;
        if (y1 > middle !== y2 > middle) crossings.set(row, [...(crossings.get(row) ?? []), lonAt(middle)]);
      }
    });
  }
  for (const [row, lons] of crossings) {
    lons.sort((a, b) => a - b);
    for (let i = 0; i + 1 < lons.length; i += 2) add(row, lons[i]!, lons[i + 1]!);
  }
  return out;
}

/** Whether a point is inside. */
export function within(rings: Rings, lat: number, lon: number): boolean {
  let inside = false;
  for (const ring of rings) {
    let [x = 0, y = 0] = ring.at(-1) ?? [];
    // How far east of the point the outline is, on and on past the date line.
    let east = turn(x - lon);
    for (const [nextX = 0, nextY = 0] of ring) {
      const nextEast = east + turn(nextX - x);
      if (y > lat !== nextY > lat && east + ((nextEast - east) * (lat - y)) / (nextY - y) > 0) inside = !inside;
      [x, y, east] = [nextX, nextY, nextEast];
    }
  }
  return inside;
}

/** Points this far apart are looked at to see where a warning has grown: the NWS draws in hundredths of a degree. */
const STEP = 0.005;

/** The squares of `now` with a part in them that none of `before` covers. */
export function grownIn(now: Rings, before: readonly Rings[]): Set<string> {
  const same = JSON.stringify(now);
  if (before.some((b) => JSON.stringify(b) === same)) return new Set();
  const all = squaresOf(now);
  if (!before.length) return all;
  return new Set(
    [...all].filter((square) => {
      const [row, col] = square.split(":").map(Number) as [number, number];
      for (let lat = row / PER_DEGREE + STEP / 2; lat < (row + 1) / PER_DEGREE; lat += STEP)
        for (let lon = col / PER_DEGREE + STEP / 2; lon < (col + 1) / PER_DEGREE; lon += STEP) if (within(now, lat, lon) && !before.some((b) => within(b, lat, lon))) return true;
      return false;
    }),
  );
}
