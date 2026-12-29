import "server-only";
import { retryOnce } from "@/lib/api/retry-once";
import { BR_HEIGHT, BR_NORTH, BR_PER_DEGREE, BR_WEST, BR_WIDTH, BRAZIL_RADARS, toBrazil } from "@/lib/radar/own/brazil";
import { CLEAR, levelOf, UNSEEN } from "@/lib/radar/own/levels";
import { OWN_BOXES } from "@/lib/radar/own/tiles";
import { openHdf5 } from "./hdf5";
import type { Get, OwnSource } from "./source";

/** Brazil's radars from INPE's open catalogue (radar/own/brazil.ts has whose they are and the terms). */

const ITEMS = "https://data.inpe.br/bdc/stac/v1/collections/br-weather-radar-cappi-1/items";
/** The radars by the names the catalogue has for them, in the order of BRAZIL_RADARS. */
const NAMES = ["cemaden/maceio", "cemaden/petrolina", "cemaden/salvador", "cemaden/saofrancisco", "decea/cangucu", "decea/gama", "decea/morroigreja", "decea/picocouto", "decea/saoroque", "inea/macae", "sdcsc/chapeco", "cemaden/santatereza"] as const;
export const BRAZIL_SITES = Object.fromEntries(NAMES.map((name, i) => [name, BRAZIL_RADARS[i]!])) as Record<(typeof NAMES)[number], (typeof BRAZIL_RADARS)[number]>;
const HOST = "https://data.inpe.br/";
const STEP_MS = 10 * 60_000;
/** By then all but Maceió's newest scans are mostly there. */
const READY_MS = 22 * 60_000;
/** The oldest scan that still goes into a picture: some come later than others, and a few not at all. */
const SCAN_AGE_MS = 15 * 60_000;
/** The radars that sent anything for so long before count as working. */
const WORKING_MS = 100 * 60_000;
/** When the catalogue has stood still for longer, there's nothing to show, only to say. */
const STILL_MS = 60 * 60_000;
/** So many of those have to be in a picture before there is one: it's made once, and what comes later is missing from it for good. */
const ENOUGH = 0.7;
/** Five blocks of many heights can be larger than the one height we want. */
const PACKED_MAX = 900_000;
const AT_ONCE = 4;
/** So long a file has. */
const FILE_MS = 8_000;
const SIDE = 500;
/** The second of the heights: 3 km. */
const HEIGHT = 1;

interface Item {
  properties: { datetime: string; owner: string; radar: string };
  assets: Partial<Record<"cappi15l" | "cappi3km", { href: string; "bdc:size"?: number }>>;
}

/** Of each radar the newest scan that is in numbers. */
export function newestScans(items: readonly Item[]): { site: keyof typeof BRAZIL_SITES; url: string; packed: boolean }[] {
  const newest = new Map<string, Item>();
  for (const it of items) {
    const name = `${it.properties.owner}/${it.properties.radar}`;
    if (!(name in BRAZIL_SITES) || !(it.assets.cappi3km ?? it.assets.cappi15l)) continue;
    const had = newest.get(name);
    if (!had || Date.parse(it.properties.datetime) > Date.parse(had.properties.datetime)) newest.set(name, it);
  }
  return [...newest].flatMap(([site, { assets }]) => {
    const many = assets.cappi15l;
    const packed = !!many && ((many["bdc:size"] ?? Infinity) <= PACKED_MAX || !assets.cappi3km);
    const url = packed ? many.href : assets.cappi3km!.href;
    return url.startsWith(HOST) ? [{ site: site as keyof typeof BRAZIL_SITES, url, packed }] : [];
  });
}

/** A radar's echoes 3 km up: 500 by 500 numbers in dBZ, from the north and the west, and where the first of them is and how far on the next, in degrees. */
export interface Scan {
  dbz: Float32Array;
  north: number;
  west: number;
  down: number;
  right: number;
}

export async function readScan(bytes: Uint8Array<ArrayBuffer>, packed: boolean): Promise<Scan> {
  const out = new Float32Array(SIDE * SIDE).fill(-99);
  /** The latitudes and longitudes are in the file, evenly apart, in either direction. */
  const placed = (lat: ArrayLike<number>, lon: ArrayLike<number>): Scan => {
    const scan = { dbz: out, north: Math.max(lat[0]!, lat[SIDE - 1]!), west: lon[0]!, down: Math.abs(lat[SIDE - 1]! - lat[0]!) / (SIDE - 1), right: (lon[SIDE - 1]! - lon[0]!) / (SIDE - 1) };
    // Some 500 km to each side.
    if (!(lat.length === SIDE && lon.length === SIDE && scan.down > 0.008 && scan.down < 0.01 && scan.right > 0.008 && scan.right < 0.013)) throw new Error("another map than we know");
    return scan;
  };
  if (!packed) {
    // The other files are netCDF of the old kind, always laid out alike: longitudes, latitudes, the time and the numbers are the last things in them, from the south, highest byte first.
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const from = bytes.length - SIDE * SIDE * 4;
    if (from < 8000 || from > 10_000 || view.getUint32(0) !== 0x43444602) throw new Error("not a radar's picture");
    for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) out[(SIDE - 1 - y) * SIDE + x] = view.getFloat32(from + (y * SIDE + x) * 4);
    const row = (at: number) => Array.from({ length: SIDE }, (_, i) => view.getFloat64(at + i * 8));
    return placed(row(from - 8 - SIDE * 8), row(from - 8 - SIDE * 16));
  }
  const file = openHdf5(bytes);
  const data = file.dataset("dbz");
  const [, , rows, cols] = data.block as [number, number, number, number];
  if (data.shape.join() !== `1,15,${SIDE},${SIDE}`) throw new Error("another picture than we know");
  for await (const { at, values } of data.blocks((b) => b[1] === 0, { from: HEIGHT * rows * cols, count: rows * cols })) {
    const [, , row, col] = at as [number, number, number, number];
    for (let y = 0; y < Math.min(rows, SIDE - row); y++) for (let x = 0; x < Math.min(cols, SIDE - col); x++) out[(row + y) * SIDE + col + x] = values[y * cols + x]!;
  }
  const lat = file.numbers("lat");
  if (!(lat[0]! > lat[SIDE - 1]!)) throw new Error("another picture than we know");
  return placed(lat, file.numbers("lon"));
}

/** Puts a radar's scan on the picture, where its own numbers say it is: the stronger echo where two of them look. `km`: how far this radar sees. */
export function lay(scan: Scan, km: number, px: Uint8Array) {
  const [south, east] = [scan.north - scan.down * (SIDE - 1), scan.west + scan.right * (SIDE - 1)];
  // The radar stands in the middle.
  const [lat0, lon0] = [(scan.north + south) / 2, (scan.west + east) / 2];
  const kmLon = 111.32 * Math.cos((lat0 * Math.PI) / 180);
  const kmLat = 110.6;
  const [x0, y0] = toBrazil(scan.north, scan.west) as [number, number];
  const [x1, y1] = toBrazil(south, east) as [number, number];
  for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(BR_HEIGHT - 1, y1); y++) {
    const lat = BR_NORTH - (y + 0.5) / BR_PER_DEGREE;
    const row = Math.round((scan.north - lat) / scan.down);
    if (row < 0 || row >= SIDE) continue;
    for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(BR_WIDTH - 1, x1); x++) {
      const lon = BR_WEST + (x + 0.5) / BR_PER_DEGREE;
      const col = Math.round((lon - scan.west) / scan.right);
      if (col < 0 || col >= SIDE) continue;
      const d = scan.dbz[row * SIDE + col]!;
      const level = d > -90 && d < 200 ? levelOf(d) : Math.hypot((lat - lat0) * kmLat, (lon - lon0) * kmLon) <= km ? CLEAR : UNSEEN;
      const at = y * BR_WIDTH + x;
      if (level > px[at]!) px[at] = level;
    }
  }
}

const stamp = (time: number) => new Date(time).toISOString().replace(/\.\d+Z/, "Z");
const scanOf = (it: Item) => Date.parse(it.properties.datetime);
/** What the catalogue has of a stretch of time. (An hour is some 50 scans, the newest first.) */
async function itemsBetween(from: number, to: number, get: Get): Promise<Item[]> {
  const url = `${ITEMS}?limit=200&datetime=${encodeURIComponent(`${stamp(from)}/${stamp(to)}`)}`;
  return (JSON.parse(new TextDecoder().decode(await get(url))) as { features?: Item[] }).features ?? [];
}

export const BRAZIL: OwnSource = {
  id: "brazil",
  width: BR_WIDTH,
  height: BR_HEIGHT,
  toPicture: toBrazil,
  loopMs: STEP_MS,
  box: OWN_BOXES.brazil,
  listMs: 2 * 60_000,
  // Every ten minutes up to the newest that has most of the working radars in it: the catalogue stands still now and then.
  async list(now, from, get) {
    const items = await itemsBetween(now - WORKING_MS, now, get);
    const radars = new Set(newestScans(items).map((x) => x.site)).size;
    let newest = Math.floor((now - READY_MS) / STEP_MS) * STEP_MS;
    const inIt = (time: number) => newestScans(items.filter((it) => scanOf(it) > time - SCAN_AGE_MS && scanOf(it) <= time)).length;
    while (newest > now - STILL_MS && inIt(newest) < ENOUGH * radars) newest -= STEP_MS;
    if (!radars || newest <= now - STILL_MS) throw new Error("no radar of Brazil's has a new picture");
    return Array.from({ length: Math.max(0, Math.floor((newest - from) / STEP_MS) + 1) }, (_, i) => newest - i * STEP_MS);
  },
  async read(time, px, get: Get) {
    const scans = newestScans(await itemsBetween(time - SCAN_AGE_MS, time, get));
    const all = scans.length;
    const seen: (keyof typeof BRAZIL_SITES)[] = [];
    const next = async () => {
      for (let one = scans.shift(); one; one = scans.shift()) {
        // A radar whose file can't be had isn't seen, and its place is striped.
        // A dropped connection gets a second try: a picture is made once, and what's missing from it stays missing.
        const scan = await retryOnce(() => get(one.url, FILE_MS))
          .then((bytes) => readScan(bytes, one.packed))
          .catch(() => null);
        if (!scan) continue;
        lay(scan, BRAZIL_SITES[one.site].km, px);
        seen.push(one.site);
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, next));
    // A server in trouble: rather no picture for now than one that stays without most radars.
    if (!seen.length || seen.length < ENOUGH * all) throw new Error("most of Brazil's radars can't be had");
    return seen.map((s) => toBrazil(BRAZIL_SITES[s].lat, BRAZIL_SITES[s].lon) as [number, number]);
  },
};
