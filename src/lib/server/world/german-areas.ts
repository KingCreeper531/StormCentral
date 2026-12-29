/** The official outlines of the coasts, sea areas and lakes that Germany's warnings only name (scripts/german-areas.mjs). In the helper process only. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import type { Regions } from "../../world/cap";
import { shapeFrom, type Ring } from "../../world/shape";

let areas: Map<string, { name: string; polygons: Ring[][] }> | undefined;

export const germanAreas: Regions = (codes) => {
  areas ??= new Map(Object.entries(JSON.parse(gunzipSync(readFileSync(path.join(process.cwd(), "src/lib/server/data/german-areas.json.gz"))).toString()) as Record<string, { name: string; polygons: Ring[][] }>));
  const known = [...new Set(codes)].flatMap((c) => areas!.get(c)?.polygons ?? []);
  return { ...shapeFrom(known.map((rings) => rings[0]!), known.flatMap((rings) => rings.slice(1))), missing: codes.some((c) => !areas!.has(c)) };
};
