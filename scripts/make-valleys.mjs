#!/usr/bin/env node
/**
 * How high the land lies around every place in the 48 states: the mean within 10 km, every 0.05 degrees, for
 * src/lib/valley.ts. From the elevation tiles the map's terrain uses (Mapzen and others, on AWS; zoom 8, about 450 m).
 * Writes public/valleys/<south>_<west>.txt, one for each two degrees, and says which of them exist. Run by hand:
 * mountains hardly ever change.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { inflateSync } from "node:zlib";
import { feature } from "topojson-client";

const Z = 8;
const N = 2 ** Z;
const PX = 256;
const STEP = 0.05;
const BLOCK = 2;
const RADIUS = 10_000;
/** Metres in one step of the packed heights. */
const UNIT = 5;
/** A block where nine in ten spots are this near to flat land's share (lib/valley) isn't written. */
const FLAT = 0.2;
const BOX = { south: 24, north: 50, west: -126, east: -66 };

const tileY = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * N;
const tileX = (lon) => ((lon + 180) / 360) * N;
const [x0, x1] = [Math.floor(tileX(BOX.west - 0.3)), Math.floor(tileX(BOX.east + 0.3))];
const [y0, y1] = [Math.floor(tileY(BOX.north + 0.3)), Math.floor(tileY(BOX.south - 0.3))];
const width = (x1 - x0 + 1) * PX;
const height = (y1 - y0 + 1) * PX;
const land = new Float32Array(width * height);

/** An 8-bit RGB PNG's pixels. */
function pixels(png) {
  const data = [];
  let at = 8;
  let colors = 0;
  while (at < png.length) {
    const size = png.readUInt32BE(at);
    const type = png.toString("latin1", at + 4, at + 8);
    if (type === "IHDR") {
      if (png[at + 16] !== 8 || png[at + 20] !== 0 || ![2, 6].includes(png[at + 17])) throw new Error("another kind of PNG");
      colors = png[at + 17] === 2 ? 3 : 4;
    }
    if (type === "IDAT") data.push(png.subarray(at + 8, at + 8 + size));
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(data));
  const row = PX * colors;
  const out = Buffer.alloc(row * PX);
  for (let y = 0; y < PX; y++) {
    const filter = raw[y * (row + 1)];
    for (let i = 0; i < row; i++) {
      const a = i >= colors ? out[y * row + i - colors] : 0;
      const b = y ? out[(y - 1) * row + i] : 0;
      const c = y && i >= colors ? out[(y - 1) * row + i - colors] : 0;
      const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
      const guess = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      out[y * row + i] = raw[y * (row + 1) + 1 + i] + guess;
    }
  }
  return { out, colors };
}

const tiles = [];
for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tiles.push([x, y]);
const get = async (url) => {
  for (let k = 0; ; k++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`${res.status} for ${url}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      if (k > 4) throw err;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** k));
    }
  }
};
await Promise.all(
  Array.from({ length: 16 }, async () => {
    for (let t = tiles.pop(); t; t = tiles.pop()) {
      const [x, y] = t;
      const { out, colors } = pixels(await get(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`));
      for (let j = 0; j < PX; j++)
        for (let i = 0; i < PX; i++) {
          const p = (j * PX + i) * colors;
          // The sea counts as its surface.
          land[((y - y0) * PX + j) * width + (x - x0) * PX + i] = Math.max(-90, out[p] * 256 + out[p + 1] + out[p + 2] / 256 - 32768);
        }
    }
  }),
);
for (let i = 0; i < land.length; i++) if (land[i] === -90) land[i] = 0;

const sums = new Float64Array((width + 1) * height);
for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) sums[y * (width + 1) + x + 1] = sums[y * (width + 1) + x] + land[y * width + x];
const metres = (lat) => (40_075_017 * Math.cos((lat * Math.PI) / 180)) / (N * PX);
const px = (lon) => tileX(lon) * PX - x0 * PX;
const py = (lat) => tileY(lat) * PX - y0 * PX;
function mean(lat, lon) {
  const r = RADIUS / metres(lat);
  const [cx, cy] = [Math.floor(px(lon)), Math.floor(py(lat))];
  let [sum, n] = [0, 0];
  for (let d = -Math.floor(r); d <= r; d++) {
    const w = Math.floor(Math.sqrt(r * r - d * d));
    const [a, b] = [Math.max(0, cx - w), Math.min(width, cx + w + 1)];
    sum += sums[(cy + d) * (width + 1) + b] - sums[(cy + d) * (width + 1) + a];
    n += b - a;
  }
  return sum / n;
}

const topology = createRequire(import.meta.url)("us-atlas/nation-10m.json");
const rings = feature(topology, topology.objects.nation).features[0].geometry.coordinates.map((polygon) => polygon[0]);
const ours = (lat, lon) =>
  rings.some((ring) => ring.reduce((inside, [x, y], i) => {
    const [px, py] = ring[(i + ring.length - 1) % ring.length];
    return y > lat !== py > lat && lon < ((px - x) * (lat - y)) / (py - y) + x ? !inside : inside;
  }, false));

/** As in src/lib/valley.ts. */
const share = (above) => Math.min(1, Math.max(0, (30 - above) / 90));
function pack(v) {
  let n = v < 0 ? ~(v << 1) : v << 1;
  let out = "";
  for (; n >= 0x20; n >>= 5) out += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
  return out + String.fromCharCode(n + 63);
}

const folder = path.resolve(import.meta.dirname, "../public/valleys");
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
const side = Math.round(BLOCK / STEP) + 1;
const names = [];
let bytes = 0;
for (let south = BOX.south; south < BOX.north; south += BLOCK)
  for (let west = BOX.west; west < BOX.east; west += BLOCK) {
    // Canada's and Mexico's aren't needed.
    if (!Array.from({ length: 400 }, (_, k) => [south + 0.05 + 0.1 * Math.floor(k / 20), west + 0.05 + 0.1 * (k % 20)]).some(([lat, lon]) => ours(lat, lon))) continue;
    const grid = Array.from({ length: side }, (_, i) => Array.from({ length: side }, (_, j) => Math.round(mean(south + i * STEP, west + j * STEP) / UNIT)));
    const off = [];
    let [seen, dry] = [0, 0];
    for (let y = Math.ceil(py(south + BLOCK)); y < py(south); y += 3)
      for (let x = Math.ceil(px(west)); x < px(west + BLOCK); x += 3) {
        const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + y0 * PX)) / (N * PX)))) * 180) / Math.PI;
        const lon = ((x + x0 * PX) / (N * PX)) * 360 - 180;
        const h = land[y * width + x];
        seen++;
        if (h <= 1) continue;
        dry++;
        const [f, g] = [Math.min(side - 1.001, Math.max(0, (lat - south) / STEP)), Math.min(side - 1.001, Math.max(0, (lon - west) / STEP))];
        const [i, j] = [Math.floor(f), Math.floor(g)];
        const [u, v] = [f - i, g - j];
        const around = UNIT * ((1 - u) * ((1 - v) * grid[i][j] + v * grid[i][j + 1]) + u * ((1 - v) * grid[i + 1][j] + v * grid[i + 1][j + 1]));
        off.push(Math.abs(share(h - around) - share(0)));
      }
    if (dry < 0.02 * seen) continue;
    off.sort((a, b) => a - b);
    if (off[Math.floor(off.length * 0.9)] <= FLAT) continue;
    // Row by row from the south-west, each as its difference to the one before (a row's first: to the row's below).
    let text = "";
    grid.forEach((row, i) => row.forEach((v, j) => (text += pack(v - (j ? row[j - 1] : i ? grid[i - 1][0] : 0)))));
    writeFileSync(path.join(folder, `${south}_${west}.txt`), text);
    names.push([south, west]);
    bytes += text.length;
  }
const rows = [];
for (let south = BOX.south; south < BOX.north; south += BLOCK) {
  let row = "";
  for (let west = BOX.west; west < BOX.east; west += BLOCK) row += names.some(([s, w]) => s === south && w === west) ? "x" : ".";
  rows.push(`  "${row}", // ${south}`);
}
console.log(`${names.length} files, ${Math.round(bytes / 1024)} KB. For BLOCKS in src/lib/valley.ts:\n${rows.join("\n")}`);
