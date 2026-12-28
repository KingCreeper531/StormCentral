/**
 * Where the sea or a Great Lake is near, for src/lib/sea-near.ts: the National Weather Service's marine zones and
 * Environment Canada's marine areas, laid on a grid of sixteenths of a degree, with every cell that has a corner within
 * five miles of one. `node scripts/place-search/run.mjs build-sea <folder for the downloads>`. Run by hand; the zones hardly change.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { shapes } from "./sources";

const ZONES = "https://www.weather.gov/source/gis/Shapefiles/WSOM/mz16ap26.zip";
const CANADA = "https://api.weather.gc.ca/collections/marineweather-realtime/items?f=json&limit=1000&lang=en";
const [SOUTH, NORTH, WEST, WIDTH, PER] = [-15, 72, 140, 170, 16];
/** Five miles, and half a cell's diagonal on either side. */
const REACH_KM = 12;

const dir = process.argv[2] ?? ".";
const get = (url: string, name: string) => {
  const file = path.join(dir, name);
  if (!existsSync(file)) execFileSync("curl", ["-sSf", "--retry", "3", "-A", "weather-page-test", "-o", file, url]);
  return file;
};
const rows = (NORTH - SOUTH) * PER;
const cols = WIDTH * PER;
const water = new Uint8Array(rows * cols);
/** Degrees east of 140° E, all the way over the date line to 50° W. */
const x = (lon: number) => (((lon - WEST) % 360) + 360) % 360;
const mark = (lon: number, lat: number) => {
  const [r, c] = [Math.floor((lat - SOUTH) * PER), Math.floor(x(lon) * PER)];
  if (r >= 0 && r < rows && c >= 0 && c < cols) water[r * cols + c] = 1;
};
function lay(rings: ArrayLike<number>[]) {
  let [low, high] = [90, -90];
  for (const ring of rings)
    for (let i = 0; i + 3 < ring.length; i += 2) {
      const [ax, ay, bx, by] = [ring[i]!, ring[i + 1]!, ring[i + 2]!, ring[i + 3]!];
      [low, high] = [Math.min(low, ay), Math.max(high, ay)];
      const steps = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * PER * 2) || 1;
      for (let k = 0; k <= steps; k++) mark(ax + ((bx - ax) * k) / steps, ay + ((by - ay) * k) / steps);
    }
  for (let lat = Math.ceil(low * 32) / 32 + 1e-6; lat < high; lat += 1 / 32) {
    const cuts: number[] = [];
    for (const ring of rings)
      for (let i = 0; i + 3 < ring.length; i += 2) {
        const [ax, ay, bx, by] = [ring[i]!, ring[i + 1]!, ring[i + 2]!, ring[i + 3]!];
        if (ay > lat !== by > lat) cuts.push(ax + ((lat - ay) * (bx - ax)) / (by - ay));
      }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) for (let lon = cuts[i]!; lon < cuts[i + 1]!; lon += 1 / 32) mark(lon, lat);
  }
}
for (const { rings } of shapes(get(ZONES, "mz16ap26.zip"))) lay(rings);
const canada = JSON.parse(readFileSync(get(CANADA, "canada-marine.json"), "utf8")) as { features: { geometry: { coordinates: [number, number][][] } | null }[] };
if (canada.features.length < 150) throw new Error("Canada's areas aren't all there");
// Four of them have no outline.
for (const { geometry } of canada.features) if (geometry) lay(geometry.coordinates.map((ring) => ring.flat()));

const near = new Uint8Array(rows * cols);
for (let r = 0; r < rows; r++) {
  const kx = 111.2 * Math.cos(((SOUTH + (r + 0.5) / PER) * Math.PI) / 180);
  const dy = Math.floor((REACH_KM / 111.2) * PER);
  for (let c = 0; c < cols; c++) {
    if (!water[r * cols + c]) continue;
    for (let j = -dy; j <= dy; j++) {
      const reach = Math.floor((Math.sqrt(REACH_KM ** 2 - ((j / PER) * 111.2) ** 2) / kx) * PER);
      if (r + j >= 0 && r + j < rows) near.fill(1, (r + j) * cols + Math.max(0, c - reach), (r + j) * cols + Math.min(cols, c + reach + 1));
    }
  }
}
/** The lengths of the runs along a row, land first, five bits to a character; what is missing at the end is land. */
function pack(row: Uint8Array): string {
  let [out, is, from] = ["", 0, 0];
  for (let c = 0; c <= row.length; c++) {
    if (c < row.length && row[c] === is) continue;
    if (c === row.length && !is) break;
    let n = c - from;
    for (; n >= 0x20; n >>= 5) out += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
    out += String.fromCharCode(n + 63);
    [is, from] = [1 - is, c];
  }
  return out;
}
const lines = Array.from({ length: rows }, (_, r) => pack(near.subarray(r * cols, (r + 1) * cols)));
const body = `/** Made by scripts/place-search/build-sea.ts from the National Weather Service's marine zones and Environment Canada's marine areas. A row of cells to a line, from ${-SOUTH}° S. */\nexport const SEA_GRID = ${JSON.stringify(lines.join("\n"))}.split("\\n");\n`;
writeFileSync("src/lib/sea-grid-data.ts", body);
console.log(`${body.length} characters`);
