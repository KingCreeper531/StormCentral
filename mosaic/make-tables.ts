/**
 * Makes the tables of what's around every radar (tables.ts). Needed again when a radar is added or moves, and once or
 * twice a year for new wind farms. The ground's height is the app's own (AWS's open terrain tiles, about 100 MB), the
 * random scans come from the bucket (about 4 GB). It takes some minutes, and each radar can be made by itself.
 *
 *   npx esbuild mosaic/make-tables.ts --bundle --platform=node --format=esm --target=node22 --external:sharp --outfile=node_modules/.cache/make-tables.mjs
 *   node node_modules/.cache/make-tables.mjs <folder> <last day, 2026-12-15> [JKL,LVX,...]
 */
import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { L3_BUCKET } from "@/lib/pro/nexrad/aws";
import { parseLevel3 } from "@/lib/pro/nexrad/level3";
import { azimuthIndex, R_EARTH_KM } from "@/lib/pro/nexrad/sweep";
import { SITES_WITH_HEIGHT } from "@/lib/radar/site-heights";
import { DIRECTIONS } from "./area";
import { Bucket } from "./bucket";
import { hiddenShare } from "./hidden";
import { CELLS, DIRS, KMS } from "./likely";
import { ANGLES, packTables, writeTable } from "./tables";

const TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
/** About 240 m a pixel at 38° north. Further out the beam is wider than a mountain top, and half of that will do. */
const ZOOM = 9;
const FAR_KM = 100;
const STEP_KM = 0.25;
/** The dish stands on a tower. */
const TOWER_M = 22;
/** This many scans of each beam, spread over two years and all hours of the day. */
const SCANS = 48;
const DAY_MS = 86_400_000;
const GATES = KMS * 4;
/** 10 and 30 dBZ in the files' levels. */
const TEN = 86;
const THIRTY = 126;
const DEG = Math.PI / 180;

const [, , folder, last, only] = process.argv;
if (!folder || Number.isNaN(Date.parse(last ?? ""))) throw new Error("Which folder, and up to which day? node make-tables.mjs <folder> 2026-12-15");

async function tries<T>(what: () => Promise<T>): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await what();
    } catch (e) {
      if (i === 5) throw e;
      await new Promise((r) => setTimeout(r, 1000 * i));
    }
  }
}

const tiles = new Map<string, Promise<Buffer | null>>();
/** A tile's pixels, or null where there is none (the sea). */
function tile(key: string): Promise<Buffer | null> {
  let t = tiles.get(key);
  if (!t) {
    t = tries(async () => {
      const res = await fetch(`${TILES}/${key}.png`);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`${key} answered ${res.status}`);
      return sharp(Buffer.from(await res.arrayBuffer())).removeAlpha().raw().toBuffer();
    });
    tiles.set(key, t);
  }
  return t;
}

/** The ground's height (m) at places given in radians. */
async function heights(lat: Float64Array, lon: Float64Array, zoom: (i: number) => number): Promise<Float32Array> {
  const key: string[] = [];
  const at = new Int32Array(lat.length);
  for (let i = 0; i < lat.length; i++) {
    const z = zoom(i);
    const n = 256 * 2 ** z;
    const s = Math.sin(lat[i]!);
    const x = Math.floor((lon[i]! / (2 * Math.PI) + 0.5) * n);
    const y = Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n);
    key.push(`${z}/${x >> 8}/${y >> 8}`);
    at[i] = ((y & 255) * 256 + (x & 255)) * 3;
  }
  const got = new Map<string, Buffer | null>();
  const need = [...new Set(key)];
  for (let i = 0; i < need.length; i += 16) await Promise.all(need.slice(i, i + 16).map(async (k) => got.set(k, await tile(k))));
  return Float32Array.from(key, (k, i) => {
    const t = got.get(k);
    return t ? Math.max(0, t[at[i]!]! * 256 + t[at[i]! + 1]! + t[at[i]! + 2]! / 256 - 32768) : 0;
  });
}

/** Places on a grid of directions and steps around a radar, in radians. */
function places(lat0: number, lon0: number, directions: number, steps: number, km: (i: number) => number) {
  const lat = new Float64Array(directions * steps);
  const lon = new Float64Array(directions * steps);
  for (let d = 0; d < directions; d++) {
    const az = ((d + 0.5) * 360 * DEG) / directions;
    for (let i = 0; i < steps; i++) {
      const a = km(i) / R_EARTH_KM;
      const la = Math.asin(Math.sin(lat0) * Math.cos(a) + Math.cos(lat0) * Math.sin(a) * Math.cos(az));
      lat[d * steps + i] = la;
      lon[d * steps + i] = lon0 + Math.atan2(Math.sin(az) * Math.sin(a) * Math.cos(lat0), Math.cos(a) - Math.sin(lat0) * Math.sin(la));
    }
  }
  return { lat, lon };
}

/** How often a beam has echo at each place, and how strong it is then. */
async function habits(bucket: Bucket, id: string, product: string, end: number) {
  const n10 = new Uint8Array(DIRECTIONS * KMS);
  const n30 = new Uint8Array(DIRECTIONS * KMS);
  const sum = new Uint16Array(DIRECTIONS * KMS);
  let scans = 0;
  const one = async (i: number) => {
    // Every two weeks, each time at another hour.
    const at = end - ((i + 0.5) * 2 * 365 * DAY_MS) / SCANS - ((i * 0.618034) % 1) * DAY_MS;
    const bytes = await tries(async () => {
      const file = (await bucket.list(id, product, at)).find((f) => f.time < at + 2 * 3_600_000);
      return file ? ((await bucket.get(file.key))?.bytes ?? null) : null;
    });
    if (!bytes) return;
    try {
      const p = parseLevel3(bytes);
      const radial = azimuthIndex(p);
      const most = new Uint8Array(KMS);
      for (let d = 0; d < DIRECTIONS; d++) {
        const r = radial[d * 5 + 2]!;
        if (r < 0) continue;
        most.fill(0);
        for (let g = 0; g < Math.min(GATES, p.nGates); g++) most[g >> 2] = Math.max(most[g >> 2]!, p.data[r * p.nGates + g]!);
        for (let k = 0; k < KMS; k++) {
          if (most[k]! < TEN) continue;
          n10[d * KMS + k]!++;
          sum[d * KMS + k]! += most[k]!;
          if (most[k]! >= THIRTY) n30[d * KMS + k]!++;
        }
      }
      scans++;
    } catch (e) {
      console.log(`${id} ${product}: a file is broken (${String(e)})`);
    }
  };
  for (let i = 0; i < SCANS; i += 12) await Promise.all(Array.from({ length: 12 }, (_, j) => one(i + j)));
  const percent = (n: Uint8Array) => n.map((v) => Math.round((100 * v) / Math.max(1, scans)));
  return { scans, often: percent(n10), strong: percent(n30), usual: n10.map((n, i) => (n ? sum[i]! / n : 0)) };
}

await mkdir(folder, { recursive: true });
for (const [icao, , , lat0, lon0, heightM] of SITES_WITH_HEIGHT.filter(([id]) => id.startsWith("K"))) {
  const id = icao.slice(1);
  if (only && !only.split(",").includes(id)) continue;
  const file = path.join(folder, `${id}.bin`);
  if (await access(file).then(() => true, () => false)) continue;
  const bucket = new Bucket(L3_BUCKET);
  const steps = KMS / STEP_KM;
  // Two lines for each direction, a quarter of a degree apart.
  const lines = places(lat0 * DEG, lon0 * DEG, DIRECTIONS * 2, steps, (i) => (i + 1) * STEP_KM);
  const ground = await heights(lines.lat, lines.lon, (i) => (((i % steps) + 1) * STEP_KM > FAR_KM ? ZOOM - 1 : ZOOM));
  const hidden = new Uint8Array(DIRECTIONS * KMS);
  const cut = new Uint8Array(DIRECTIONS * KMS);
  ANGLES.forEach((angle, b) => {
    const share = new Float32Array(DIRECTIONS * KMS);
    for (let d = 0; d < DIRECTIONS * 2; d++) {
      const line = hiddenShare(ground.subarray(d * steps, (d + 1) * steps), STEP_KM, heightM + TOWER_M, angle);
      for (let k = 0; k < KMS; k++) share[(d >> 1) * KMS + k]! += line[(k + 1) / STEP_KM - 1]! / 2;
    }
    for (let d = 0; d < DIRECTIONS; d++) {
      for (let k = 0; k < KMS; k++) {
        const at = (e: number) => share[((e + DIRECTIONS) % DIRECTIONS) * KMS + k]!;
        // The beam is 1 degree wide: its neighbours count too.
        const s = Math.round((100 * (at(d - 1) + 2 * at(d) + at(d + 1))) / 4);
        if (s > 50) hidden[d * KMS + k]! |= 1 << b;
        if (!b) cut[d * KMS + k] = s;
      }
    }
  });
  const middles = places(lat0 * DEG, lon0 * DEG, DIRS, KMS, (k) => k + 0.5);
  const height = Int16Array.from(await heights(middles.lat, middles.lon, () => ZOOM - 1));
  if (height.length !== CELLS) throw new Error("The grid changed");
  const end = Date.parse(last!);
  const [lowest, above] = await Promise.all([habits(bucket, id, "N0B", end), habits(bucket, id, "N1B", end)]);
  // A radar that's gone has no scans, and no table.
  if (lowest.scans < SCANS / 2) {
    console.log(`${id}: only ${lowest.scans} scans, left out`);
    continue;
  }
  await writeFile(file, writeTable({ hidden, cut, often: lowest.often, strong: lowest.strong, usual: lowest.usual, oftenAbove: above.often, ground: height }));
  const km2 = lowest.often.reduce((s, v, i) => s + (v >= 50 ? (((i % KMS) + 0.5) * Math.PI) / DIRS : 0), 0);
  console.log(`${id}: ${lowest.scans} and ${above.scans} scans; ${Math.round(hidden.reduce((n, v) => n + (v & 1), 0) / hidden.length * 100)}% behind mountains, ${Math.round(km2)} km2 that always echo`);
  if (tiles.size > 500) for (const k of [...tiles.keys()].slice(0, tiles.size - 500)) tiles.delete(k);
}
if (!only) console.log("For tables.json:", await packTables(folder, path.join(folder, "radar-tables.bin.gz")));
