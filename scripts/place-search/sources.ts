/**
 * The free lists our own place search is made of, where they come from and under what terms. `build.ts` gets them.
 *
 * - U.S. Census Bureau (public domain): the 2026 Gazetteer (every city, town and census-designated place, county and
 *   ZIP Code Tabulation Area), the 2025 population estimates, the 2025 cartographic boundaries and TIGER/Line water.
 * - National Weather Service (public domain): its forecast zones on land and at sea, so that no town is saved where it warns boats.
 * - USGS Geographic Names Information System (public domain): the hamlets and quarters the Census doesn't count.
 * - GeoNames (Creative Commons Attribution 4.0): the rest of the world, other names and spellings, populations, airports,
 *   lakes, parks and other landmarks, and the towns of ZIP codes. Needs credit: "GeoNames", with a link.
 */
import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, openSync, readFileSync, readSync, closeSync, statSync } from "node:fs";
import path from "node:path";
import { createInflateRaw, inflateRawSync } from "node:zlib";
import { StringDecoder } from "node:string_decoder";

const GAZETTEER = 2026;
const BOUNDARIES = 2025;
const POPULATION = 2025;
/** The newest files in effect: "z_" at https://www.weather.gov/gis/PublicZones, "mz" at https://www.weather.gov/gis/MarineZones. */
const ZONES = { land: "z_16ap26", marine: "mz16ap26" };
const CENSUS = "https://www2.census.gov";
const GEONAMES = "https://download.geonames.org/export";
const USGS = "https://prd-tnm.s3.amazonaws.com/StagedProducts/GeographicNames";
const gaz = (what: string) => `${CENSUS}/geo/docs/maps-data/data/gazetteer/${GAZETTEER}_Gazetteer/${GAZETTEER}_Gaz_${what}_national.zip`;
const bounds = (what: string) => `${CENSUS}/geo/tiger/GENZ${BOUNDARIES}/shp/cb_${BOUNDARIES}_us_${what}_500k.zip`;

export const SOURCES = {
  places: gaz("place"),
  counties: gaz("counties"),
  towns: gaz("cousubs"),
  zips: gaz("zcta"),
  population: `${CENSUS}/programs-surveys/popest/datasets/2020-${POPULATION}/cities/totals/sub-est${POPULATION}.csv`,
  placeBounds: bounds("place"),
  townBounds: bounds("cousub"),
  countyBounds: bounds("county"),
  zones: `https://www.weather.gov/source/gis/Shapefiles/WSOM/${ZONES.land}.zip`,
  marine: `https://www.weather.gov/source/gis/Shapefiles/WSOM/${ZONES.marine}.zip`,
  gnis: `${USGS}/DomesticNames/DomesticNames_National_Text.zip`,
  geonames: `${GEONAMES}/dump/allCountries.zip`,
  otherNames: `${GEONAMES}/dump/alternateNamesV2.zip`,
  admin1: `${GEONAMES}/dump/admin1CodesASCII.txt`,
  countries: `${GEONAMES}/dump/countryInfo.txt`,
  postal: `${GEONAMES}/zip/US.zip`,
  postalPR: `${GEONAMES}/zip/PR.zip`,
  postalGU: `${GEONAMES}/zip/GU.zip`,
  postalVI: `${GEONAMES}/zip/VI.zip`,
  postalMP: `${GEONAMES}/zip/MP.zip`,
  postalAS: `${GEONAMES}/zip/AS.zip`,
} as const;
export const WATER = `${CENSUS}/geo/tiger/TIGER${BOUNDARIES}/AREAWATER/`;

/** Whether a download is whole: an archive's list of files is at its end. */
function whole(file: string): boolean {
  if (!existsSync(file)) return false;
  if (!file.endsWith(".zip")) return true;
  try {
    return zipEntries(file).length > 0;
  } catch {
    return false;
  }
}

/** curl, because it follows the machine's proxy settings; a file already here isn't asked for again, one that broke off is. */
function download(urls: string[], dir: string): string[] {
  mkdirSync(dir, { recursive: true });
  for (let again = 0; ; again++) {
    const missing = urls.filter((u) => !whole(path.join(dir, path.basename(u))));
    if (!missing.length || again === 3) return missing;
    for (let i = 0; i < missing.length; i += 40)
      execFileSync("curl", ["-sSf", "--retry", "3", "--parallel", "--parallel-max", "6", "--remote-name-all", ...missing.slice(i, i + 40)], { cwd: dir, stdio: ["ignore", "ignore", "inherit"] });
  }
}

export function getSources(dir: string): Record<keyof typeof SOURCES, string> {
  const missing = download(Object.values(SOURCES), dir);
  if (missing.length) throw new Error(`Couldn't get ${missing.join(", ")}`);
  return Object.fromEntries(Object.entries(SOURCES).map(([k, u]) => [k, path.join(dir, path.basename(u))])) as Record<keyof typeof SOURCES, string>;
}

/** The water areas of every county, a file each. */
export function getWater(dir: string): string[] {
  const at = path.join(dir, "water");
  mkdirSync(at, { recursive: true });
  const page = execFileSync("curl", ["-sSf", "--retry", "3", WATER], { encoding: "utf8", maxBuffer: 1 << 26 });
  const files = [...new Set([...page.matchAll(/"(tl_\d+_\d+_areawater\.zip)"/g)].map((m) => m[1]!))].sort();
  if (files.length < 3000) throw new Error(`Only ${files.length} counties' water listed`);
  // The Census Bureau's server turns down a file or two of a year ("Request Rejected"): then the year before's.
  const refused = download(files.map((f) => WATER + f), at);
  const before = refused.map((u) => u.replaceAll(String(BOUNDARIES), String(BOUNDARIES - 1)));
  const missing = download(before, at);
  if (missing.length) throw new Error(`Couldn't get ${missing.join(", ")}`);
  const have = files.filter((f) => !refused.includes(WATER + f));
  return [...have, ...before.map((u) => path.basename(u))].map((f) => path.join(at, f));
}

/** The files in a zip archive: name, method, where its data begins, sizes and date. */
export function zipEntries(file: string) {
  const fd = openSync(file, "r");
  const size = statSync(file).size;
  const read = (at: number, n: number) => {
    const b = Buffer.alloc(n);
    readSync(fd, b, 0, n, at);
    return b;
  };
  try {
    const tail = read(Math.max(0, size - 66_000), Math.min(size, 66_000));
    const end = tail.lastIndexOf("PK\x05\x06", undefined, "latin1");
    if (end < 0) throw new Error(`${file} isn't a zip archive`);
    const count = tail.readUInt16LE(end + 10);
    const dir = read(tail.readUInt32LE(end + 16), tail.readUInt32LE(end + 12));
    const out = [];
    for (let i = 0, at = 0; i < count; i++) {
      const nameLen = dir.readUInt16LE(at + 28);
      const local = read(dir.readUInt32LE(at + 42), 30);
      const day = dir.readUInt16LE(at + 14);
      out.push({
        name: dir.toString("utf8", at + 46, at + 46 + nameLen),
        method: dir.readUInt16LE(at + 10),
        packed: dir.readUInt32LE(at + 20),
        start: dir.readUInt32LE(at + 42) + 30 + local.readUInt16LE(26) + local.readUInt16LE(28),
        date: `${1980 + (day >> 9)}-${String((day >> 5) & 15).padStart(2, "0")}-${String(day & 31).padStart(2, "0")}`,
      });
      at += 46 + nameLen + dir.readUInt16LE(at + 30) + dir.readUInt16LE(at + 32);
    }
    return out;
  } finally {
    closeSync(fd);
  }
}

function entry(file: string, ending: string) {
  const e = zipEntries(file).find((x) => x.name.toLowerCase().endsWith(ending));
  if (!e) throw new Error(`No ${ending} in ${file}`);
  return e;
}

/** One small file out of an archive. */
export function unzip(file: string, ending: string): Buffer {
  const e = entry(file, ending);
  const packed = readFileSync(file).subarray(e.start, e.start + e.packed);
  return e.method === 0 ? packed : inflateRawSync(packed);
}

/** A big text file out of an archive, some lines at a time (one by one, waiting for each takes longer than the work). */
export async function* zipLines(file: string, ending: string): AsyncGenerator<string[]> {
  const e = entry(file, ending);
  const text = new StringDecoder("utf8");
  let rest = "";
  for await (const chunk of createReadStream(file, { start: e.start, end: e.start + e.packed - 1 }).pipe(createInflateRaw({ chunkSize: 1 << 20 }))) {
    const lines = (rest + text.write(chunk as Buffer)).split("\n");
    rest = lines.pop()!;
    yield lines;
  }
  if (rest) yield [rest];
}

/** The day a list was made: of the file in its archive, or a file's own first of the month. */
export const madeOn = (file: string, ending: string) => entry(file, ending).date;

/** A table's rows as objects, by the names in its first line. */
export function table(text: string, by: string): Record<string, string>[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
  const head = lines[0]!.split(by).map((h) => h.trim());
  return lines.slice(1).map((l) => {
    const cells = l.split(by);
    return Object.fromEntries(head.map((h, i) => [h, (cells[i] ?? "").trim()]));
  });
}

/** The shapes of a zipped shapefile: each with its attributes and its rings of [lon, lat, lon, lat, …]. */
export function* shapes(file: string): Generator<{ is: Record<string, string>; rings: Float64Array[] }> {
  const dbf = unzip(file, ".dbf");
  const shp = unzip(file, ".shp");
  const fields: { name: string; at: number; length: number }[] = [];
  for (let o = 32, at = 1; dbf[o] !== 13; o += 32) {
    const length = dbf[o + 16]!;
    fields.push({ name: dbf.toString("latin1", o, o + 11).replace(/\0.*$/s, ""), at, length });
    at += length;
  }
  const headLen = dbf.readUInt16LE(8);
  const rowLen = dbf.readUInt16LE(10);
  for (let at = 100, row = 0; at < shp.length; row++) {
    const length = shp.readInt32BE(at + 4) * 2;
    const r = headLen + row * rowLen;
    const is = Object.fromEntries(fields.map((f) => [f.name, dbf.toString("utf8", r + f.at, r + f.at + f.length).trim()]));
    const b = at + 8;
    const rings: Float64Array[] = [];
    if (shp.readInt32LE(b) === 5) {
      const parts = shp.readInt32LE(b + 36);
      const points = shp.readInt32LE(b + 40);
      const first = b + 44 + 4 * parts;
      for (let p = 0; p < parts; p++) {
        const from = shp.readInt32LE(b + 44 + 4 * p);
        const to = p + 1 < parts ? shp.readInt32LE(b + 48 + 4 * p) : points;
        const ring = new Float64Array((to - from) * 2);
        for (let i = 0; i < ring.length; i++) ring[i] = shp.readDoubleLE(first + from * 16 + i * 8);
        rings.push(ring);
      }
    }
    yield { is, rings };
    at += 8 + length;
  }
}
