import { gunzipSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { Source } from "../scripts/own-map/source";

import { readTile, writeTile, type Layer } from "../src/lib/own-map/mvt";
const OUT = process.argv[2]!;
const PLACES: Record<string, [number, number]> = { chicago: [41.8827, -87.6278], denver: [39.7475, -104.9945], "oklahoma-city": [35.4695, -97.516], norman: [35.2205, -97.4425], miami: [25.7735, -80.1905] };
const Z = 14, R = 3;
const src = { buildings: "https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/2026-12-16.0/buildings.pmtiles" };
const s = await Source.open(src.buildings);
for (const [name, [lat, lon]] of Object.entries(PLACES)) {
  const n = 2 ** Z, X = Math.floor(((lon + 180) / 360) * n), Y = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
  let all = 0, tall = 0, floors = 0, parts = 0, before = 0, after = 0, most = 0; const keys = new Set<string>();
  for (let x = X - R; x <= X + R; x++) for (let y = Y - R; y <= Y + R; y++) {
    const [t] = await s.under(Z, [Z, x, y]); if (!t) continue;
    const layers = readTile(gunzipSync(t.data), (l) => l === "building" || l === "building_part");
    const out: Layer = { name: "buildings", extent: 4096, features: [] }, bare: Layer = { name: "buildings", extent: 4096, features: [] };
    for (const l of layers) { out.extent = bare.extent = l.extent; for (const f of l.features) {
      if (f.type !== 3 || String(f.props.is_underground).toLowerCase() === "true") continue; Object.keys(f.props).forEach((k) => keys.add(k));
      const part = l.name === "building_part"; const hasParts = String(f.props.has_parts).toLowerCase() === "true"; if (part) parts++; else { all++; if (Number(f.props.height) > 0) tall++; else if (Number(f.props.num_floors) > 0) floors++; bare.features.push({ ...f, props: {} }); }
      if (!part && hasParts) continue; // its parts are drawn instead
      const h = Number(f.props.height) || Number(f.props.num_floors) * 3.3 || 0, m = Number(f.props.min_height) || Number(f.props.min_floor) * 3.3 || 0; most = Math.max(most, h);
      out.features.push({ ...f, props: { ...(h ? { h: Math.round(h) } : {}), ...(m ? { m: Math.round(m) } : {}) } }); } }
    const a = writeTile([out]); after += a.length; before += writeTile([bare]).length; mkdirSync(`${OUT}/${Z}/${x}`, { recursive: true }); writeFileSync(`${OUT}/${Z}/${x}/${y}.pbf`, a);
  }
  console.log(name, `${X},${Y}`, "buildings", all, "with a height", ((100 * tall) / all).toFixed(0) + "%", "only floors", ((100 * floors) / all).toFixed(0) + "%", "parts", parts, "tallest", most, "| KB flat", (before / 1000).toFixed(0), "with heights", (after / 1000).toFixed(0), "|", [...keys].slice(0, 24).join(","));
}
process.exit(0);
