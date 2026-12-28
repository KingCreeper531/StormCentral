/**
 * The warnings' edges in pieces short enough to follow the ground, for drawing them once more over 3D terrain. Pure;
 * components/map/layers/ground-outline-layer.ts puts them on the map.
 */
import type { Feature, FeatureCollection, Position } from "geojson";

/** An official warning's edge, near enough to be drawn in full. */
export interface Edge {
  id: string;
  rings: Position[][];
  color: string;
  /** Around the line, and between a tornado warning's two. */
  casing: string;
  /** Of the line itself and of what is between the two, in pixels. */
  width: number;
  gap: number;
  order: number;
}

/** From the shapes the warnings' own layers draw (warnings-style): the storm-based ones and the orders, as those have them near by. No advisory, no watch and nothing unofficial: that would be a net over every mountain. */
export function edgesOf({ features }: FeatureCollection): Edge[] {
  return features
    .flatMap((f: Feature) => {
      const p = f.properties ?? {};
      const g = f.geometry;
      if (p.look !== "storm" || (g?.type !== "Polygon" && g?.type !== "MultiPolygon")) return [];
      const strong = p.emergency === 1;
      return [
        {
          id: String(p.id),
          rings: g.type === "Polygon" ? g.coordinates : g.coordinates.flat(),
          color: String((p.act === 1 && p.line) || p.color),
          casing: String(p.casing),
          width: p.act === 1 ? 3.6 : (strong ? 4.8 : 3.6) + (p.double === 1 ? (strong ? 5.4 : 3.6) : 0),
          gap: p.double === 1 && p.act !== 1 ? (strong ? 2.2 : 1.6) : 0,
          order: Number(p.order) || 0,
        },
      ];
    })
    .sort((a, b) => a.order - b.order);
}

export interface View {
  west: number;
  south: number;
  east: number;
  north: number;
}
/** No more pieces than this in one picture. */
export const MOST = 3000;

/** Without the corners that are nearer than `least` to the one before: a coast has thousands that nobody can tell apart. */
function thinned(ring: readonly Position[], least: number): Position[] {
  const out: Position[] = [];
  ring.forEach((p, i) => {
    const last = out.at(-1);
    if (!last || i === ring.length - 1 || Math.hypot(p[0]! - last[0]!, p[1]! - last[1]!) >= least) out.push(p);
  });
  return out;
}

/** A ring's pieces in view, none longer than `step` degrees, so that they follow the ground. From end to end: lon, lat, lon, lat. */
export function piecesOf(whole: readonly Position[], view: View, step: number): [number, number, number, number][] {
  const ring = thinned(whole, step / 4);
  const out: [number, number, number, number][] = [];
  for (let i = 1; i < ring.length; i++) {
    const [x0, y0] = ring[i - 1] as [number, number];
    const [x1, y1] = ring[i] as [number, number];
    // Only the part of a long side that is in view.
    let [from, to] = [0, 1];
    for (const [a, d, low, high] of [[x0, x1 - x0, view.west, view.east], [y0, y1 - y0, view.south, view.north]] as const) {
      if (!d) {
        if (a < low || a > high) to = -1;
        continue;
      }
      const [s, t] = [(low - a) / d, (high - a) / d];
      from = Math.max(from, Math.min(s, t));
      to = Math.min(to, Math.max(s, t));
    }
    if (from >= to) continue;
    const n = Math.max(1, Math.ceil((Math.hypot(x1 - x0, y1 - y0) * (to - from)) / step));
    const at = (k: number) => from + ((to - from) * k) / n;
    for (let k = 0; k < n; k++) out.push([x0 + (x1 - x0) * at(k), y0 + (y1 - y0) * at(k), x0 + (x1 - x0) * at(k + 1), y0 + (y1 - y0) * at(k + 1)]);
  }
  return out;
}

/** All edges' pieces, as fine as `step` where that isn't too many. The most dangerous last: on top, and never left out for another. */
export function allPieces(edges: readonly Edge[], view: View, step: number): { edge: Edge; piece: [number, number, number, number] }[] {
  for (let s = step; ; s *= 2) {
    const all = edges.flatMap((edge) => edge.rings.flatMap((r) => piecesOf(r, view, s).map((piece) => ({ edge, piece }))));
    if (all.length <= MOST || s > step * 8) return all.slice(-MOST);
  }
}
