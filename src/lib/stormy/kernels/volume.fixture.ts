/** For the tests of the 3D view's programs: the beam's path, a surface build one step at a time, made-up volumes, and a comparison of every bit. */
import { expect } from "vitest";
import { gridOf, holdGrid, shellOf, topOn, type Grid, type GridOptions, type Mesh } from "@/lib/pro/isosurface";
import type { Sweep } from "@/lib/pro/nexrad/sweep";
import { surfaces } from "./surfaces";

const DEG = Math.PI / 180;
/** 4/3 effective earth radius for standard beam refraction. */
const KA = (4 / 3) * 6371.0088;

/** The beam is about this wide (degrees). */
export const BEAM_DEG = 0.95;

/** Ground distance and height above the antenna (km) of a gate at slant range `r` on a beam at `elevDeg`. */
export function beamPosition(r: number, elevDeg: number): { ground: number; height: number } {
  const e = elevDeg * DEG;
  const height = Math.sqrt(r * r + KA * KA + 2 * r * KA * Math.sin(e)) - KA;
  const ground = KA * Math.asin((r * Math.cos(e)) / (KA + height));
  return { ground, height };
}

/** The volume on a grid around the spot, as `buildSurfaces` puts it there. */
export const resample = (sweeps: readonly Sweep[], o: GridOptions): Grid =>
  surfaces.run((stormy) => {
    const { g, values } = gridOf(stormy, sweeps, o);
    stormy.read(values);
    return { ...g, values: values.array };
  });

/** The highest point (km above sea level) where the grid reaches `min`, or null. */
export const gridTop = (g: Grid, min: number): number | null => surfaces.run((stormy) => topOn(stormy, holdGrid(stormy, g, stormy.hold(g.values)), min));

/** The shell where the grid crosses `iso`. */
export const marchingCubes = (g: Grid, iso: number, sign: 1 | -1 = 1): Mesh => surfaces.run((stormy) => shellOf(stormy, holdGrid(stormy, g, stormy.hold(g.values)), iso, sign));

/** Numbers that look random and are the same every time. */
export function dice(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, between: (a: number, b: number) => a + next() * (b - a), chance: (p: number) => next() < p, pick: <T,>(from: readonly T[]) => from[Math.floor(next() * from.length)]! };
}

const RADAR = { lat: 40.2, lon: -100.8 };

export interface Odd {
  /** Velocity: values on both sides of 0. */
  wind?: boolean;
  /** 16-bit levels. */
  wide?: boolean;
  elevations?: number[];
  /** What the levels are divided by (0 in some damaged files: no value is a number people can use). */
  scale?: number;
  gateKm?: number;
  /** Radials missing: all of them past this one. */
  radials?: number;
}

/** Lumps of echo around the radar on every tilt, with noise, holes and folded gates. */
export function madeUpVolume(seed: number, o: Odd = {}): Sweep[] {
  const d = dice(seed);
  const lumps = Array.from({ length: 6 }, () => ({ az: d.between(0, 360), km: d.between(1, 25), size: d.between(1, 7), strong: d.between(20, 75), sign: d.chance(0.5) ? 1 : -1 }));
  return (o.elevations ?? [0.5, 1.3, 2.4, 4, 6, 9.9, 14.6, 19.5]).map((elevation, tilt) => {
    const nRadials = d.pick([90, 120, 180]);
    const width = 360 / nRadials;
    const kept = Math.min(nRadials, o.radials ?? nRadials);
    const nGates = d.pick([60, 100]);
    const gateKm = o.gateKm ?? 0.5;
    const [scale, offset] = [o.scale ?? 2, o.wind ? 129 : 66];
    const data = o.wide ? new Uint16Array(kept * nGates) : new Uint8Array(kept * nGates);
    for (let r = 0; r < kept; r++)
      for (let g = 0; g < nGates; g++) {
        let v = d.between(-6, 6);
        for (const l of lumps) {
          const away = Math.hypot(g * 0.5 - l.km, (Math.abs((((r + 0.5) * width - l.az + 540) % 360) - 180) * DEG * g) / 2, tilt * 0.8 - 1);
          v += (o.wind ? l.sign : 1) * l.strong * Math.exp(-((away / l.size) ** 2));
        }
        data[r * nGates + g] = d.chance(0.04) ? 1 : d.chance(0.04) ? 0 : Math.max(0, Math.min(255, Math.round(v * 2 + offset)));
      }
    const table = new Float32Array(o.wide ? 65536 : 256).fill(NaN);
    for (let i = 2; i < table.length; i++) table[i] = (i - offset) / scale;
    const start = d.between(0, 360);
    return {
      ...RADAR,
      heightM: 1100,
      time: 0,
      elevation,
      nRadials: kept,
      nGates,
      firstGateKm: 0.25,
      gateKm,
      azStart: Float32Array.from({ length: kept }, (_, i) => (start + i * width) % 360),
      azWidth: new Float32Array(kept).fill(width),
      data,
      table,
      special: [],
    };
  });
}

/** So many km east and north of the radar. */
export const spot = (east: number, north: number) => ({ lat: RADAR.lat + north / 111.2, lon: RADAR.lon + east / (111.2 * Math.cos(RADAR.lat * DEG)) });

/** Every bit of both, -0 included (NaN is NaN). Not `toEqual`, which would print all the numbers. */
export function same(now: unknown, before: unknown, where = "it"): void {
  if (ArrayBuffer.isView(now) && ArrayBuffer.isView(before)) {
    const [a, b] = [now, before] as unknown as [Float32Array, Float32Array];
    expect(`${where}: ${now.constructor.name} of ${a.length}`).toBe(`${where}: ${before.constructor.name} of ${b.length}`);
    const at = a.findIndex((v, i) => !Object.is(v, b[i]));
    if (at >= 0) throw new Error(`${where}[${at}] is ${a[at]}, not ${b[at]}`);
  } else if (now && before && typeof now === "object") {
    for (const k of Object.keys(before)) same((now as Record<string, unknown>)[k], (before as Record<string, unknown>)[k], `${where}.${k}`);
  } else if (!Object.is(now, before)) throw new Error(`${where} is ${String(now)}, not ${String(before)}`);
}
