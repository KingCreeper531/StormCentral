/**
 * Outlines from a warning file. Whatever is in one, what comes out is closed, lies on the globe, is small, and says no
 * more than the issuer drew: nothing is joined, filled or rounded off into another shape.
 */
import type { PolygonalGeometry } from "../geo";

export type Point = [lon: number, lat: number];
export type Ring = Point[];
/** [west, south, east, north] */
export type Bounds = readonly [number, number, number, number];

/** The most corners one warning's shapes may have as they come. Colombia's 301 polygons have some 60,000. */
const CORNERS_MOST = 120_000;
/** Polygons times holes. */
const HOLES_MOST = 50_000;
/** Some 100 m, for the map alone. Whether a place lies in a warning goes by the shape as the issuer drew it (`Exact`). */
const TOLERANCE = 0.0009;
/** A circle, as a ring of so many corners. */
const ROUND = 48;

/** "lat,lon lat,lon ...": null for one that isn't a ring. */
function ringOf(text: string): Ring | null {
  const out: Ring = [];
  for (const pair of text.trim().split(/\s+/)) {
    const [lat, lon, ...more] = pair.split(",").map(Number);
    if (more.length || !(Math.abs(lat!) <= 90) || !(Math.abs(lon!) <= 180)) return null;
    if (out.length >= CORNERS_MOST) return null;
    const last = out.at(-1);
    if (!last || last[0] !== lon || last[1] !== lat) out.push([lon!, lat!]);
  }
  if (out.length < 3) return null;
  const [a, z] = [out[0]!, out.at(-1)!];
  if (a[0] !== z[0] || a[1] !== z[1]) out.push([...a]);
  return out.length >= 4 ? out : null;
}

/** "lat,lon km" */
function circleOf(text: string): Ring | null {
  const [, lat, lon, km] = (/^\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s+([\d.]+)\s*$/.exec(text) ?? []).map(Number);
  // One of no size marks a point, and one of a continent's isn't a warned area. Near a pole it would be none on a map.
  if (!(km! > 0 && km! <= 1_500) || !(Math.abs(lat!) <= 80) || !(Math.abs(lon!) <= 180)) return null;
  const [dy, dx] = [km! / 111.2, km! / (111.2 * Math.cos((lat! * Math.PI) / 180))];
  if (lon! - dx < -180 || lon! + dx > 180) return null;
  const ring = Array.from({ length: ROUND }, (_, i): Point => [lon! + dx * Math.sin((2 * Math.PI * i) / ROUND), lat! + dy * Math.cos((2 * Math.PI * i) / ROUND)]);
  return [...ring, ring[0]!];
}

const areaOf = (r: Ring) => Math.abs(r.reduce((sum, [x, y], i) => sum + (i ? r[i - 1]![0] * y - x * r[i - 1]![1] : 0), 0)) / 2;

/** Douglas-Peucker without recursion: one with 100,000 corners would go too deep. */
function simpler(ring: Ring, tolerance: number): Ring {
  const keep = new Uint8Array(ring.length);
  // A ring begins where it ends: its farthest corner splits it.
  let far = 0;
  for (let i = 1, most = 0; i < ring.length; i++) {
    const d = Math.hypot(ring[i]![0] - ring[0]![0], ring[i]![1] - ring[0]![1]);
    if (d > most) [most, far] = [d, i];
  }
  keep[0] = keep[far] = keep[ring.length - 1] = 1;
  const todo: [number, number][] = [[0, far], [far, ring.length - 1]];
  /** Real ones are done after some twenty for each corner; one made to be slow ends here, as it is. */
  let steps = ring.length * 100;
  while (todo.length) {
    const [from, to] = todo.pop()!;
    if ((steps -= to - from) < 0) return ring;
    const [[ax, ay], [bx, by]] = [ring[from]!, ring[to]!];
    const [dx, dy] = [bx - ax, by - ay];
    const len = dx * dx + dy * dy;
    let [most, at] = [tolerance, -1];
    for (let i = from + 1; i < to; i++) {
      const [x, y] = ring[i]!;
      const t = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len)) : 0;
      const d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
      if (d > most) [most, at] = [d, i];
    }
    if (at > 0) {
      keep[at] = 1;
      todo.push([from, at], [at, to]);
    }
  }
  const out = ring.filter((_, i) => keep[i]);
  return out.length >= 4 ? out : ring;
}

/** Whether a corner lies some 300 m off the line between two that are far apart: more than a splinter. */
function wide(ring: Ring): boolean {
  const from = (p: Point) => ring.reduce((a, b) => (Math.hypot(b[0] - p[0], b[1] - p[1]) > Math.hypot(a[0] - p[0], a[1] - p[1]) ? b : a));
  const a = from(ring[0]!);
  const b = from(a);
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return long > 0 && ring.some(([x, y]) => Math.abs((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / long > 0.003);
}

/** To the thousandth, as the map's packs keep them (hazard-packs.ts), without the corners that then fall together. */
function rounded(ring: Ring): Ring | null {
  const out: Ring = [];
  for (const [x, y] of ring) {
    const p: Point = [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000];
    const last = out.at(-1);
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  return out.length >= 4 && areaOf(out) > 0 ? out : null;
}

const inside = ([x, y]: Point, ring: Ring) => {
  let is = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [[ax, ay], [bx, by]] = [ring[i]!, ring[j]!];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) is = !is;
  }
  return is;
};

/**
 * The shape of `polygons` and `circles` without `holes`, each as the file writes it. `bad`: how many of them couldn't be
 * read or lie, whole or in part, outside `within`, the issuer's surroundings: a sign or two of the numbers in the wrong
 * place puts a warning over people it isn't for.
 */
export function shapeOf(polygons: readonly string[], circles: readonly string[], holes: readonly string[], within: Bounds): { geometry: PolygonalGeometry | null; exact: Exact; bad: number } {
  let bad = 0;
  let corners = 0;
  const [w, s, e, n] = within;
  const read = (text: string, how: (t: string) => Ring | null): Ring[] => {
    const ring = how(text);
    if (!ring || (corners += ring.length) > CORNERS_MOST || !ring.every(([x, y]) => x >= w && x <= e && y >= s && y <= n)) {
      bad++;
      return [];
    }
    return [ring];
  };
  const outer = [...polygons.flatMap((t) => read(t, ringOf)), ...circles.flatMap((t) => read(t, circleOf))];
  // Each hole is looked for in each polygon. Real ones have a few; with more than that they're left out, and it counts as not drawn right.
  const many = outer.length * holes.length > HOLES_MOST;
  if (many) bad++;
  const inner = (many ? [] : holes).flatMap((t) => {
    const ring = ringOf(t);
    return ring ? [ring] : [];
  });
  const shape = shapeFrom(outer, inner);
  return { ...shape, bad: bad + shape.bad };
}

/**
 * The same from rings, closed ones. A splinter that is too narrow for the map isn't counted as missing: `exact` has it. (In
 * Mexico's warnings a few of 2 to 300 m stand beside the large shape, and the whole country read "there may be one here".)
 * `bad`: wide ones that are lost all the same, because their corners come in the wrong order and the ring crosses itself.
 */
export function shapeFrom(outer: readonly Ring[], inner: readonly Ring[], tolerance = TOLERANCE): { geometry: PolygonalGeometry | null; exact: Exact; bad: number } {
  const shapes = outer.map((ring) => {
    const out = rounded(simpler(ring, tolerance));
    // One that is lost at this size is there all the same for whoever is in it.
    return { ring, rings: out ? [out] : [], holes: [] as Ring[] };
  });
  for (const hole of inner) {
    // Of the smallest that holds it: an island in a hole is another polygon. One that belongs to none is left out: too large is the better mistake.
    const of = shapes.filter(({ ring }) => inside(hole[0]!, ring)).sort((a, b) => areaOf(a.ring) - areaOf(b.ring))[0];
    if (!of) continue;
    of.holes.push(hole);
    const out = rounded(simpler(hole, tolerance));
    if (out && of.rings.length) of.rings.push(out);
  }
  const exact: Exact = shapes.map((x) => [x.ring, ...x.holes].map((r) => Float32Array.from(r.flat())));
  const drawn = shapes.filter((x) => x.rings.length);
  return { geometry: !drawn.length ? null : drawn.length === 1 ? { type: "Polygon", coordinates: drawn[0]!.rings } : { type: "MultiPolygon", coordinates: drawn.map((x) => x.rings) }, exact, bad: shapes.filter((x) => !x.rings.length && wide(x.ring)).length };
}

/** Polygons as the issuer drew them, each its outline and its holes, as lon, lat, lon, lat ... (to 2 m). */
export type Exact = Float32Array[][];

/** A town's one point stands for all of it, and outlines are drawn by hand: this near counts as inside. */
const INSIDE_KM = 0.2;
/** Whether a place lies in a shape, or within `nearKm` of it. */
export function placeIn(shape: Exact, { lat, lon }: { lat: number; lon: number }, nearKm: number): "inside" | "near" | null {
  const [ky, kx] = [111.2, 111.2 * Math.cos((lat * Math.PI) / 180)];
  let nearest = Infinity;
  for (const rings of shape) {
    let inside = false;
    for (const r of rings)
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
        const [ax, ay, bx, by] = [(r[i]! - lon) * kx, (r[i + 1]! - lat) * ky, (r[j]! - lon) * kx, (r[j + 1]! - lat) * ky];
        if (ay > 0 !== by > 0 && 0 < ((bx - ax) * -ay) / (by - ay) + ax) inside = !inside;
        const [dx, dy] = [bx - ax, by - ay];
        const len = dx * dx + dy * dy;
        const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
        nearest = Math.min(nearest, Math.hypot(ax + t * dx, ay + t * dy));
      }
    if (inside) return "inside";
  }
  return nearest <= INSIDE_KM ? "inside" : nearest <= nearKm ? "near" : null;
}

const ROWS = 64;
/** Where a shape lies on one latitude, west to east: [from, to, from, to ...], none of them twice. */
function along(shape: Exact, y: number): number[] {
  const parts: [number, number][] = [];
  for (const rings of shape) {
    const at: number[] = [];
    for (const r of rings)
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
        const [ax, ay, bx, by] = [r[i]!, r[i + 1]!, r[j]!, r[j + 1]!];
        if (ay > y !== by > y) at.push(((bx - ax) * (y - ay)) / (by - ay) + ax);
      }
    at.sort((a, b) => a - b);
    for (let i = 0; i + 1 < at.length; i += 2) parts.push([at[i]!, at[i + 1]!]);
  }
  const out: number[] = [];
  for (const [from, to] of parts.sort((a, b) => a[0] - b[0])) {
    if (out.length && from <= out.at(-1)!) out[out.length - 1] = Math.max(out.at(-1)!, to);
    else out.push(from, to);
  }
  return out;
}
/** How much of `a` lies in `b`, from 0 to 1, measured along some rows: neighbours share a border, and that's nothing. */
export function shareIn(a: Exact, b: Exact): number {
  let [south, north] = [Infinity, -Infinity];
  for (const rings of a) for (const r of rings) for (let i = 1; i < r.length; i += 2) [south, north] = [Math.min(south, r[i]!), Math.max(north, r[i]!)];
  let [all, both] = [0, 0];
  for (let n = 0; n < ROWS && north > south; n++) {
    const y = south + ((n + 0.5) / ROWS) * (north - south);
    const [p, q] = [along(a, y), along(b, y)];
    for (let i = 0; i < p.length; i += 2) all += p[i + 1]! - p[i]!;
    for (let i = 0, j = 0; i < p.length && j < q.length; ) {
      both += Math.max(0, Math.min(p[i + 1]!, q[j + 1]!) - Math.max(p[i]!, q[j]!));
      if (p[i + 1]! < q[j + 1]!) i += 2;
      else j += 2;
    }
  }
  return all ? both / all : 0;
}
