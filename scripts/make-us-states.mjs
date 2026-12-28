#!/usr/bin/env node
/**
 * The outlines of the states and territories for src/lib/us-state-at.ts, which says in which of them a warning's area
 * lies: from the US Census Bureau's 1:10,000,000 boundaries as packaged by us-atlas, simplified to about two kilometres
 * (a border the same for both its states) and packed as differences of hundredths of a degree. Run by hand; the
 * boundaries hardly ever change.
 */
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { feature } from "topojson-client";

const TOLERANCE = 0.02;
const SMALLEST = 0.002; // square degrees: islets under about 20 km² are left out, unless there's nothing larger near
const CODES = "01AL 02AK 04AZ 05AR 06CA 08CO 09CT 10DE 11DC 12FL 13GA 15HI 16ID 17IL 18IN 19IA 20KS 21KY 22LA 23ME 24MD 25MA 26MI 27MN 28MS 29MO 30MT 31NE 32NV 33NH 34NJ 35NM 36NY 37NC 38ND 39OH 40OK 41OR 42PA 44RI 45SC 46SD 47TN 48TX 49UT 50VT 51VA 53WA 54WV 55WI 56WY 60AS 66GU 69MP 72PR 78VI";
const codeOf = Object.fromEntries(CODES.split(" ").map((c) => [c.slice(0, 2), c.slice(2)]));
const topology = createRequire(import.meta.url)("us-atlas/states-10m.json");

const area = (ring) => Math.abs(ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0) / 2);
function distance([x, y], [ax, ay], [bx, by]) {
  const k = Math.cos((y * Math.PI) / 180);
  const [dx, dy] = [(bx - ax) * k, by - ay];
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((x - ax) * k * dx + (y - ay) * dy) / length)) : 0;
  return Math.hypot((x - ax) * k - t * dx, y - ay - t * dy);
}
function simplify(line) {
  const closed = String(line[0]) === String(line.at(-1));
  // A ring of its own is split at the point farthest from its start.
  const far = closed ? line.reduce((best, p, i) => (Math.hypot(p[0] - line[0][0], p[1] - line[0][1]) > Math.hypot(line[best][0] - line[0][0], line[best][1] - line[0][1]) ? i : best), 0) : 0;
  const keep = new Set([0, far, line.length - 1]);
  const stack = far ? [[0, far], [far, line.length - 1]] : [[0, line.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let [most, at] = [0, -1];
    for (let i = a + 1; i < b; i++) {
      const d = distance(line[i], line[a], line[b]);
      if (d > most) [most, at] = [d, i];
    }
    if (most > TOLERANCE || (closed && keep.size < 4 && at > 0)) {
      keep.add(at);
      stack.push([a, at], [at, b]);
    }
  }
  return line.filter((_, i) => keep.has(i));
}
const { scale, translate } = topology.transform;
const arcs = topology.arcs.map((arc) => {
  let [x, y] = [0, 0];
  return simplify(arc.map(([dx, dy]) => [(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]]));
});
const plain = { type: "Topology", arcs, objects: topology.objects };

function pack(v) {
  let n = v < 0 ? ~(v << 1) : v << 1;
  let out = "";
  for (; n >= 0x20; n >>= 5) out += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
  return out + String.fromCharCode(n + 63);
}
const packed = {};
for (const { id, geometry } of feature(plain, plain.objects.states).features) {
  const rings = (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates).map(([outline]) => outline).sort((a, b) => area(b) - area(a));
  packed[codeOf[id]] = rings
    .filter((ring, i) => i < 3 || area(ring) > SMALLEST)
    .map((ring) => {
      let [px, py, out] = [0, 0, ""];
      for (const [lon, lat] of ring.slice(0, -1)) {
        const [x, y] = [Math.round(lon * 100), Math.round(lat * 100)];
        if (x === px && y === py) continue;
        out += pack(x - px) + pack(y - py);
        [px, py] = [x, y];
      }
      return out;
    });
}
const file = path.resolve(import.meta.dirname, "../src/lib/us-states-data.ts");
const lines = Object.entries(packed).sort(([a], [b]) => (a < b ? -1 : 1)).map(([code, rings]) => `  ${code}: ${JSON.stringify(rings)},`);
writeFileSync(file, `// Made by scripts/make-us-states.mjs from us-atlas (US Census Bureau, public domain). One string for each piece of land, the largest first.\nexport const STATE_OUTLINES: Readonly<Record<string, readonly string[]>> = {\n${lines.join("\n")}\n};\n`);
console.log(`${lines.length} states, ${Object.values(packed).flat().length} rings, ${Object.values(packed).flat().join("").length} characters`);
