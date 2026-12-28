/**
 * Where the sea or a Great Lake is near, for src/lib/sea-near.ts (and which office warns there, for feeds/water-alerts.ts): the National Weather Service's marine zones and
 * Environment Canada's marine areas, laid on a grid of sixteenths of a degree, with every cell that has a spot within
 * five miles of one, or eight of Canada's. `node scripts/place-search/run.mjs build-sea <folder for the downloads>`. Run by hand; the zones hardly change.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { shapes } from "./sources";

const ZONES = "https://www.weather.gov/source/gis/Shapefiles/WSOM/mz16ap26.zip";
const CANADA = "https://api.weather.gc.ca/collections/marineweather-realtime/items?f=json&limit=1000&lang=en";
const [SOUTH, NORTH, WEST, WIDTH, PER] = [-15, 72, 130, 180, 16];
/** As far as feeds/water-alerts.ts looks for either country's. */
const [REACH_KM, CANADA_REACH_KM] = [8, 13];

const dir = process.argv[2] ?? ".";
const get = (url: string, name: string) => {
  const file = path.join(dir, name);
  if (!existsSync(file)) execFileSync("curl", ["-sSf", "--retry", "3", "-A", "weather-page-test", "-o", file, url]);
  return file;
};
const rows = (NORTH - SOUTH) * PER;
const cols = WIDTH * PER;
/** The water is laid on cells a quarter as wide: a whole one for a drop of water would reach miles inland. */
const FINE = 4;
const [american, canadian] = [new Uint8Array(rows * cols * FINE ** 2), new Uint8Array(rows * cols * FINE ** 2)];
let water = american;
/** Degrees east of 130° E, all the way over the date line to 50° W. */
const x = (lon: number) => (((lon - WEST) % 360) + 360) % 360;
const mark = (lon: number, lat: number) => {
  const [r, c] = [Math.floor((lat - SOUTH) * PER * FINE), Math.floor(x(lon) * PER * FINE)];
  if (r >= 0 && r < rows * FINE && c >= 0 && c < cols * FINE) water[r * cols * FINE + c] = 1;
};
function lay(rings: ArrayLike<number>[]) {
  let [low, high] = [90, -90];
  for (const ring of rings)
    for (let i = 0; i + 3 < ring.length; i += 2) {
      const [ax, ay, bx, by] = [ring[i]!, ring[i + 1]!, ring[i + 2]!, ring[i + 3]!];
      [low, high] = [Math.min(low, ay), Math.max(high, ay)];
      const steps = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * PER * FINE * 2) || 1;
      for (let k = 0; k <= steps; k++) mark(ax + ((bx - ax) * k) / steps, ay + ((by - ay) * k) / steps);
    }
  for (let lat = Math.ceil(low * PER * FINE * 2) / PER / FINE / 2 + 1e-6; lat < high; lat += 1 / PER / FINE / 2) {
    const cuts: number[] = [];
    for (const ring of rings)
      for (let i = 0; i + 3 < ring.length; i += 2) {
        const [ax, ay, bx, by] = [ring[i]!, ring[i + 1]!, ring[i + 2]!, ring[i + 3]!];
        if (ay > lat !== by > lat) cuts.push(ax + ((lat - ay) * (bx - ax)) / (by - ay));
      }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) for (let lon = cuts[i]!; lon < cuts[i + 1]!; lon += 1 / PER / FINE / 2) mark(lon, lat);
  }
}
/** Which waters each forecast office warns for: its zones' west, south, east and north, in degrees, east of 130° E. */
const offices = new Map<string, [number, number, number, number]>();
/** As the map of warnings names them (San Juan "TJSJ"); Palau's and Micronesia's zones are Guam's. */
const OFFICE: Record<string, string> = { SJU: "TJSJ", PQW: "GUM", PQE: "GUM" };
for (const { is, rings } of shapes(get(ZONES, "mz16ap26.zip"))) {
  lay(rings);
  const office = OFFICE[is.WFO!] ?? is.WFO!;
  const box = offices.get(office) ?? [360, 90, 0, -90];
  for (const ring of rings)
    for (let i = 0; i + 1 < ring.length; i += 2) {
      const [e, lat] = [x(ring[i]!), ring[i + 1]!];
      [box[0], box[1], box[2], box[3]] = [Math.min(box[0], e), Math.min(box[1], lat), Math.max(box[2], e), Math.max(box[3], lat)];
    }
  offices.set(office, box);
}
const canada = JSON.parse(readFileSync(get(CANADA, "canada-marine.json"), "utf8")) as { features: { geometry: { coordinates: [number, number][][] } | null }[] };
if (canada.features.length < 150) throw new Error("Canada's areas aren't all there");
// Four of them have no outline.
water = canadian;
for (const { geometry } of canada.features) if (geometry) lay(geometry.coordinates.map((ring) => ring.flat()));

/** Every cell with a spot within `km` of the water, from the edges of the fine cells that have some. */
const near = new Uint8Array(rows * cols);
function spread(water: Uint8Array, km: number) {
  const fine = 111.2 / PER / FINE;
  for (let r = 0; r < rows * FINE; r++) {
    const wide = fine * Math.cos(((SOUTH + (r + 0.5) / PER / FINE) * Math.PI) / 180);
    const dy = Math.ceil(km / fine);
    for (let c = 0; c < cols * FINE; c++) {
      const at = r * cols * FINE + c;
      // Only from the water's edge: what lies within is near anyway.
      if (!water[at] || (water[at - 1] && water[at + 1] && water[at - cols * FINE] && water[at + cols * FINE] && ((near[Math.floor(r / FINE) * cols + Math.floor(c / FINE)] = 1), true))) continue;
      for (let j = -dy; j <= dy; j++) {
        const row = Math.floor((r + j) / FINE);
        const reach = Math.floor(Math.sqrt(Math.max(0, km ** 2 - (Math.max(0, Math.abs(j) - 1) * fine) ** 2)) / wide) + 1;
        if (row >= 0 && row < rows) near.fill(1, row * cols + Math.max(0, Math.floor((c - reach) / FINE)), row * cols + Math.min(cols, Math.floor((c + reach) / FINE) + 1));
      }
    }
  }
}
spread(american, REACH_KM);
spread(canadian, CANADA_REACH_KM);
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
const outward = ([w, s, e, n]: [number, number, number, number]) => [Math.floor(w * 10) / 10, Math.floor(s * 10) / 10, Math.ceil(e * 10) / 10, Math.ceil(n * 10) / 10];
writeFileSync(
  "src/lib/sea-offices-data.ts",
  `/** Made by scripts/place-search/build-sea.ts: the waters each forecast office warns for, as degrees east of 130° E and north: west, south, east, north. */\nexport const SEA_OFFICES: Record<string, readonly [number, number, number, number]> = {\n${[...offices].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, box]) => `  ${name}: ${JSON.stringify(outward(box)).replaceAll(",", ", ")},\n`).join("")}};\n`,
);
