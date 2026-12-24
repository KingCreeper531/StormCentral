/**
 * The map squares a phone registers in place of its places, a quarter of a degree wide (about 28 by 22 km): "135:-325"
 * is the one from 33.75° N and 81.25° W, up and to the right. A warning goes to every square it touches, and each phone
 * compares it with its exact places itself.
 *
 * Browsers register smaller ones, a twentieth of a degree (about 5.5 by 4.5 km): "135:-325:7" is one of the 25 that the
 * square "135:-325" is cut into, counted from its south-west corner, eastwards first. Every message has to be shown by a
 * browser, also where the warning only touches the square and not the place, so that has to be rare.
 */
import type { PolygonalGeometry } from "../../geo";

type Ring = readonly (readonly number[])[];
/** The rings of one or more polygons, holes included: inside is inside an odd number of them. */
export type Rings = readonly Ring[];

const PER_DEGREE = 4;
const WORLD = 360 * PER_DEGREE;
/** Small squares along each side of a big one. */
const CUT = 5;
const SMALL_PER_DEGREE = PER_DEGREE * CUT;
/** What lies on a line between two squares is in both. */
const EDGE = 1e-9;

export const ringsOf = (g: PolygonalGeometry): Rings => (g.type === "Polygon" ? g.coordinates : g.coordinates.flat());

const bigName = (row: number, col: number) => `${row}:${((((col + WORLD / 2) % WORLD) + WORLD) % WORLD) - WORLD / 2}`;
export const squareAt = (lat: number, lon: number) => bigName(Math.floor(lat * PER_DEGREE), Math.floor(lon * PER_DEGREE));

const smallName = (row: number, col: number) => {
  const [big, east] = [Math.floor(row / CUT), Math.floor(col / CUT)];
  return `${bigName(big, east)}:${(row - big * CUT) * CUT + col - east * CUT}`;
};
/** The small one a point is in. */
export const smallSquareAt = (lat: number, lon: number) => smallName(Math.floor(lat * SMALL_PER_DEGREE), Math.floor(lon * SMALL_PER_DEGREE));
export const isSmall = (square: string) => square.split(":").length === 3;
/** The big one it is in. */
export const bigOf = (square: string) => square.split(":", 2).join(":");

/** Its south-west corner and how wide it is, in degrees. */
export function cornerOf(square: string): { south: number; west: number; size: number } {
  const [row = 0, col = 0, part] = square.split(":").map(Number);
  if (part == null) return { south: row / PER_DEGREE, west: col / PER_DEGREE, size: 1 / PER_DEGREE };
  return { south: (row * CUT + Math.floor(part / CUT)) / SMALL_PER_DEGREE, west: (col * CUT + (part % CUT)) / SMALL_PER_DEGREE, size: 1 / SMALL_PER_DEGREE };
}

/** A square's name in the one form there is for it, or null when it isn't one on Earth. */
export function validSquare(s: unknown): string | null {
  const [, lat, lon, part] = (typeof s === "string" && /^(-?\d{1,3}):(-?\d{1,3})(?::(\d{1,2}))?$/.exec(s)) || [];
  if (Number(part ?? 0) >= CUT * CUT) return null;
  if (lat == null || lon == null || Math.abs(Number(lat) + 0.5) > 90 * PER_DEGREE || Math.abs(Number(lon) + 0.5) > WORLD / 2) return null;
  return `${Number(lat)}:${Number(lon)}${part == null ? "" : `:${Number(part)}`}`;
}

/** The shorter way around. */
const turn = (degrees: number) => degrees - 360 * Math.round(degrees / 360);

/** Without the jump at the date line: each longitude is the one nearest to the last that means the same. */
function unrolled(ring: Ring, near: number): [lon: number, lat: number][] {
  let last = near;
  return ring.map(([lon = 0, lat = 0]) => [(last += turn(lon - last)), lat]);
}

/** Every small square these rings touch. */
export const smallSquaresOf = (rings: Rings) => squaresOf(rings, SMALL_PER_DEGREE, smallName);

/** Every square these rings touch. */
export function squaresOf(rings: Rings, PER_DEGREE = 4, name = bigName): Set<string> {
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

function everyPoint(square: string, is: (lat: number, lon: number) => boolean): boolean {
  const { south, west, size } = cornerOf(square);
  for (let lat = south + STEP / 2; lat < south + size; lat += STEP) for (let lon = west + STEP / 2; lon < west + size; lon += STEP) if (!is(lat, lon)) return false;
  return true;
}

/** The small squares that were wholly in `before`, and that `now` doesn't touch any more. */
export function smallLeftBy(now: Rings, before: Rings): Set<string> {
  const still = smallSquaresOf(now);
  const gone = [...smallSquaresOf(before)].filter((s) => !still.has(s));
  return new Set(gone.filter((square) => everyPoint(square, (lat, lon) => within(before, lat, lon))));
}

/** The small squares of `now` with a part in them that none of `before` covers. */
export const smallGrownIn = (now: Rings, before: readonly Rings[]) => grownIn(now, before, smallSquaresOf);

/** The squares of `now` with a part in them that none of `before` covers. */
export function grownIn(now: Rings, before: readonly Rings[], squaresIn: (rings: Rings) => Set<string> = squaresOf): Set<string> {
  const same = JSON.stringify(now);
  if (before.some((b) => JSON.stringify(b) === same)) return new Set();
  const all = squaresIn(now);
  if (!before.length) return all;
  return new Set(
    [...all].filter((square) => !everyPoint(square, (lat, lon) => !within(now, lat, lon) || before.some((b) => within(b, lat, lon)))),
  );
}

/**
 * What of these rings is in this square, for a message that would be too long with all of them. Inside is inside an odd
 * number of rings, as before; along its edges the square's own outline takes their place.
 */
export function cutTo(rings: Rings, square: string): Rings {
  const { south, west, size } = cornerOf(square);
  // A little more than the square, so that a place on its edge isn't on the outline.
  const [s, w, n, e] = [south - 0.01, west - 0.01, south + size + 0.01, west + size + 0.01];
  const sides: [inside: (p: number[]) => boolean, axis: 0 | 1, at: number][] = [
    [(p) => p[1]! >= s, 1, s],
    [(p) => p[1]! <= n, 1, n],
    [(p) => p[0]! >= w, 0, w],
    [(p) => p[0]! <= e, 0, e],
  ];
  return rings.flatMap((ring) => {
    let points: number[][] = unrolled(ring, (w + e) / 2);
    for (const [inside, axis, at] of sides) {
      points = points.flatMap((p, i) => {
        const q = points.at(i - 1)!;
        const out = inside(p) ? [p] : [];
        if (inside(p) === inside(q)) return out;
        const share = (at - q[axis]!) / (p[axis]! - q[axis]!);
        const cross = [q[0]! + (p[0]! - q[0]!) * share, q[1]! + (p[1]! - q[1]!) * share];
        cross[axis] = at;
        return [cross, ...out];
      });
    }
    return points.length > 2 ? [points as Ring] : [];
  });
}
