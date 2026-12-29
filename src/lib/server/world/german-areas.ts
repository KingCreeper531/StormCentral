/** The official outlines of the coasts, sea areas and lakes that Germany's warnings only name (scripts/german-areas.mjs). In the helper process only. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import type { Regions } from "../../world/cap";
import { shapeFrom, type Ring } from "../../world/shape";

let areas: Record<string, { name: string; polygons: Ring[][] }> | undefined;

export const germanAreas: Regions = (codes) => {
  areas ??= JSON.parse(gunzipSync(readFileSync(path.join(process.cwd(), "src/lib/server/data/german-areas.json.gz"))).toString()) as NonNullable<typeof areas>;
  const known = [...new Set(codes)].flatMap((c) => areas![c]?.polygons ?? []);
  return { ...shapeFrom(known.map((rings) => rings[0]!), known.flatMap((rings) => rings.slice(1))), missing: codes.some((c) => !areas![c]) };
};
