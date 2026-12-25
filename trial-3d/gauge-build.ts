/**
 * Builds the gauge post's trial page into out-3d/site:  npx esbuild trial-3d/gauge-build.ts --bundle --platform=node --format=esm --packages=external --outfile=out-3d/gauge-build.mjs && node out-3d/gauge-build.mjs harp1 krrt2 …
 * Saves NOAA's answer for each gauge and Overture's buildings around it. Then: python3 trial-3d/serve.py, http://127.0.0.1:3290/gauge.html?gauge=harp1
 */
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { build } from "esbuild";
import { Source } from "../scripts/own-map/source";
import { readTile, writeTile, type Layer } from "../src/lib/own-map/mvt";

const SITE = "out-3d/site";
const NWPS = "https://api.water.noaa.gov/nwps/v1/gauges";
mkdirSync(`${SITE}/gauge`, { recursive: true });
for (const d of ["fonts", "vendor", "icons"]) cpSync(`public/${d}`, `${SITE}/${d}`, { recursive: true });
cpSync("node_modules/maplibre-gl/dist/maplibre-gl.css", `${SITE}/maplibre-gl.css`);
cpSync("trial-3d/gauge.html", `${SITE}/gauge.html`);
const { NEXT_PUBLIC_OWN_MAP_URL = "", NEXT_PUBLIC_CARTO_KEY = "" } = process.env;
await build({ entryPoints: ["trial-3d/gauge3d.ts"], outfile: `${SITE}/gauge3d.js`, bundle: true, format: "esm", minify: true, alias: { "@": `${process.cwd()}/src` }, define: { "process.env.NEXT_PUBLIC_OWN_MAP_URL": JSON.stringify(NEXT_PUBLIC_OWN_MAP_URL), "process.env.NEXT_PUBLIC_CARTO_KEY": JSON.stringify(NEXT_PUBLIC_CARTO_KEY), "process.env.NEXT_PUBLIC_OWN_MAP": '"on"', "process.env.NODE_ENV": '"production"' }, logLevel: "warning" });

const source = process.argv.length > 2 ? await Source.open("https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/2026-12-16.0/buildings.pmtiles") : null;
const save = (f: string, v: unknown) => writeFileSync(`${SITE}/gauge/${f}.json`, JSON.stringify(v));
for (const [lid, day] of process.argv.slice(2).map((l) => l.toLowerCase().split("@") as [string, string?])) {
  const get = async (path: string) => {
    const r = await fetch(`${NWPS}/${lid}${path}`);
    if (!r.ok) throw new Error(`${r.status} for ${lid}${path}`);
    return r.json() as Promise<Record<string, never>>;
  };
  const [gauge, flow] = [await get(""), await get("/stageflow")];
  save(lid, gauge);
  save(`${lid}-flow`, flow);
  save(`${lid}-when`, { time: Date.now() });
  // harp1@2011-09-09: a past flood as a replay, from the crest NOAA has on record for that day. Then ?gauge=harp1-2011-09-09
  if (day) {
    const { crests, stageUnits } = gauge.flood as unknown as { crests: { historic: { occurredTime: string; stage: number }[] }; stageUnits: string };
    const crest = crests.historic.find((c) => c.occurredTime.startsWith(day));
    if (!crest) throw new Error(`no crest on record for ${lid} on ${day}`);
    save(`${lid}-${day}`, gauge);
    save(`${lid}-${day}-flow`, { observed: { primaryUnits: stageUnits, data: [{ validTime: crest.occurredTime, primary: crest.stage }] } });
    save(`${lid}-${day}-when`, { time: Date.parse(crest.occurredTime), replay: true });
  }
  const lat = Number(gauge.latitude);
  const n = 2 ** 14;
  const X = Math.floor(((Number(gauge.longitude) + 180) / 360) * n);
  const Y = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
  let all = 0;
  for (let x = X - 1; x <= X + 1; x++) {
    for (let y = Y - 1; y <= Y + 1; y++) {
      const [tile] = await source!.under(14, [14, x, y]);
      if (!tile) continue;
      const out: Layer = { name: "buildings", extent: 4096, features: [] };
      for (const l of readTile(gunzipSync(tile.data), (name) => name === "building" || name === "building_part")) {
        out.extent = l.extent;
        for (const f of l.features) {
          if (f.type !== 3 || String(f.props.is_underground).toLowerCase() === "true") continue;
          if (l.name === "building" && String(f.props.has_parts).toLowerCase() === "true") continue; // its parts are drawn instead
          const h = Number(f.props.height) || Number(f.props.num_floors) * 3.3 || 0;
          const m = Number(f.props.min_height) || Number(f.props.min_floor) * 3.3 || 0;
          out.features.push({ ...f, props: { ...(h ? { h: Math.round(h) } : {}), ...(m ? { m: Math.round(m) } : {}) } });
          all++;
        }
      }
      mkdirSync(`${SITE}/buildings/${lid}/14/${x}`, { recursive: true });
      writeFileSync(`${SITE}/buildings/${lid}/14/${x}/${y}.pbf`, writeTile([out]));
    }
  }
  console.log(lid, gauge.name, all, "buildings");
}
process.exit(0);
