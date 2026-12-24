/** Loads what the outlook is made from: single HRRR fields by byte range, the newest radar mosaic, balloons and stations. */
import { gunzipSync, inflateSync } from "node:zlib";
<<<<<<< HEAD
import { analyze, windComponents, type Level } from "../src/lib/pro/thermo";
=======
import { bulkShear, liftParcel, mixedLayerParcel, windComponents, type Level } from "../src/lib/pro/thermo";
>>>>>>> origin/main
import { readGrib2 } from "../src/lib/auto-outlook/grib2";
import { COLS, ROWS, squareOf, toSquares } from "../src/lib/auto-outlook/grid";
import { AIR_HOURS, STORM_HOURS, type Layer } from "../src/lib/auto-outlook/fields";

const HRRR = "https://noaa-hrrr-bdp-pds.s3.amazonaws.com";
const RADAR = "https://noaa-mrms-pds.s3.amazonaws.com";
const IEM = "https://mesonet.agron.iastate.edu";
const AGENT = "StormCentral/outlook (github.com/KingCreeper531/StormCentral)";
const MIN = 60_000;

<<<<<<< HEAD
export const loaded = { bytes: 0, requests: 0 };

/** Null when it isn't there (yet). Tries three times. */
async function get(url: string, range?: string): Promise<Uint8Array | null> {
=======
/** Data that isn't there (yet), or a host that doesn't answer: nothing a person has to fix, the next hour tries again. */
export class Unavailable extends Error {}

export const loaded = { bytes: 0, requests: 0 };

/** Null when it isn't there (yet). Tries three times. */
export async function get(url: string, range?: string): Promise<Uint8Array | null> {
>>>>>>> origin/main
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": AGENT, ...(range ? { Range: `bytes=${range}` } : {}) }, signal: AbortSignal.timeout(45_000) });
      if (res.status === 404 || res.status === 416) return null;
      if (!res.ok || (range && res.status !== 206)) throw new Error(`${new URL(url).host} answered ${res.status}`);
      const b = new Uint8Array(await res.arrayBuffer());
<<<<<<< HEAD
=======
      const [from, to] = range?.split("-") ?? [];
      if (to && b.length !== Number(to) - Number(from) + 1) throw new Error(`${new URL(url).host} sent only a part`);
>>>>>>> origin/main
      loaded.bytes += b.length;
      loaded.requests++;
      return b;
    } catch (err) {
<<<<<<< HEAD
      if (i === 2) throw err;
=======
      if (i === 2) throw new Unavailable(`${url}: ${err instanceof Error ? err.message : err}`);
>>>>>>> origin/main
      await new Promise((r) => setTimeout(r, 1500 * 2 ** i));
    }
  }
}
const json = async (url: string): Promise<unknown> => {
  const b = await get(url);
  return b && JSON.parse(new TextDecoder().decode(b));
};

interface Field {
  /** How its line in the .idx starts. */
  idx: string;
  name: string;
  how: "mean" | "max";
  times?: number;
}
const max = (idx: string, name: string, times?: number): Field => ({ idx, name, how: "max", times });
const mean = (idx: string, name: string): Field => ({ idx, name, how: "mean" });

const STORM: Field[] = [
  max("MXUPHL:5000-2000", "uh25"),
  max("MXUPHL:2000-0 m", "uh02"),
  max("MAXREF:1000 m", "ref"),
  max("MAXUVV:", "up"),
  max("WIND:10 m", "wind"),
  max("HAIL:surface", "hail", 1000),
  max("HAIL:0.1 sigma", "hailLow", 1000),
  max("LTNG:entire", "ltng"),
];
const AIR: Field[] = [
  mean("CAPE:surface", "sbcape"),
  mean("CIN:surface", "sbcin"),
  mean("CAPE:90-0", "mlcape"),
  mean("CIN:90-0", "mlcin"),
  mean("CAPE:255-0", "mucape"),
  mean("CAPE:0-3000", "cape3"),
  mean("HLCY:3000-0", "srh3"),
  mean("HLCY:1000-0", "srh1"),
  mean("VUCSH:0-6000", "su"),
  mean("VVCSH:0-6000", "sv"),
  mean("TMP:2 m", "t2"),
  mean("DPT:2 m", "td2"),
  mean("TMP:500 mb", "t500"),
  mean("TMP:700 mb", "t700"),
  mean("PWAT:", "pwat"),
  mean("EFHL:", "esrh"),
  mean("USTM:", "mu"),
  mean("VSTM:", "mv"),
];
/** What a balloon and the stations are compared with. */
export const CHECKED = AIR.filter((f) => ["mlcape", "su", "sv", "t2", "td2"].includes(f.name));

const pad = (n: number) => String(n).padStart(2, "0");
const dayOf = (t: Date) => `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}`;
const fileOf = (run: Date, hour: number) => `${HRRR}/hrrr.${dayOf(run)}/conus/hrrr.t${pad(run.getUTCHours())}z.wrfsfcf${pad(hour)}.grib2`;

/** Some fields of one forecast hour in squares, neighbours in the file in one request. Null when the file isn't there. */
export async function hrrr(run: Date, hour: number, wanted: readonly Field[]): Promise<Map<string, Layer> | null> {
  const url = fileOf(run, hour);
  const idx = await get(`${url}.idx`);
  if (!idx) return null;
  const lines = new TextDecoder()
    .decode(idx)
    .trim()
    .split("\n")
    .map((l) => l.split(":"));
  const found = wanted
    .map((field) => {
      const i = lines.findIndex((l) => `${l[3]}:${l[4]}`.startsWith(field.idx));
<<<<<<< HEAD
      if (i < 0) throw new Error(`${field.idx} isn't in ${url}`);
=======
      if (i < 0) throw new Unavailable(`${field.idx} isn't in ${url}`);
>>>>>>> origin/main
      return { field, start: Number(lines[i]![1]), end: lines[i + 1] ? Number(lines[i + 1]![1]) - 1 : null };
    })
    .sort((a, b) => a.start - b.start);
  const pieces: (typeof found)[] = [];
  for (const f of found) {
    const last = pieces.at(-1);
    if (last && last.at(-1)!.end === f.start - 1) last.push(f);
    else pieces.push([f]);
  }
  const out = new Map<string, Layer>();
  // One after the other: the numbers of one field unpacked take 15 MB.
  for (const piece of pieces) {
    const from = piece[0]!.start;
    const b = await get(url, `${from}-${piece.at(-1)!.end ?? ""}`);
<<<<<<< HEAD
    if (!b) throw new Error(`${url} went away`);
=======
    if (!b) throw new Unavailable(`${url} went away`);
>>>>>>> origin/main
    for (const { field, start } of piece) {
      const v = toSquares(readGrib2(b.subarray(start - from)).values, field.how);
      if (field.times) for (let i = 0; i < v.length; i++) v[i]! *= field.times;
      out.set(field.name, v);
    }
  }
  return out;
}

<<<<<<< HEAD
/** Whether a run has all the hours the outlook needs. */
export const runIsIn = async (run: Date) => (await get(`${fileOf(run, STORM_HOURS.at(-1)!)}.idx`)) !== null;
=======
/** Whether a file is there, without loading it. */
async function isThere(url: string): Promise<boolean> {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url, { method: "HEAD", headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(20_000) });
      if (res.ok) return true;
      if (res.status === 404) return false;
      throw new Error(`${new URL(url).host} answered ${res.status}`);
    } catch (err) {
      if (i === 2) throw new Unavailable(`${url}: ${err instanceof Error ? err.message : err}`);
      await new Promise((r) => setTimeout(r, 1500 * 2 ** i));
    }
  }
}

/** Whether a run has every hour the outlook needs, data and index. A later hour can be there before an earlier one. */
export async function runIsIn(run: Date): Promise<boolean> {
  const hours = [...new Set([...AIR_HOURS, ...STORM_HOURS])];
  const files = hours.map((h) => fileOf(run, h)).flatMap((url) => [url, `${url}.idx`]);
  return (await Promise.all(files.map(isThere))).every(Boolean);
}
>>>>>>> origin/main

/** All of a run's fields, by name and hour. */
export async function modelLayers(run: Date): Promise<Map<string, Layer>> {
  const out = new Map<string, Layer>();
  const add = async (hour: number, fields: Field[]) => {
    const got = await hrrr(run, hour, fields);
<<<<<<< HEAD
    if (!got) throw new Error(`The run of ${run.toISOString()} lacks hour ${hour}`);
=======
    if (!got) throw new Unavailable(`The run of ${run.toISOString()} lacks hour ${hour}`);
>>>>>>> origin/main
    for (const [name, v] of got) out.set(`${name}_${hour}`, v);
  };
  await Promise.all([...STORM_HOURS.map((h) => add(h, STORM)), ...AIR_HOURS.map((h) => add(h, AIR))]);
  return out;
}

/** The newest radar mosaic of a kind before `time`, at most 11 minutes older: each square's highest value. */
export async function radarLayer(product: string, time: Date): Promise<{ values: Layer; time: Date }> {
  const early = new Date(time.getTime() - 11 * MIN);
  const keys: string[] = [];
  for (const day of new Set([dayOf(early), dayOf(time)])) {
    const prefix = `CONUS/${product}/${day}/MRMS_${product}_${day}-`;
    const after = day === dayOf(early) ? `${prefix}${pad(early.getUTCHours())}${pad(early.getUTCMinutes())}` : prefix;
    const list = await get(`${RADAR}/?list-type=2&max-keys=12&prefix=${prefix}&start-after=${after}`);
<<<<<<< HEAD
    keys.push(...[...new TextDecoder().decode(list!).matchAll(/<Key>([^<]*)/g)].map((m) => m[1]!));
=======
    if (!list) throw new Unavailable(`No list of radar mosaics (${product})`);
    keys.push(...[...new TextDecoder().decode(list).matchAll(/<Key>([^<]*)/g)].map((m) => m[1]!));
>>>>>>> origin/main
  }
  const stamp = (key: string) => {
    const m = /_(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)\.grib2\.gz$/.exec(key);
    return m ? Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!) : Number.POSITIVE_INFINITY;
  };
  const key = keys.filter((k) => stamp(k) < time.getTime() + MIN).at(-1);
<<<<<<< HEAD
  if (!key) throw new Error(`No radar mosaic (${product}) before ${time.toISOString()}`);
  const { nx, ny, values } = readGrib2(gunzipSync((await get(`${RADAR}/${key}`))!), inflateSync);
=======
  if (!key) throw new Unavailable(`No radar mosaic (${product}) before ${time.toISOString()}`);
  const packed = await get(`${RADAR}/${key}`);
  if (!packed) throw new Unavailable(`${key} went away`);
  let plain: Uint8Array;
  try {
    plain = gunzipSync(packed);
  } catch {
    throw new Unavailable(`${key} is damaged`);
  }
  const { nx, ny, values } = readGrib2(plain, inflateSync);
>>>>>>> origin/main
  if (nx !== 7000 || ny !== 3500) throw new Error("The radar mosaic's grid has changed");
  const out = new Float32Array(COLS * ROWS);
  // Two by two points, 2 km, as in the test.
  for (let y = 0; y < ny; y += 2) {
    for (let x = 0; x < nx; x += 2) {
      const at = y * nx + x;
      const top = Math.max(values[at]!, values[at + 1]!, values[at + nx]!, values[at + nx + 1]!);
      if (top <= 0) continue;
      const s = squareOf(54.995 - y * 0.01, -129.995 + x * 0.01);
      if (s >= 0 && top > out[s]!) out[s] = top;
    }
  }
  return { values: out, time: new Date(stamp(key)) };
}

interface RawProfile {
  station: string;
  valid: string;
  profile: { pres: number | null; hght: number | null; tmpc: number | null; dwpc: number | null; drct: number | null; sknt: number | null }[];
}

export interface Balloon {
  station: string;
  time: Date;
  cape: number;
  dew: number;
  shear: number;
}

/** A balloon's levels from the ground up, with the wind between its own levels filled in. Null when too little of it is there. */
export function levelsOf(raw: RawProfile["profile"]): Level[] | null {
  const by = (a: { hght: number | null }, b: { hght: number | null }) => a.hght! - b.hght!;
  const winds = raw.filter((l) => l.hght != null && l.drct != null && l.sknt != null).sort(by).map((l) => ({ z: l.hght!, ...windComponents(l.sknt! * 0.514444, l.drct!) }));
  const warm = raw.filter((l) => l.hght != null && l.pres != null && l.tmpc != null && l.dwpc != null).sort(by);
  if (warm.length < 15 || winds.length < 8 || warm.at(-1)!.pres! > 250) return null;
  const windAt = (z: number) => {
    const i = winds.findIndex((w) => w.z >= z);
    if (i <= 0) return winds.at(i)!;
    const [a, b] = [winds[i - 1]!, winds[i]!];
    const k = (z - a.z) / (b.z - a.z || 1);
    return { u: a.u + k * (b.u - a.u), v: a.v + k * (b.v - a.v) };
  };
  const out: Level[] = [];
  for (const l of warm) {
    if (out.length && (l.pres! >= out.at(-1)!.p || l.hght! <= out.at(-1)!.z)) continue;
    const w = windAt(l.hght!);
    out.push({ p: l.pres!, z: l.hght!, t: l.tmpc!, td: Math.min(l.tmpc!, l.dwpc!), u: w.u, v: w.v });
  }
  return out;
}

/** The balloons of the last regular launch (0 and 12 UTC) that has come in by `now`, at most 8 hours old. */
export async function balloons(now: Date): Promise<Balloon[]> {
  const hour = 3_600_000;
  const time = new Date(Math.floor((now.getTime() - 1.25 * hour) / (12 * hour)) * 12 * hour);
  if (now.getTime() - time.getTime() > 8 * hour) return [];
  const raw = (await json(`${IEM}/json/raob.py?ts=${dayOf(time)}${pad(time.getUTCHours())}00`)) as { profiles?: RawProfile[] } | null;
  return (raw?.profiles ?? []).flatMap((p) => {
    const levels = levelsOf(p.profile);
    if (!levels) return [];
<<<<<<< HEAD
    const a = analyze({ levels, sfcZ: levels[0]!.z });
    return a.shear06 == null ? [] : [{ station: p.station, time, cape: a.ml.cape, dew: levels[0]!.td, shear: a.shear06 }];
=======
    const s = { levels, sfcZ: levels[0]!.z };
    const shear = bulkShear(s, 6000);
    // The lowest 90 hPa, which the model's own number is for.
    return shear == null ? [] : [{ station: p.station, time, cape: liftParcel(s, mixedLayerParcel(s, 90)).cape, dew: levels[0]!.td, shear }];
>>>>>>> origin/main
  });
}

export interface Station {
  lat: number;
  lon: number;
  time: number;
  temp: number;
  dew: number;
}

/** Airport weather stations' newest reports, at most 40 minutes old. */
export async function stations(now: Date): Promise<Station[]> {
  const raw = (await json(`${IEM}/api/1/currents.json?networkclass=ASOS&country=US&minutes=45`)) as { data?: { utc_valid: string; tmpf: number | null; dwpf: number | null; lat: number; lon: number }[] } | null;
  return (raw?.data ?? [])
    .filter((s) => s.tmpf != null && s.dwpf != null && now.getTime() - Date.parse(s.utc_valid) < 40 * MIN)
    .map((s) => ({ lat: s.lat, lon: s.lon, time: Date.parse(s.utc_valid), temp: ((s.tmpf! - 32) * 5) / 9, dew: ((s.dwpf! - 32) * 5) / 9 }));
}
