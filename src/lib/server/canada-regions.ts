import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import type { Region } from "../feeds/canada-early";

/** Number in the list, name, province, and each polygon's rings as steps in ten-thousandths of a degree (scripts/canada-regions.mjs). */
type Row = [number: string, name: string, province: string, polygons: number[][][]];
const FILE = path.join(process.cwd(), "src/lib/server/data/canada-regions.json.gz");

function ring(steps: readonly number[]): [number, number][] {
  let [x, y] = [0, 0];
  return Array.from({ length: steps.length / 2 }, (_, i) => [(x += steps[2 * i]!) / 1e4, (y += steps[2 * i + 1]!) / 1e4]);
}

/** Canada's regions on land and along its coasts, by the number they have in its warning files. No water: those files' lakes and seas hold cities. */
export function canadaRegions(file = FILE): (clc: string) => Region | null {
  const { regions } = JSON.parse(gunzipSync(readFileSync(file)).toString()) as { regions: Record<string, Row> };
  const rows = new Map(Object.entries(regions));
  return (clc) => {
    const row = rows.get(clc);
    return row ? { number: row[0], name: row[1], province: row[2], geometry: () => ({ type: "MultiPolygon", coordinates: row[3].map((p) => p.map(ring)) }) } : null;
  };
}
