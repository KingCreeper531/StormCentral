/** Radar volumes of open days, from NOAA's free archive, as scans in the order they were made. */
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { L2_BUCKET, l2Time, parseFiles } from "../../../src/lib/pro/nexrad/aws";
import { unfoldSweep } from "../../../src/lib/pro/nexrad/dealias";
import { isPacked, parseLevel2Scans, recordSize, unpackRecord, VOLUME_HEADER } from "../../../src/lib/pro/nexrad/level2";
import { polarOf, type Sweep } from "../../../src/lib/pro/nexrad/sweep";
import { motionFromEcho } from "../../../src/lib/pro/wind/motion";
import { debrisArea } from "../../../src/lib/pro/rotation/debris";
import { findRotations, type Around, type Rotation } from "../../../src/lib/pro/rotation/find";
import type { Motion } from "../../../src/lib/pro/rotation/track";
import { placeFrom } from "./place";

const OPEN = new Set(readFileSync(process.env.OPEN_DAYS ?? "trial-3d/rotation/measure/open-days.txt", "utf8").split("\n").filter(Boolean));
/** Days run from 12 to 12 UTC and are named after the day they begin on. */
export const dayOf = (ms: number) => new Date(ms - 12 * 3_600_000).toISOString().slice(0, 10);

async function get(url: string): Promise<Uint8Array> {
  let last: unknown;
  for (let k = 0; k < 4; k++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(90_000) });
      if (r.ok) return new Uint8Array(await r.arrayBuffer());
      last = new Error(`${r.status} ${url}`);
    } catch (e) {
      last = e;
    }
    await new Promise((f) => setTimeout(f, 1000 * 2 ** k));
  }
  throw last;
}

export interface File {
  key: string;
  time: number;
}

/** The volumes that began from `a` to `b` (epoch ms). Closed days are refused. */
export async function volumes(radar: string, a: number, b: number): Promise<File[]> {
  if (!OPEN.has(dayOf(a)) || !OPEN.has(dayOf(b))) throw new Error(`not an open day: ${dayOf(a)} ${dayOf(b)}`);
  const days = [...new Set([a, b].map((t) => new Date(t).toISOString().slice(0, 10).replaceAll("-", "/")))];
  const all = [];
  for (const d of days) {
    // From just before, so no list of a whole day is read.
    const near = Math.max(a - 600_000, Date.parse(d.replaceAll("/", "-") + "T00:00Z"));
    const from = `${d}/${radar}/${radar}${d.replaceAll("/", "")}_${new Date(near).toISOString().slice(11, 19).replaceAll(":", "")}`;
    all.push(...parseFiles(new TextDecoder().decode(await get(`${L2_BUCKET}/?list-type=2&prefix=${d}/${radar}/&start-after=${from}&max-keys=60`))));
  }
  return all.map((f) => ({ key: f.key, time: l2Time(f.key) })).filter((f) => f.time >= a && f.time <= b).sort((p, q) => p.time - q.time);
}

/** A volume with its records unpacked once, so every moment can be read from it quickly. */
export async function open(f: File): Promise<Uint8Array> {
  if (!OPEN.has(dayOf(f.time))) throw new Error(`not an open day: ${f.key}`);
  const local = process.env.VOLUMES && `${process.env.VOLUMES}/${f.key.split("/").at(-1)}`;
  let raw: Uint8Array = local && existsSync(local) ? new Uint8Array(readFileSync(local)) : await get(`${L2_BUCKET}/${f.key}`);
  if (raw[0] === 0x1f && raw[1] === 0x8b) raw = new Uint8Array(gunzipSync(raw));
  if (!isPacked(raw)) return raw;
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), parts: Uint8Array[] = [raw.slice(0, VOLUME_HEADER)];
  for (let p = VOLUME_HEADER; p + 4 <= raw.length; ) {
    const n = recordSize(dv, p);
    p += 4;
    if (!n || p + n > raw.length) break;
    const rec = unpackRecord(raw.subarray(p, p + n));
    if (rec) parts.push(rec);
    p += n;
  }
  const out = new Uint8Array(parts.reduce((s, x) => s + x.length, 0));
  let at = 0;
  for (const x of parts) out.set(x, at), (at += x.length);
  return out;
}

/** The scan with a time of its own: its first ray's, not the volume's. */
const own = (s: Sweep): Sweep => {
  const first = Math.min(...s.seconds!);
  return { ...s, time: s.time + first * 1000, seconds: s.seconds!.map((x) => x - first) };
};
const scans = (file: Uint8Array, moment: "REF" | "VEL" | "RHO") => parseLevel2Scans(file, moment).map(own);
export const endOf = (s: Sweep) => s.time + Math.max(...s.seconds!) * 1000;

export const CORRELATIONS = [0.8, 0.85], ECHOES = [30, 35, 40];

export interface Low extends Rotation {
  motion: Motion | null;
  /** Debris-like area by correlation limit and reflectivity limit, square km. */
  debris: number[][];
}

export interface Scan {
  /** First and last ray, epoch ms. */
  time: number;
  end: number;
  elevation: number;
  low: boolean;
  rotations: (Rotation | Low)[];
}

/** Everything the tracker needs from one volume. `echoes`: earlier lowest scans, kept by the caller for the storm's motion. */
export function readVolume(file: Uint8Array, around: (radar: Sweep) => Around, echoes: Sweep[], least = 7.5): { scans: Scan[]; radar: { lat: number; lon: number; heightM: number } | null } {
  const ref = scans(file, "REF"), vel = scans(file, "VEL"), rho = scans(file, "RHO");
  if (!vel.length) return { scans: [], radar: null };
  const lowest = Math.min(...vel.map((s) => s.elevation));
  const box = around(vel[0]!);
  const nearest = (list: Sweep[], s: Sweep, back = 100_000) => list.filter((q) => Math.abs(q.elevation - s.elevation) <= 0.2 && Math.abs(q.time - s.time) <= back).sort((a, b) => Math.abs(a.time - s.time) - Math.abs(b.time - s.time))[0] ?? null;
  const out: Scan[] = [];
  for (const s of vel) {
    const low = s.elevation <= lowest + 0.2;
    // The scan made for echo reaches further and is cleaner than the one made for wind.
    const echo = nearest(ref.filter((q) => q !== s && q.nRadials > 300), s);
    const found = findRotations(unfoldSweep(s), echo, least, box);
    if (!low) {
      out.push({ time: s.time, end: endOf(s), elevation: s.elevation, low, rotations: found });
      continue;
    }
    const corr = nearest(rho, s);
    const before = echo && echoes.filter((q) => echo.time - q.time >= 270_000 && echo.time - q.time <= 690_000).sort((a, b) => Math.abs(echo.time - a.time - 480_000) - Math.abs(echo.time - b.time - 480_000))[0];
    out.push({
      time: s.time, end: endOf(s), elevation: s.elevation, low,
      rotations: found.map((r): Low => {
        const m = before ? motionFromEcho(echo!, before, placeFrom(s, r.x, r.y)) : null;
        return { ...r, motion: m && { east: m.east * 0.06, north: m.north * 0.06 }, debris: CORRELATIONS.map((correlation) => ECHOES.map((e) => (corr && echo ? debrisArea(corr, echo, r, { correlation, echo: e }) : 0))) };
      }),
    });
    if (echo && !echoes.includes(echo)) echoes.push(echo);
    while (echoes.length > 12) echoes.shift();
  }
  return { scans: out, radar: { lat: vel[0]!.lat, lon: vel[0]!.lon, heightM: vel[0]!.heightM } };
}

/** Km east and north of the radar. */
export function fromRadar(radar: { lat: number; lon: number }, lat: number, lon: number) {
  const { km, az } = polarOf(radar, lat, lon), a = (az * Math.PI) / 180;
  return { x: km * Math.sin(a), y: km * Math.cos(a) };
}
