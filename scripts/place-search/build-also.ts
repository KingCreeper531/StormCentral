/**
 * Makes the second, small list of the place search (src/lib/place-search/data/also.br): rivers and well-known sights that
 * search.br lacks. It needs none of that one's downloads:
 *
 *   node scripts/place-search/run.mjs build-also <folder for the downloads>
 *
 * - NOAA National Water Prediction Service (public domain): its river gauges, each named by its river and a place on it.
 *   A river has no one point its weather could be told for; at a gauge people live, and floods are measured.
 * - GeoNames (CC BY 4.0): universities, bridges, bases, malls and the like that are known by several names.
 * - sights.txt: what neither has, written by hand.
 *
 * Who picks one gets the warnings for its point, so each is put on land, in its state, and clear of every border (bank.ts):
 * at the river in the county of the town it's called by.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import type { AlsoFile } from "../../src/lib/place-search/also";
import { nameKey } from "../../src/lib/place-search/text";
import { readList } from "../../src/lib/place-search/format";
import { readBanks } from "./bank";
import { SOURCES, zipLines } from "./sources";

const dir = path.resolve(process.argv[2] ?? "");
if (!process.argv[2]) throw new Error("usage: node scripts/place-search/run.mjs build-also <folder for the downloads>");
mkdirSync(path.join(dir, "gauges"), { recursive: true });
const OUT = path.join(import.meta.dirname, "../../src/lib/place-search/data/also.br");
const get = (url: string, file: string) => {
  if (!existsSync(file)) execFileSync("curl", ["-sSf", "--retry", "4", "--retry-all-errors", "-m", "600", "-o", file, url], { stdio: ["ignore", "ignore", "inherit"] });
  return file;
};

/* ---------- Where they lie ---------- */

const source = (name: "countyBounds" | "zones" | "marine") => get(SOURCES[name], path.join(dir, path.basename(SOURCES[name])));
const banks = readBanks({ countyBounds: source("countyBounds"), zones: source("zones"), marine: source("marine") });

/** The counties of the towns of a name, by name and state. */
const towns = new Map<string, { lat: number; lon: number; county: string }[]>();
{
  const list = await readList(brotliDecompressSync(readFileSync(path.join(path.dirname(OUT), "search.br"))));
  for (let cell = 0; cell + 1 < list.cells.length; cell++)
    for (let p = list.cells[cell]!; p < list.cells[cell + 1]!; p++) {
      const region = list.head.regions[list.region(p)]!;
      if (region.cc !== "US" || list.kind[p]! > 1 || !list.county(p)) continue;
      const k = `${nameKey(list.name(p))}|${region.short}`;
      const lat = Math.floor(cell / 360) - 90 + list.lat(p) / 65_536;
      const lon = (cell % 360) - 180 + list.lon(p) / 65_536;
      towns.set(k, [...(towns.get(k) ?? []), { lat, lon, county: `${list.head.counties[list.county(p)]!.replace(" (city)", " city")}, ${region.short}` }]);
    }
}
const flatKm = (a: { lat: number; lon: number }, lat: number, lon: number) => 111.2 * Math.hypot(a.lat - lat, (a.lon - lon) * Math.cos((lat * Math.PI) / 180));
/** The county of the town in "at Pine Brook". */
const countyOf = (where: string, state: string, lat: number, lon: number) =>
  (/^at /.test(where) && (towns.get(`${nameKey(where.slice(3))}|${state}`) ?? []).filter((t) => flatKm(t, lat, lon) < 12).sort((a, b) => flatKm(a, lat, lon) - flatKm(b, lat, lon))[0]?.county) || null;
const count = { moved: 0, far: 0, county: 0, state: 0, left: [] as string[] };
function put(label: string, lat: number, lon: number, state: string, county: string | null) {
  const to = banks.onLand(lat, lon, state, county);
  const before = banks.county(lat, lon);
  if (!to) count.left.push(`${label}, ${state}`);
  else if (to.km) {
    count.moved++;
    count.far = Math.max(count.far, to.km);
    if (before && !before.endsWith(`, ${state}`)) count.state++;
    else if (before !== banks.county(to.lat, to.lon)) count.county++;
  }
  return to;
}

/* ---------- Rivers ---------- */

interface Gauge {
  lid: string;
  name: string;
  latitude: number;
  longitude: number;
  state?: { abbreviation?: string };
}
/** The whole country at once is more than the service answers in time. */
const boxes: [west: number, south: number, wide: number, high: number][] = [[-161, 18, 7, 5], [-68, 17, 4, 2], [144, 13, 2, 2]];
for (let x = -125; x <= -67; x += 4) for (let y = 24; y <= 48; y += 4) boxes.push([x, y, 4, 4]);
for (let x = -170; x <= -130; x += 10) for (let y = 54; y <= 66; y += 6) boxes.push([x, y, 10, 6]);
const gauges = new Map<string, Gauge>();
for (const [x, y, w, h] of boxes) {
  const file = get(`https://api.water.noaa.gov/nwps/v1/gauges?bbox.xmin=${x}&bbox.ymin=${y}&bbox.xmax=${x + w}&bbox.ymax=${y + h}&srid=EPSG_4326`, path.join(dir, "gauges", `${x}_${y}.json`));
  for (const g of (JSON.parse(readFileSync(file, "utf8")) as { gauges: Gauge[] }).gauges) gauges.set(g.lid, g);
}
if (gauges.size < 10_000) throw new Error(`Only ${gauges.size} gauges`);

/** Lakes and the sea are in search.br. */
const RUNS = /\b(?:River|Rivers|Creek|Fork|Forks|Bayou|Run|Brook|Stream|Canal|Branch|Slough|Rio|Arroyo|Kill|Wash|Prong|Draw|Swamp|Coulee|Gulch|Lick)\b/;
const SHORT: [RegExp, string][] = [[/\bFk\b/g, "Fork"], [/\bCr\b/g, "Creek"], [/\bRv?r\b/g, "River"], [/\bResv?(?:r|oir)?\b\.?/g, "Reservoir"], [/\bnr\b/gi, "near"], [/\babv\b/gi, "above"], [/\bblw\b/gi, "below"], [/\b(At|Near|Above|Below)\b/g, ""]];
const rivers = new Map<string, Map<string, string>>();
for (const { name, latitude, longitude, state } of gauges.values()) {
  let plain = name.replace(/^\s*\[[^\]]*\]|\s*\([^)]*\)?/g, " ");
  for (const [from, to] of SHORT) plain = plain.replace(from, (w) => to || w.toLowerCase());
  plain = plain.replace(/\s+/g, " ").trim();
  const [, river, rest] = /^(.+?) ((?:at|near|above|below) [^,]+)/.exec(plain) ?? [];
  const where = rest?.trim();
  if (!river || !where || !state?.abbreviation || !RUNS.test(river) || /tide|gauge|\d/i.test(river) || river.length > 40 || where.length > 45 || /\t|;/.test(plain)) continue;
  const on = put(`${river} ${where}`, latitude, longitude, state.abbreviation, countyOf(where, state.abbreviation, latitude, longitude));
  if (!on) continue;
  const points = rivers.get(river) ?? new Map<string, string>();
  points.set(`${where}|${state.abbreviation}`, `${where}|${state.abbreviation}|${on.lat.toFixed(4)}|${on.lon.toFixed(4)}`);
  rivers.set(river, points);
}

/* ---------- Sights ---------- */

const sights = new Map<string, string>();
const taken: { key: string; lat: number; lon: number }[] = [];
const near = (key: string, lat: number, lon: number) => taken.some((t) => t.key === key && Math.hypot(t.lat - lat, t.lon - lon) < 0.3);
function sight(name: string, state: string, lat: number, lon: number, others: string[], known: boolean) {
  const key = nameKey(name);
  if (near(key, lat, lon)) {
    if (known) throw new Error(`${name} is there twice`);
    return;
  }
  // A lake is meant to lie in the water.
  const at = /^Lake | Lake$/.test(name) ? { lat, lon } : put(name, lat, lon, state, null);
  if (!at) {
    if (known) throw new Error(`${name} is on no land in ${state}`);
    return;
  }
  for (const k of [key, ...others.map(nameKey)]) taken.push({ key: k, lat, lon });
  sights.set(`${name}|${lat}`, [name, state, at.lat.toFixed(4), at.lon.toFixed(4), known ? 1 : 0, others.join(";")].join("|"));
}
for (const line of readFileSync(path.join(import.meta.dirname, "sights.txt"), "utf8").split("\n")) {
  if (!line || line.startsWith("#")) continue;
  const [name, state, at, others] = line.split("|") as [string, string, string, string];
  const [lat, lon] = at.split(",").map(Number) as [number, number];
  if (!name || !/^[A-Z]{2}$/.test(state) || !(lat > 12 && lat < 72) || !(lon < -64 || lon > 144) || others === undefined) throw new Error(`Can't read: ${line}`);
  sight(name, state, lat, lon, others.split(";").filter(Boolean), true);
}
const KINDS = new Set("INSM BDG MALL STDM RSRT ARCH TOWR LTHSE UNIV RECR".split(" "));
const US = get("https://download.geonames.org/export/dump/US.zip", path.join(dir, "US.zip"));
for await (const lines of zipLines(US, "us.txt"))
  for (const line of lines) {
    const f = line.split("\t");
    const [name, others, code] = [f[1]!, f[3]!, f[7]!];
    const school = code === "SCH" && /\b(?:University|College|Institute of Technology)$/.test(name) && !/\b(?:Community|Junior|Technical|Beauty|Business|Bible|Career)\b/.test(name);
    if (f[6] !== "S" || !(KINDS.has(code) || school)) continue;
    // Known by several names it is a place people speak of; the thousands of others are only noted down.
    if (others.split(",").filter((n) => n && !/^https?:/.test(n)).length < (school ? 3 : 2)) continue;
    if (/\d|\(historical\)|\bDam\b/.test(name) || name.includes("|") || name.length > 60 || !/^[A-Z]{2}$/.test(f[10]!)) continue;
    sight(name, f[10]!, Number(f[4]), Number(f[5]), [], false);
  }

const file: AlsoFile = {
  made: new Date().toISOString().slice(0, 10),
  rivers: [...rivers].sort(([a], [b]) => (a < b ? -1 : 1)).map(([river, points]) => [river, ...[...points.values()].sort()].join("\t")).join("\n"),
  sights: [...sights.values()].sort().join("\n"),
};
const text = JSON.stringify(file);
const packed = brotliCompressSync(text, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 22 } });
writeFileSync(OUT, packed);
console.log(`${rivers.size} rivers with ${[...rivers.values()].reduce((n, p) => n + p.size, 0)} places, ${sights.size} sights: ${Math.round(text.length / 1024)} KB, packed ${Math.round(packed.length / 1024)} KB`);
console.log(`${count.moved} points moved, the farthest by ${count.far.toFixed(2)} km: ${count.state} from another state, ${count.county} into the county of their town`);
console.log(`Left out, as they're on no land in their state: ${count.left.length}`);
if (process.argv.includes("--left")) console.log(count.left.sort().join("\n"));
