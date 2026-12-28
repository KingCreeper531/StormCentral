#!/usr/bin/env node
/**
 * Which country a place is in, for the official warnings of other countries: src/lib/server/data/world-countries.json.gz,
 * from Natural Earth's 1:10m countries (public domain), as the npm package world-atlas brings them. Borders are some
 * hundred meters rough, so the app asks for what's within ten kilometers as well. The names stay out: the app says
 * whose warnings it has, never whose land it is.
 *
 *   npm i --prefix <folder> world-atlas@2 topojson-client@3 iso-3166-1@2 && node scripts/world-countries.mjs <folder>
 */
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { gzipSync } from "node:zlib";

const from = createRequire(path.resolve(process.argv[2], "x.js"));
const world = from("world-atlas/countries-10m.json");
const { feature } = from("topojson-client");
const iso = from("iso-3166-1");

/** Those without a number of their own. The rest of them (bases, reefs, buffer zones) belong to nobody here. */
const BY_NAME = { Kosovo: "XK" };
/** To the hundredth of a degree a coast would be a kilometer off; to the thousandth it's a tenth of that. */
const SCALE = 1000;

function thin(ring) {
  const far = (a, b, p) => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  };
  const keep = new Set([0, ring.length - 1]);
  const half = ring.reduce((best, p, i) => (Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]) > Math.hypot(ring[best][0] - ring[0][0], ring[best][1] - ring[0][1]) ? i : best), 0);
  keep.add(half);
  const todo = [[0, half], [half, ring.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop();
    let [most, at] = [0.004, -1];
    for (let i = a + 1; i < b; i++) if (far(ring[a], ring[b], ring[i]) > most) [most, at] = [far(ring[a], ring[b], ring[i]), i];
    if (at > 0) {
      keep.add(at);
      todo.push([a, at], [at, b]);
    }
  }
  const out = ring.filter((_, i) => keep.has(i));
  // An island of a few hundred meters, or a turn of the globe's edge.
  return out.length >= 4 ? out : ring;
}

/** Russia's and Fiji's outlines go over the date line: on past 180 instead of back around the globe, where they'd hold half of Iceland. */
function unbroken(ring) {
  let turn = 0;
  return ring.map(([lon, lat], i) => {
    const step = i ? lon - ring[i - 1][0] : 0;
    if (Math.abs(step) > 180) turn -= Math.sign(step) * 360;
    return [lon + turn, lat];
  });
}

const out = {};
let corners = 0;
for (const f of feature(world, world.objects.countries).features) {
  const code = BY_NAME[f.properties.name] ?? (f.id && iso.whereNumeric(String(f.id))?.alpha2);
  // Antarctica lies around the pole: no ring on a map is that, and nobody warns there.
  if (!code || code === "AQ") continue;
  const polygons = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const p of polygons)
    (out[code] ??= []).push(
      p.map((ring) => {
        const steps = [];
        let [x, y] = [0, 0];
        for (const [lon, lat] of thin(unbroken(ring))) {
          const [a, b] = [Math.round(lon * SCALE), Math.round(lat * SCALE)];
          steps.push(a - x, b - y);
          [x, y] = [a, b];
        }
        corners += steps.length / 2;
        return steps;
      }),
    );
}
const file = gzipSync(JSON.stringify(out), { level: 9 });
writeFileSync(path.resolve(import.meta.dirname, "../src/lib/server/data/world-countries.json.gz"), file);
console.log(`${Object.keys(out).length} countries, ${corners} corners, ${file.length} bytes`);
