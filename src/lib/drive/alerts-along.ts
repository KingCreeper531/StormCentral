/**
 * Which alerts lie over a drive while somebody is there. The whole line is looked at, not points along it: between
 * those a storm-based warning would slip through. The line is cut into pieces of a kilometre at most, and a piece
 * counts when its middle is inside an outline, or any of it comes within `NEAR_KM` of one: the outlines of whole zones
 * are only right to about a kilometre themselves, and nobody drives exactly our line.
 *
 * It's quick because each outline's edges are kept by latitude, in strips, so a piece is only held against those beside
 * it. The tests hold it against looking every 100 m with all edges.
 */
import { endsAt } from "../alerting/told";
import type { WeatherAlert } from "../api/types";

/** Where the drive is after how many seconds and kilometres. */
export type DrivePoint = readonly [lat: number, lon: number, seconds: number, km: number];

export interface AlertAlong {
  alert: WeatherAlert;
  /** The stretches of the way, in kilometres from the start. */
  parts: { from: number; to: number }[];
}

export const NEAR_KM = 2;
const PIECE_KM = 1;
/** Shorter bridges aren't told from a road beside the water: our line and the outline are each right to some 100 m. */
const OVER_KM = 2;
/** For those pieces this short: by whole kilometres a bridge of 2.1 is measured as 1 or as 3, by where the way begins. */
const OVER_PIECE_KM = 0.1;
/** A stretch goes on over a gap as short as this. */
const GAP_KM = 5;
const KM_PER_DEG = 111.2;

/** An outline's edges as x1, y1, x2, y2, and the polygon each belongs to. */
interface Shape {
  edges: Float64Array;
  polygon: Uint16Array;
  polygons: number;
  box: readonly [number, number, number, number];
  south: number;
  perDeg: number;
  strips: Uint32Array[];
}

const shapes = new WeakMap<object, Shape | null>();

function shapeOf(alert: WeatherAlert): Shape | null {
  const g = alert.geometry;
  if (!g) return null;
  const before = shapes.get(g);
  if (before !== undefined) return before;
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  const edges: number[] = [];
  const polygon: number[] = [];
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  polys.forEach((rings, p) => {
    for (const ring of rings)
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [x1, y1] = ring[j] as [number, number];
        const [x2, y2] = ring[i] as [number, number];
        edges.push(x1, y1, x2, y2);
        polygon.push(p);
        w = Math.min(w, x2);
        s = Math.min(s, y2);
        e = Math.max(e, x2);
        n = Math.max(n, y2);
      }
  });
  let shape: Shape | null = null;
  if (polygon.length) {
    const count = Math.max(1, Math.min(512, Math.ceil(polygon.length / 8)));
    const perDeg = count / Math.max(n - s, 1e-6);
    const at = (y: number) => Math.max(0, Math.min(count - 1, Math.floor((y - s) * perDeg)));
    const strips: number[][] = Array.from({ length: count }, () => []);
    for (let k = 0; k < polygon.length; k++) {
      const [a, b] = [at(edges[4 * k + 1]!), at(edges[4 * k + 3]!)];
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) strips[i]!.push(k);
    }
    shape = { edges: Float64Array.from(edges), polygon: Uint16Array.from(polygon), polygons: polys.length, box: [w, s, e, n], south: s, perDeg, strips: strips.map((x) => Uint32Array.from(x)) };
  }
  shapes.set(g, shape);
  return shape;
}

/** Whether an alert says where it is. One that doesn't may be on the way. */
export const hasOutline = (a: WeatherAlert) => shapeOf(a) !== null;

interface Piece {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Seconds and kilometres at its two ends. */
  t1: number;
  t2: number;
  km1: number;
  km2: number;
}

function piecesOf(line: readonly DrivePoint[], most: number): Piece[] {
  const out: Piece[] = [];
  // One place alone is a piece without length.
  if (line.length === 1) line = [line[0]!, line[0]!];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const x = (b[1] - a[1]) * Math.cos(((a[0] + b[0]) / 2) * (Math.PI / 180));
    const n = Math.max(1, Math.ceil((Math.hypot(x, b[0] - a[0]) * KM_PER_DEG) / most));
    const on = (k: 0 | 1 | 2 | 3, f: number) => a[k] + (b[k] - a[k]) * f;
    for (let j = 0; j < n; j++) {
      const [f, g] = [j / n, (j + 1) / n];
      out.push({ y1: on(0, f), x1: on(1, f), y2: on(0, g), x2: on(1, g), t1: on(2, f), t2: on(2, g), km1: on(3, f), km2: on(3, g) });
    }
  }
  return out;
}

/** Squared distance from a point to an edge, on a flat map. */
function toEdge(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const [dx, dy] = [bx - ax, by - ay];
  const l = dx * dx + dy * dy;
  const f = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return (px - ax - f * dx) ** 2 + (py - ay - f * dy) ** 2;
}

const side = (ax: number, ay: number, bx: number, by: number, px: number, py: number) => (bx - ax) * (py - ay) - (by - ay) * (px - ax);

function touches(s: Shape, p: Piece, over: boolean): boolean {
  const [w, south, e, n] = s.box;
  const mx = (p.x1 + p.x2) / 2;
  const my = (p.y1 + p.y2) / 2;
  const cos = Math.cos(my * (Math.PI / 180));
  const padY = NEAR_KM / KM_PER_DEG;
  const padX = padY / cos;
  const [top, low] = [Math.max(p.y1, p.y2) + padY, Math.min(p.y1, p.y2) - padY];
  if (top < south || low > n || Math.max(p.x1, p.x2) + padX < w || Math.min(p.x1, p.x2) - padX > e) return false;
  const last = s.strips.length - 1;
  const at = (y: number) => Math.max(0, Math.min(last, Math.floor((y - s.south) * s.perDeg)));
  // Everything relative to the piece's middle, in degrees of latitude.
  const [ax, ay, bx, by] = [(p.x1 - mx) * cos, p.y1 - my, (p.x2 - mx) * cos, p.y2 - my];
  const near = padY * padY;
  const odd = s.polygons === 1 ? null : new Uint8Array(s.polygons);
  let inside = false;
  const middle = at(my);
  for (let k = at(low); k <= at(top); k++) {
    for (const i of s.strips[k]!) {
      const x1 = (s.edges[4 * i]! - mx) * cos;
      const y1 = s.edges[4 * i + 1]! - my;
      const x2 = (s.edges[4 * i + 2]! - mx) * cos;
      const y2 = s.edges[4 * i + 3]! - my;
      // An edge lies in several strips: it's counted for the inside once, in the middle's own.
      if (k === middle && y1 > 0 !== y2 > 0 && 0 < ((x2 - x1) * -y1) / (y2 - y1) + x1) {
        if (odd) odd[s.polygon[i]!]! ^= 1;
        else inside = !inside;
      }
      if (over) continue;
      if (Math.max(x1, x2) < Math.min(ax, bx) - padY || Math.min(x1, x2) > Math.max(ax, bx) + padY) continue;
      if (Math.min(toEdge(ax, ay, x1, y1, x2, y2), toEdge(bx, by, x1, y1, x2, y2), toEdge(x1, y1, ax, ay, bx, by), toEdge(x2, y2, ax, ay, bx, by)) <= near) return true;
      if (side(ax, ay, bx, by, x1, y1) > 0 !== side(ax, ay, bx, by, x2, y2) > 0 && side(x1, y1, x2, y2, ax, ay) > 0 !== side(x1, y1, x2, y2, bx, by) > 0) return true;
    }
  }
  return inside || (odd?.includes(1) ?? false);
}

const timeOf = (s: string | null | undefined, or: number) => {
  const t = Date.parse(s ?? "");
  return Number.isFinite(t) ? t : or;
};

/** When an alert ends (epoch ms), Infinity until further notice (alerting/told.ts). An end that can't be read counts as none, never as over. */
export const endOf = (a: WeatherAlert): number => endsAt(a) || Infinity;

/** How far off the time at a place may be, either way: half an hour, and more the longer they've been driving. */
export const slackMs = (seconds: number) => Math.max(30 * 60_000, seconds * 1000 * 0.2);

/**
 * The alerts over the way that are in effect when somebody who left at `leave` (epoch ms) is there, each with its
 * stretches, in the order of the way. `over`: only where the way lies inside exact outlines for `OVER_KM` or more, as a
 * long bridge does in the zones of the sea; a road along the shore doesn't.
 */
export function alertsAlong(line: readonly DrivePoint[], leave: number, alerts: readonly WeatherAlert[], over = false): AlertAlong[] {
  const pieces = piecesOf(line, over ? OVER_PIECE_KM : PIECE_KM);
  // Sixteen pieces at a time first: most alerts are nowhere near.
  const groups: { from: number; box: [number, number, number, number] }[] = [];
  const pad = (NEAR_KM / KM_PER_DEG) * 2.5;
  for (let i = 0; i < pieces.length; i += 16) {
    const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of pieces.slice(i, i + 16)) {
      box[0] = Math.min(box[0], p.x1 - pad, p.x2 - pad);
      box[1] = Math.min(box[1], p.y1 - pad, p.y2 - pad);
      box[2] = Math.max(box[2], p.x1 + pad, p.x2 + pad);
      box[3] = Math.max(box[3], p.y1 + pad, p.y2 + pad);
    }
    groups.push({ from: i, box });
  }
  const out: AlertAlong[] = [];
  for (const alert of alerts) {
    const shape = shapeOf(alert);
    if (!shape) continue;
    const begins = timeOf(alert.onset ?? alert.effective, -Infinity);
    const ends = endOf(alert);
    const [w, s, e, n] = shape.box;
    const parts: AlertAlong["parts"] = [];
    for (const { from, box } of groups) {
      if (box[2] < w || box[0] > e || box[3] < s || box[1] > n) continue;
      for (const p of pieces.slice(from, from + 16)) {
        if (leave + p.t2 * 1000 + slackMs(p.t2) < begins || leave + p.t1 * 1000 - slackMs(p.t1) >= ends) continue;
        if (!touches(shape, p, over)) continue;
        const last = parts.at(-1);
        if (last && p.km1 - last.to <= (over ? 0.01 : GAP_KM)) last.to = p.km2;
        else parts.push({ from: p.km1, to: p.km2 });
      }
    }
    if (parts.length) out.push({ alert, parts });
  }
  if (over) {
    // By all of them together: the border between two zones of the sea crosses many a bridge.
    const water: AlertAlong["parts"] = [];
    for (const p of out.flatMap((x) => x.parts).sort((a, b) => a.from - b.from)) {
      const last = water.at(-1);
      if (last && p.from - last.to <= OVER_PIECE_KM) last.to = Math.max(last.to, p.to);
      else water.push({ ...p });
    }
    const long = water.filter((w) => w.to - w.from >= OVER_KM - OVER_PIECE_KM);
    for (const x of out) x.parts = x.parts.filter((p) => long.some((w) => p.from >= w.from && p.to <= w.to));
  }
  return out.filter((x) => x.parts.length).sort((a, b) => a.parts[0]!.from - b.parts[0]!.from);
}
