/**
 * Outlines and names of the areas that warnings are given for by number, neighbors sharing their borders: Japan's
 * (scripts/japan-areas.mjs) and Ireland's (scripts/irish-areas.mjs). In the helper process only.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { shapeFrom, type Exact, type Point, type Ring } from "../../world/shape";
import type { PolygonalGeometry } from "../../geo";

interface File {
  scale: Point;
  translate: Point;
  /** Lines between areas, each once: steps in x and y. */
  arcs: number[][];
  /** Rings as numbers of arcs, in order; `~n` is the nth one backwards. Outlines go one way around and holes the other. */
  areas: Record<string, { name: string | null; rings: number[][] }>;
}
/** Read when first asked for. */
const kept = new Map<string, { areas: File["areas"]; lines: Point[][] }>();
function load(country: "irish" | "japan") {
  const had = kept.get(country);
  if (had) return had;
  const { scale, translate, arcs, areas } = JSON.parse(gunzipSync(readFileSync(path.join(process.cwd(), `src/lib/server/data/${country}-areas.json.gz`))).toString()) as File;
  const lines = arcs.map((steps) => {
    let [x, y] = [0, 0];
    return Array.from({ length: steps.length / 2 }, (_, i): Point => [(x += steps[2 * i]!) * scale[0] + translate[0], (y += steps[2 * i + 1]!) * scale[1] + translate[1]]);
  });
  const all = { areas, lines };
  kept.set(country, all);
  return all;
}

export const nameOf = (country: "irish" | "japan", code: string): string | null => load(country).areas[code]?.name ?? null;

/** On the whole country's map a coast to 300 m is enough, and a third of the size; who is inside goes by the areas as they are here (to 150 m). */
const TOLERANCE = 0.003;

/** Several areas as one, without the borders between them. `lacking`: some of them we have no outline of. */
export function together(country: "irish" | "japan", codes: readonly string[]): { geometry: PolygonalGeometry | null; exact: Exact; lacking: boolean } {
  const { areas, lines } = load(country);
  const known = [...new Set(codes)].filter((c) => areas[c]);
  // A line that two of them share is in one forwards and in the other backwards: it goes.
  const used = new Set<number>();
  for (const code of known) for (const ring of areas[code]!.rings) for (const arc of ring) if (!used.delete(~arc)) used.add(arc);
  const line = (arc: number) => (arc < 0 ? [...lines[~arc]!].reverse() : lines[arc]!);
  const key = (p: Point) => `${p[0]},${p[1]}`;
  const from = new Map<string, number[]>();
  for (const arc of used) {
    const start = key(line(arc)[0]!);
    from.set(start, [...(from.get(start) ?? []), arc]);
  }
  const rings: Ring[] = [];
  for (const first of used) {
    if (!used.has(first)) continue;
    const ring: Ring = [...line(first)];
    used.delete(first);
    // What is left always closes: at each corner as many lines end as begin.
    while (key(ring.at(-1)!) !== key(ring[0]!)) {
      const next = from.get(key(ring.at(-1)!))?.find((arc) => used.has(arc));
      if (next === undefined) throw new Error("an outline that doesn't close");
      used.delete(next);
      for (const p of line(next).slice(1)) ring.push(p);
    }
    if (ring.length >= 4) rings.push(ring);
  }
  /** Above zero: against the clock, as the holes go in this file. */
  const turn = (r: Ring) => r.reduce((sum, [x, y], i) => sum + (i ? (r[i - 1]![0] - r[0]![0]) * (y - r[0]![1]) - (x - r[0]![0]) * (r[i - 1]![1] - r[0]![1]) : 0), 0);
  const { geometry, exact } = shapeFrom(rings.filter((r) => turn(r) < 0), rings.filter((r) => turn(r) > 0), TOLERANCE);
  return { geometry, exact, lacking: known.length < new Set(codes).size };
}
