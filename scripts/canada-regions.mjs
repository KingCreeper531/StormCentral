/**
 * Makes src/lib/server/data/canada-regions.json.gz: the regions Environment Canada warns for, by their number in its warning
 * files (CLC), each with its number in the list ("fea1-905"), its name, province ("AB/SK", as the list writes two) and exact outline. From Canada's own
 * package, whose "hybrid" outlines are the list's to the corner (198 regions compared, December 28, 2026):
 *
 *   https://dd.weather.gc.ca/today/meteocode/geodata/ → the newest version's …_Land_Unproj.zip, unpacked
 *   node scripts/canada-regions.mjs <folder> <version>
 *
 * A new version comes about twice a year. Between versions a region that changed its name just isn't warned for early.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const [dir, version] = process.argv.slice(2);
if (!dir || !version) throw new Error("node scripts/canada-regions.mjs <folder> <version>");

function table(file) {
  const b = readFileSync(file);
  const [rows, head, size] = [b.readUInt32LE(4), b.readUInt16LE(8), b.readUInt16LE(10)];
  const fields = [];
  for (let o = 32; b[o] !== 13; o += 32) fields.push([b.toString("latin1", o, o + 11).split("\0")[0], b[o + 16]]);
  return Array.from({ length: rows }, (_, i) => {
    let o = head + i * size + 1;
    return Object.fromEntries(fields.map(([k, n]) => [k, b.toString("utf8", o, (o += n)).trim()]));
  });
}
function shapes(file) {
  const b = readFileSync(file);
  const out = [];
  for (let o = 100; o < b.length; ) {
    const [at, size] = [o + 8, b.readInt32BE(o + 4) * 2];
    o = at + size;
    if (b.readInt32LE(at) === 0) {
      out.push([]);
      continue;
    }
    const [parts, points] = [b.readInt32LE(at + 36), b.readInt32LE(at + 40)];
    const starts = [...Array.from({ length: parts }, (_, k) => b.readInt32LE(at + 44 + 4 * k)), points];
    const first = at + 44 + 4 * parts;
    out.push(starts.slice(0, -1).map((s, k) => Array.from({ length: starts[k + 1] - s }, (_, i) => [b.readDoubleLE(first + 16 * (s + i)), b.readDoubleLE(first + 16 * (s + i) + 8)])));
  }
  return out;
}
const area = (r) => r.reduce((sum, [x, y], i) => sum + (x * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * y), 0);
const inside = ([x, y], r) => r.reduce((yes, [ax, ay], i) => (([bx, by]) => (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !yes : yes))(r[(i + r.length - 1) % r.length]), false);
/** Rings that go clockwise are outlines, the others holes in one of them. */
function polygons(rings) {
  const out = rings.filter((r) => area(r) < 0).map((r) => [r]);
  for (const hole of rings.filter((r) => area(r) > 0)) (out.find(([r]) => inside(hole[0], r)) ?? []).push(hole);
  return out;
}
/** Ten-thousandths of a degree (some 10 m), each corner as the step from the one before. */
const steps = (ring) => {
  let [x, y] = [0, 0];
  return ring.flatMap(([lon, lat]) => {
    const [a, b] = [Math.round(lon * 1e4), Math.round(lat * 1e4)];
    const step = [a - x, b - y];
    [x, y] = [a, b];
    return step;
  });
};

const regions = {};
// The weather's regions first, then the coasts, the larger ones some warnings still use, and the tsunami zones.
for (const kind of ["PubMesoZone", "FldStdZone", "PubStdZone", "TsuStdZone"]) {
  const base = `${dir}/land_${kind}_hybrid_unproj`;
  const outlines = shapes(`${base}.shp`);
  for (const [i, r] of table(`${base}.dbf`).entries()) {
    if (r.COUNTRY_C !== "CA" || r.CLC.startsWith("00") || regions[r.CLC] || !outlines[i].length) continue;
    if (!/^fea\d-\d+$/.test(r.FEATURE_ID)) throw new Error(`${r.CLC} has no number`);
    regions[r.CLC] = [r.FEATURE_ID, r.NAME, r.PROVINCE_C.replace(",", "/"), polygons(outlines[i]).map((p) => p.map(steps))];
  }
}
const file = new URL("../src/lib/server/data/canada-regions.json.gz", import.meta.url);
writeFileSync(file, gzipSync(JSON.stringify({ version, regions }), { level: 9 }));
console.log(Object.keys(regions).length, "regions");
