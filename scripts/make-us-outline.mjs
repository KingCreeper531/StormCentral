#!/usr/bin/env node
/**
 * The outline of the 48 contiguous states for src/lib/us-outline.ts, from the US Census Bureau's 1:10,000,000 boundary
 * as packaged by us-atlas: simplified to about half a kilometre, which keeps Windsor out and Detroit in, and packed as
 * differences of thousandths of a degree. Run by hand; the boundary hardly ever changes.
 */
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { feature } from "topojson-client";

const TOLERANCE = 0.006;
const SMALLEST = 0.0008; // square degrees: islets under about 8 km² are left out
const topology = createRequire(import.meta.url)("us-atlas/nation-10m.json");
const nation = feature(topology, topology.objects.nation).features[0].geometry.coordinates;

const area = (ring) => Math.abs(ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0) / 2);
const k = Math.cos((40 * Math.PI) / 180);
function distance([x, y], [ax, ay], [bx, by]) {
  const [dx, dy] = [(bx - ax) * k, by - ay];
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((x - ax) * k * dx + (y - ay) * dy) / length)) : 0;
  return Math.hypot((x - ax) * k - t * dx, y - ay - t * dy);
}
function simplify(ring) {
  const keep = new Set([0, ring.length - 1]);
  const stack = [[0, ring.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let [most, at] = [0, -1];
    for (let i = a + 1; i < b; i++) {
      const d = distance(ring[i], ring[a], ring[b]);
      if (d > most) [most, at] = [d, i];
    }
    if (most > TOLERANCE) {
      keep.add(at);
      stack.push([a, at], [at, b]);
    }
  }
  return ring.filter((_, i) => keep.has(i));
}
function pack(v) {
  let n = v < 0 ? ~(v << 1) : v << 1;
  let out = "";
  for (; n >= 0x20; n >>= 5) out += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
  return out + String.fromCharCode(n + 63);
}
const packed = nation
  .map((polygon) => polygon[0])
  .filter((ring) => ring.every(([x, y]) => x > -126 && x < -66 && y > 24 && y < 50) && area(ring) > SMALLEST)
  .map((ring) => {
    let [px, py, out] = [0, 0, ""];
    for (const [lon, lat] of simplify(ring).slice(0, -1)) {
      const [x, y] = [Math.round(lon * 1000), Math.round(lat * 1000)];
      if (x === px && y === py) continue;
      out += pack(x - px) + pack(y - py);
      [px, py] = [x, y];
    }
    return out;
  });
const file = path.resolve(import.meta.dirname, "../src/lib/us-outline-data.ts");
writeFileSync(file, `// Made by scripts/make-us-outline.mjs from us-atlas (US Census Bureau, public domain). One string for each piece of land.\nexport const US_OUTLINE: readonly string[] = ${JSON.stringify(packed, null, 2)};\n`);
console.log(`${packed.length} rings, ${packed.join("").length} characters`);
