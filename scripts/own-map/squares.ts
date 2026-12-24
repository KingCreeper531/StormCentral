/** Which squares of zoom 10 get streets: every one that touches the United States, its territories or their near shore. */
import { readFileSync } from "node:fs";
import type { Cell } from "../../src/lib/own-map/cells";
import { CELL_ZOOM } from "../../src/lib/own-map/cells";
import { createRequire } from "node:module";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";

type Ring = [number, number][];
const N = 2 ** CELL_ZOOM;
/** Bridges, islands and harbors just off the land, in squares (about 4 km). */
const MARGIN = 0.12;

const project = ([lon, lat]: readonly number[]): [number, number] => {
  const r = (Math.max(-85, Math.min(85, lat!)) * Math.PI) / 180;
  return [((lon! + 180) / 360) * N, ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * N];
};

/** The squares a set of outlines touches. */
export function squaresOf(polygons: number[][][][]): Cell[] {
  const hit = new Set<number>();
  const add = (x: number, y: number) => {
    for (const dx of [-MARGIN, 0, MARGIN])
      for (const dy of [-MARGIN, 0, MARGIN]) {
        const cx = Math.floor(x + dx), cy = Math.floor(y + dy);
        if (cx >= 0 && cy >= 0 && cx < N && cy < N) hit.add(cy * N + cx);
      }
  };
  for (const polygon of polygons) {
    const rings: Ring[] = polygon.map((r) => r.map(project));
    for (const ring of rings)
      for (let i = 1; i < ring.length; i++) {
        const [ax, ay] = ring[i - 1]!, [bx, by] = ring[i]!;
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 10));
        for (let s = 0; s <= steps; s++) add(ax + ((bx - ax) * s) / steps, ay + ((by - ay) * s) / steps);
      }
    // The inside: the squares whose middle is between two edges, row by row.
    const ys = rings.flat().map((p) => p[1]);
    for (let y = Math.floor(ys.reduce((a, b) => Math.min(a, b))); y <= ys.reduce((a, b) => Math.max(a, b)); y++) {
      const cuts: number[] = [];
      for (const ring of rings)
        for (let i = 1; i < ring.length; i++) {
          const [ax, ay] = ring[i - 1]!, [bx, by] = ring[i]!;
          if (ay > y + 0.5 !== by > y + 0.5) cuts.push(ax + ((y + 0.5 - ay) / (by - ay)) * (bx - ax));
        }
      cuts.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cuts.length; i += 2) for (let x = Math.ceil(cuts[i]! - 0.5); x <= cuts[i + 1]! - 0.5; x++) hit.add(y * N + x);
    }
  }
  return [...hit].sort((a, b) => a - b).map((i) => [i % N, Math.floor(i / N)] as const);
}

/** The Census Bureau's outlines (us-atlas): the states, DC, Puerto Rico and the islands. `states`: only these, by their FIPS code (40 is Oklahoma). */
export function usSquares(states?: readonly string[], file = "node_modules/us-atlas/counties-10m.json"): Cell[] {
  const { feature } = createRequire(import.meta.url)("topojson-client") as { feature: (topology: unknown, object: unknown) => FeatureCollection<Polygon | MultiPolygon> };
  const topo = JSON.parse(readFileSync(file, "utf8")) as { objects: { states: unknown } };
  const all = feature(topo, topo.objects.states).features.filter((f) => !states || states.includes(String(f.id)));
  if (!all.length) throw new Error(`No state ${states?.join(", ")}`);
  return squaresOf(all.flatMap((f) => (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates)));
}
