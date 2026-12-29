import "server-only";
import { HRRR_NX, HRRR_NY, toHrrr } from "../../../forecast-server/grid";
import { MISSING, readGrib2, type Packed } from "../../../forecast-server/grib2";
import { readIndex } from "../../../forecast-server/index-file";
import { trueNow } from "../feeds/true-time";

/**
 * How high above the ground it's freezing, and how warm it is near the ground, from NOAA's HRRR (lib/storm-word). Asked
 * for only where it decides something: then three fields of the newest run (some 4 MB) are read by byte range, once an
 * hour for everybody.
 */
const BUCKET = "https://noaa-hrrr-bdp-pds.s3.amazonaws.com";
const HOUR = 3_600_000;
/** A run is out about an hour after it began. */
const OUT_MS = 55 * 60_000;
/** An older one says too little of now: then nobody knows. A front changes the air near the ground sooner. */
const OLD_MS = { heights: 4 * HOUR, warm: 2.5 * HOUR };
/** After a failure nobody asks again for this long. */
const AGAIN_MS = 5 * 60_000;
/** An answer doesn't wait longer for it. The read goes on for the next one. */
const WAIT_MS = 2_500;

const two = (n: number) => String(n).padStart(2, "0");
const fileOf = (began: number) => {
  const d = new Date(began);
  return `${BUCKET}/hrrr.${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}/conus/hrrr.t${two(d.getUTCHours())}z.wrfsfcf01.grib2`;
};

/** Meters above the ground, NaN where the file has none: there it's warm to the top of what it knows, or not known. */
export function aboveGround(zero: Packed, ground: Packed): Float32Array {
  if (zero.nx !== HRRR_NX || zero.ny !== HRRR_NY || ground.nx !== HRRR_NX || ground.ny !== HRRR_NY) throw new Error("the HRRR on another grid");
  const of = (p: Packed, i: number) => (p.numbers[i] === MISSING ? NaN : (p.base + p.numbers[i]! * p.step) * p.scale);
  return Float32Array.from(zero.numbers, (_, i) => Math.max(0, of(zero, i) - of(ground, i)));
}

/** °F, NaN where the file has none. */
export function fahrenheit(k: Packed): Float32Array {
  if (k.nx !== HRRR_NX || k.ny !== HRRR_NY) throw new Error("the HRRR on another grid");
  return Float32Array.from(k.numbers, (n) => (n === MISSING ? NaN : ((k.base + n * k.step) * k.scale - 273.15) * 1.8 + 32));
}

async function part(url: string, range?: readonly [number, number]): Promise<Uint8Array> {
  const res = await fetch(url, { headers: range ? { Range: `bytes=${range[0]}-${range[1]}` } : {}, signal: AbortSignal.timeout(20_000), cache: "no-store" });
  if (res.status !== (range ? 206 : 200)) throw new Error(`${res.status} for ${url}`);
  return new Uint8Array(await res.arrayBuffer());
}

let have: { began: number; heights: Float32Array; warm: Float32Array } | null = null;
let reading: Promise<void> | null = null;
let failedAt = -Infinity;

async function read(now: number): Promise<void> {
  const newest = Math.floor((now - OUT_MS) / HOUR) * HOUR;
  for (const began of [newest, newest - HOUR]) {
    if (have && have.began >= began) return;
    try {
      const url = fileOf(began);
      const index = readIndex(new TextDecoder().decode(await part(`${url}.idx`)));
      const [zero, ground, air] = ["HGT:0C isotherm:1 hour fcst:", "HGT:surface:1 hour fcst:", "TMP:2 m above ground:1 hour fcst:"].map((line) => index.get(line));
      if (!zero || !ground || !air) throw new Error("no freezing level or temperature in the HRRR");
      const [a, b, c] = await Promise.all([part(url, zero), part(url, ground), part(url, air)]);
      have = { began, heights: aboveGround(readGrib2(a), readGrib2(b)), warm: fahrenheit(readGrib2(c)) };
      return;
    } catch (err) {
      // Also while there's an older one: or every answer would ask again.
      failedAt = now;
      if (began !== newest) console.warn(`[freezing level] ${err instanceof Error ? err.message : err}`);
    }
  }
}

async function valueAt(of: "heights" | "warm", lat: number, lon: number, now: number): Promise<number | null> {
  const [x, y] = toHrrr(lat, lon);
  const [i, j] = [Math.round(x), Math.round(y)];
  if (!(i >= 0 && j >= 0 && i < HRRR_NX && j < HRRR_NY)) return null;
  const usable = () => !!have && now - have.began <= OLD_MS[of];
  if ((!have || now - have.began > OUT_MS + HOUR) && now - failedAt >= AGAIN_MS) {
    reading ??= read(now).finally(() => (reading = null));
    // One that still counts is handed out at once.
    if (!usable()) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([reading, new Promise<void>((done) => (timer = setTimeout(done, WAIT_MS)))]);
      clearTimeout(timer);
    }
  }
  if (!have || !usable()) return null;
  const v = have[of][j * HRRR_NX + i]!;
  return Number.isFinite(v) ? v : null;
}

/** Meters above the ground at a place, or null when nobody knows: outside the 48 states, or the HRRR can't be had. */
export const freezingLevelM = (lat: number, lon: number, now = trueNow()) => valueAt("heights", lat, lon, now);
/** °F near the ground there, or null when nobody knows. */
export const airF = (lat: number, lon: number, now = trueNow()) => valueAt("warm", lat, lon, now);
