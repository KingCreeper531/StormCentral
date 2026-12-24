import type { Feature, FeatureCollection, MultiPolygon, Point, Position } from "geojson";
import type { BBox } from "../geo";
import { GRID, THERE, UNKNOWN_FROM, half, type NextHourKind } from "./next-hour";

/**
 * The edges of "likely" and "very likely" as lines for the map. The chance is a value for each 2 km that jumps from one to
 * the next; the lines follow it evened out over a few of them, and leave out what's too small to read at this zoom.
 */

type Ring = [number, number][];
/** A frame of values, row by row. */
interface Field {
  w: number;
  h: number;
  v: Float32Array;
}

/** At most this many values to a side: the lines get no better with more. */
const MOST = 190;
/** Smaller than this many values: too small for a word, and rarely more than chance. */
const SMALLEST = 80;

function smooth({ w, h, v }: Field): Field {
  let from = v;
  for (let pass = 0; pass < 5; pass++) {
    const to = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let sum = 0;
        let n = 0;
        for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) {
          sum += from[j * w + i]!;
          n++;
        }
        to[y * w + x] = sum / n;
      }
    from = to;
  }
  return { w, h, v: from };
}

/** Closed rings around everything from `level` up (marching squares), in places of the frame. What's inside lies to the right. */
export function rings({ w, h, v }: Field, level: number): Ring[] {
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : v[y * w + x]!);
  const next = new Map<string, { to: string; point: [number, number] }>();
  const cross = (x0: number, y0: number, x1: number, y1: number): [string, [number, number]] => {
    const [a, b] = [at(x0, y0), at(x1, y1)];
    const p = Math.max(0.001, Math.min(0.999, (level - a) / (b - a)));
    const first = x0 < x1 || y0 < y1;
    return [first ? `${x0},${y0},${x1},${y1}` : `${x1},${y1},${x0},${y0}`, [x0 + (x1 - x0) * p, y0 + (y1 - y0) * p]];
  };
  for (let y = -1; y < h; y++)
    for (let x = -1; x < w; x++) {
      const corners = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]] as const;
      const inside = corners.map(([i, j]) => at(i, j) >= level);
      if (inside.every((s) => s === inside[0])) continue;
      // Going round the square: where it comes in, and where it leaves next.
      const turns = corners.flatMap((c, k) => {
        const d = corners[(k + 1) % 4]!;
        return inside[k] === inside[(k + 1) % 4] ? [] : [{ enters: !inside[k], cross: cross(c[0], c[1], d[0], d[1]) }];
      });
      turns.forEach((t, k) => {
        if (!t.enters) return;
        const out = turns[(k + 1) % turns.length]!;
        next.set(out.cross[0], { to: t.cross[0], point: out.cross[1] });
      });
    }
  const found: Ring[] = [];
  for (const start of [...next.keys()]) {
    if (!next.has(start)) continue;
    const ring: Ring = [];
    let key = start;
    for (let step = next.get(key); step; step = next.get(key)) {
      next.delete(key);
      ring.push(step.point);
      key = step.to;
    }
    if (ring.length > 3) found.push([...ring, ring[0]!]);
  }
  return found;
}

const area = (r: Ring) => r.reduce((sum, p, i) => sum + (i ? r[i - 1]![0] * p[1] - p[0] * r[i - 1]![1] : 0), 0) / 2;

function holds(r: Ring, [x, y]: [number, number]): boolean {
  let inside = false;
  for (let i = 1; i < r.length; i++) {
    const [[ax, ay], [bx, by]] = [r[i - 1]!, r[i]!];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

/** Rings as polygons with their holes. */
function polygons(all: Ring[]): Ring[][] {
  const big = all.filter((r) => Math.abs(area(r)) >= SMALLEST).sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
  const sign = Math.sign(area(big[0] ?? []));
  const out = big.filter((r) => Math.sign(area(r)) === sign).map((r) => [r]);
  // A hole belongs to the smallest that holds it.
  for (const hole of big) if (Math.sign(area(hole)) !== sign) out.findLast(([outer]) => Math.abs(area(outer!)) > Math.abs(area(hole)) && holds(outer!, hole[0]!))?.push(hole);
  return out;
}

export type EdgeKind = "likely" | "very" | "unknown";
const LEVELS: [EdgeKind, number][] = [
  ["likely", 4.5],
  ["very", 7.5],
];

/** The areas, and points for the words inside them. */
export type Edges = FeatureCollection<MultiPolygon | Point, { kind: EdgeKind }>;
export const NO_EDGES: Edges = { type: "FeatureCollection", features: [] };

/** Drawn beyond the view on every side, in views. */
const ROOM = 0.3;
/** What to draw for a view: some room on every side of it. */
export function around({ west, south, east, north }: BBox, room = ROOM): BBox {
  const [w, h] = [(east - west) * room, (north - south) * room];
  return { west: west - w, south: south - h, east: east + w, north: north + h };
}
export const reaches = (drawn: BBox, view: BBox) => drawn.west <= view.west && drawn.east >= view.east && drawn.south <= view.south && drawn.north >= view.north;

/** Words need this much ground around their middle, and are this far apart (values). */
const WORD_ROOM = 7;
const WORDS_APART = 45;

/** The middles of the widest places where `holds`, in view: at most three. */
function middles(w: number, h: number, holds: (i: number) => boolean): [number, number][] {
  const [left, top] = [w, h].map((n) => Math.round((n * ROOM) / (1 + 2 * ROOM))) as [number, number];
  // How far it is to the next place where it doesn't hold, from both corners.
  const far = new Float32Array(w * h);
  const inView = (x: number, y: number) => x >= left && y >= top && x < w - left && y < h - top;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) far[y * w + x] = inView(x, y) && holds(y * w + x) ? Math.min(far[y * w + x - 1]!, far[(y - 1) * w + x]!, far[(y - 1) * w + x - 1]!) + 1 : 0;
  for (let y = h - 2; y >= 0; y--) for (let x = w - 2; x >= 0; x--) far[y * w + x] = Math.min(far[y * w + x]!, far[y * w + x + 1]! + 1, far[(y + 1) * w + x]! + 1, far[(y + 1) * w + x + 1]! + 1);
  const found: [number, number][] = [];
  while (found.length < 3) {
    let best = -1;
    far.forEach((d, i) => {
      if (d >= WORD_ROOM && d > (far[best] ?? 0) && found.every(([x, y]) => Math.hypot((i % w) - x, Math.floor(i / w) - y) >= WORDS_APART)) best = i;
    });
    if (best < 0) break;
    found.push([best % w, Math.floor(best / w)]);
  }
  return found;
}

/** The edges in a box. Rain that was there already counts as inside: it isn't a hole in "likely". */
export function edgesFor(cells: Uint8Array, kind: NextHourKind, box: BBox): Edges {
  const cut = (v: number, to: number) => Math.max(0, Math.min(to, v));
  const x0 = cut(Math.floor((box.west - GRID.west) / GRID.cell), GRID.cols);
  const x1 = cut(Math.ceil((box.east - GRID.west) / GRID.cell), GRID.cols);
  const y0 = cut(Math.floor((GRID.north - box.north) / GRID.cell), GRID.rows);
  const y1 = cut(Math.ceil((GRID.north - box.south) / GRID.cell), GRID.rows);
  const every = Math.max(1, Math.ceil(Math.max(x1 - x0, y1 - y0) / MOST));
  const [w, h] = [Math.floor((x1 - x0) / every), Math.floor((y1 - y0) / every)];
  if (w < 2 || h < 2) return NO_EDGES;
  const chance = new Float32Array(w * h);
  const unknown = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let known = 0;
      for (let j = 0; j < every; j++)
        for (let i = 0; i < every; i++) {
          const v = half(cells[(y0 + y * every + j) * GRID.cols + x0 + x * every + i]!, kind);
          if (v >= UNKNOWN_FROM) continue;
          sum += v === THERE ? 10 : v;
          known++;
        }
      chance[y * w + x] = known ? sum / known : 0;
      unknown[y * w + x] = known * 2 < every * every ? 1 : 0;
    }
  const place = ([x, y]: [number, number]): Position => [GRID.west + (x0 + (x + 0.5) * every) * GRID.cell, GRID.north - (y0 + (y + 0.5) * every) * GRID.cell];
  const feature = (kind: EdgeKind, field: Field, level: number): Feature<MultiPolygon, { kind: EdgeKind }> => ({ type: "Feature", properties: { kind }, geometry: { type: "MultiPolygon", coordinates: polygons(rings(field, level)).map((p) => p.map((r) => r.map(place))) } });
  const even = smooth({ w, h, v: chance });
  const words = (kind: EdgeKind, holds: (v: number) => boolean): Feature<Point, { kind: EdgeKind }>[] => middles(w, h, (i) => holds(even.v[i]!)).map((p) => ({ type: "Feature", properties: { kind }, geometry: { type: "Point", coordinates: place(p) } }));
  const [likely, very] = [LEVELS[0]![1], LEVELS[1]![1]];
  return { type: "FeatureCollection", features: [...words("very", (v) => v >= very), ...words("likely", (v) => v >= likely && v < very), ...LEVELS.map(([k, level]) => feature(k, even, level)), feature("unknown", { w, h, v: unknown }, 0.5)] };
}
