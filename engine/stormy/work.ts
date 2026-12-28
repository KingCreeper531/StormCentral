/**
 * What the app asks of each Stormy program for one real storm, as jobs that can be run on any engine and compared: the
 * whole of one volume, six volumes of a loop, a storm in 3D. Everything a kernel reads comes from the scans themselves.
 */
import { bunzip2 } from "@/lib/pro/nexrad/bzip2";
import { dealiasSweep, guidedSweep, isTorn, unfoldVolume } from "@/lib/pro/nexrad/dealias";
import { debris } from "@/lib/pro/nexrad/derive";
import { isPacked, parseLevel2, parseLevel2Volume, recordSize, VOLUME_HEADER } from "@/lib/pro/nexrad/level2";
import { nrotField, nrotSweep } from "@/lib/pro/nexrad/nrot";
import { azimuthIndex, type Sweep } from "@/lib/pro/nexrad/sweep";
import { levelAt } from "@/lib/pro/nexrad/sweep-read";
import { maxTrails } from "@/lib/pro/nexrad/trail";
import { buildSurfaces } from "@/lib/pro/isosurface";
import { DECODED_SCALES } from "@/lib/pro/scales";
import { volumePoints } from "@/lib/pro/volume-points";
import { echoAbove, measuredWinds, solveWind, together } from "@/lib/pro/wind/solve";
import { advectFrames, estimateMotion, globalMotion } from "@/lib/radar/nowcast";

export interface Job {
  /** The Stormy program that does it. */
  kernel: string;
  what: string;
  run(): unknown;
}

const W = 768;
const H = 538;

export function recordsOf(file: Uint8Array): Uint8Array[] {
  if (!isPacked(file)) return [];
  const dv = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const out: Uint8Array[] = [];
  for (let at = VOLUME_HEADER; at + 4 < file.length; ) {
    const size = recordSize(dv, at);
    if (!size || at + 4 + size > file.length) break;
    out.push(file.subarray(at + 4, at + 4 + size));
    at += 4 + size;
  }
  return out;
}

/** The scan as a picture of the map's size, `km` across a pixel: how strong the echo is, 0 to 1, and its color. */
function picture(s: Sweep, km: number) {
  const strength = new Float32Array(W * H);
  const rgba = new Uint8ClampedArray(W * H * 4);
  const px = new Uint32Array(rgba.buffer);
  const directions = azimuthIndex(s);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const lat = s.lat + ((H / 2 - y) * km) / 111.195;
      const lon = s.lon + ((x - W / 2) * km) / (111.195 * Math.cos((s.lat * Math.PI) / 180));
      const level = levelAt(s, lat, lon, directions);
      const dbz = level < 0 ? NaN : s.table[level]!;
      if (!(dbz >= 10)) continue;
      strength[y * W + x] = Math.min(1, dbz / 70);
      px[y * W + x] = 0xff000000 | (Math.round(dbz * 3) << 8) | Math.round(255 - dbz * 2);
    }
  return { strength, rgba };
}

/** The same file with its records unpacked, so that it's read again and again in no time. */
function unpacked(file: Uint8Array): Uint8Array {
  const records = recordsOf(file);
  if (!records.length) return file;
  const parts = [file.subarray(0, VOLUME_HEADER), ...records.map((r) => bunzip2(r))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Worked out when it's first asked for, and then kept: a job only waits for what it needs. */
function once<T>(make: () => T): () => T {
  let made: { value: T } | undefined;
  return () => (made ??= { value: make() }).value;
}

/** `packed`: volumes of one radar, oldest first. `focus`: the storm. */
export function jobs(packed: readonly Uint8Array[], focus: { lat: number; lon: number }, wanted: (kernel: string) => boolean = () => true): Job[] {
  const records = recordsOf(packed.at(-1)!);
  const files = packed.map((f) => once(() => unpacked(f)));
  const last = files.at(-1)!;
  const at = (moment: "REF" | "VEL" | "RHO" | "ZDR" | "SW", file = last) => once(() => parseLevel2(file(), moment, 0.5).sweep!);
  const [ref, vel, rho, zdr, sw] = [at("REF"), at("VEL"), at("RHO"), at("ZDR"), at("SW")];
  const refs = once(() => parseLevel2Volume(last(), "REF").sweeps);
  const vels = once(() => parseLevel2Volume(last(), "VEL").sweeps);
  const flat = once(() => dealiasSweep(vel()));
  const unfolded = once(() => unfoldVolume(vels()));
  const rotation = once(() => nrotField(flat()));
  const loop = once(() => files.map((f) => at("REF", f)()));
  const spins = once(() => files.map((f) => dealiasSweep(at("VEL", f)())).filter((s) => s.nRadials === flat().nRadials).map((s) => nrotSweep(s, nrotField(s))));
  const pictures = once(() => [picture(loop().at(-2)!, 0.8), picture(ref(), 0.8)] as const);
  const motion = once(() => estimateMotion(pictures()[0].strength, pictures()[1].strength, W, H));
  const frame = once(() => ({ center: focus, groundKm: 0.4, at: ref().time, motion: { east: 12, north: 8 } }));
  const winds = once(() => together(measuredWinds(unfolded(), refs(), frame()), measuredWinds(unfolded().slice(0, 6), refs(), frame())));
  /** `ready` is what has to be there before the clock starts. */
  const job = (kernel: string, what: string, ready: (() => unknown)[], run: () => unknown): Job[] => {
    if (!wanted(kernel)) return [];
    ready.forEach((r) => r());
    return [{ kernel, what, run }];
  };
  return [
    ...job("bzip2", `one volume, ${records.length} records`, [], () => records.map((r) => bunzip2(r))),
    ...job("dealias", "the lowest scan", [vel], () => dealiasSweep(vel())),
    ...job("dealias", "a whole volume", [vels], () => [unfoldVolume(vels()), vels().map(isTorn)]),
    ...job("dealias", "beside the weather service's winds", [vel, flat, unfolded], () => guidedSweep(vel(), flat(), unfolded()[0]!)),
    ...job("rotation", "the lowest scan", [flat], () => nrotField(flat())),
    ...job("debris", "the lowest scan", [ref, rho, zdr, sw, rotation], () => debris({ ref: ref(), rho: rho(), zdr: zdr(), sw: sw(), nrot: { grid: flat(), values: rotation() } })),
    ...job("levels", "the lowest scan", [rotation], () => nrotSweep(flat(), rotation())),
    ...job("trail", `the highest of ${files.length} scans`, [loop, spins], () => [maxTrails(loop(), false), maxTrails(spins(), true)]),
    ...job("points", "a storm in 3D, every gate", [refs], () => volumePoints(refs(), { focus, radiusKm: 60, threshold: 25, scale: DECODED_SCALES.ref, fill: true })),
    ...job("surfaces", "a storm in 3D, five shells", [refs, unfolded], () => ({ ...buildSurfaces(refs(), unfolded(), { focus, radiusKm: 60, levels: [30, 50, 60], velocityMs: 20 }), ms: 0 })),
    ...job("wind", "the wind inside a storm", [winds], () => [solveWind(winds()), echoAbove(refs(), frame(), 40, 4, 15)]),
    ...job("nowcast", "how the rain moves", [pictures], () => [estimateMotion(pictures()[0].strength, pictures()[1].strength, W, H), globalMotion(pictures()[0].strength, pictures()[1].strength, W, H)]),
    ...job("frames", "the next hour, 6 pictures", [motion], () => [...advectFrames(pictures()[1].rgba, W, H, motion(), 6, 1.5, (s) => 1 - 0.05 * s)]),
  ];
}

/** Every number in an answer, in order, as bytes: typed arrays as they are, numbers as 64 bits. "Not a number" is always the same one. */
export function* bytesOf(x: unknown): Generator<Uint8Array> {
  if (ArrayBuffer.isView(x)) {
    if (x instanceof Float32Array || x instanceof Float64Array) {
      const same = x.slice();
      for (let i = 0; i < same.length; i++) if (Number.isNaN(same[i])) same[i] = NaN;
      yield new Uint8Array(same.buffer, same.byteOffset, same.byteLength);
    } else yield new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
  } else if (typeof x === "number") yield new Uint8Array(Float64Array.of(x).buffer);
  else if (x instanceof Map || x instanceof Set) for (const v of x) yield* bytesOf(v);
  else if (x && typeof x === "object") for (const v of Object.values(x)) yield* bytesOf(v);
  else yield new TextEncoder().encode(String(x));
}
