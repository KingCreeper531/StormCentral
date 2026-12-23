/** Only for tests: sweeps with everything that goes wrong in real ones. */
import type { Sweep } from "@/lib/pro/nexrad/sweep";

const DEG = Math.PI / 180;
const KT = 1.943844;

/** Numbers from 0 to 1, the same ones for the same seed. */
export function dice(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Every number the same bit for bit, -0 included. Much quicker than `toEqual` on a million of them. */
export function same(got: ArrayLike<number>, want: ArrayLike<number>, what: string) {
  if (got.length !== want.length) throw new Error(`${what}: ${got.length} numbers instead of ${want.length}`);
  for (let i = 0; i < want.length; i++) if (!Object.is(got[i], want[i])) throw new Error(`${what}: ${got[i]} instead of ${want[i]} at ${i}`);
}

export interface Mess {
  radials?: number;
  gates?: number;
  /** Degrees per radial; the sweep covers radials x width. */
  width?: number;
  gateKm?: number;
  firstKm?: number;
  /** Nyquist velocity, m/s. */
  nyquist?: number;
  /** Share of radials with another Nyquist velocity, and of those with none. */
  mixed?: number;
  /** Share of radials that are missing altogether. */
  lost?: number;
  /** Share of gates without data in the echo, and with a wind of their own. */
  holes?: number;
  noise?: number;
  /** Strength of the wind, m/s. */
  wind?: number;
  wide?: boolean;
}

/**
 * A velocity sweep in knots, folded at each radial's Nyquist velocity: a wind
 * that turns with height, two vortices, echo in patches, holes, noise, range
 * folding, radials in any order from any start.
 */
export function messySweep(seed: number, o: Mess = {}): Sweep {
  const x = dice(seed);
  const { radials = 720, gates = 1192, gateKm = 0.25, firstKm = 2.125, nyquist = 27, mixed = 0, lost = 0, holes = 0.05, noise = 0.03, wind = 35, wide = false } = o;
  const width = o.width ?? 360 / radials;
  const start = x() * 360;
  const kept = Array.from({ length: radials }, (_, r) => r).filter(() => x() >= lost);
  const R = kept.length;
  const from = x() * 360;
  const cores = Array.from({ length: 2 }, () => ({ az: x() * 360, km: 10 + x() * gates * gateKm * 0.6, r: 1 + x() * 4, v: (x() - 0.5) * 120 }));
  const patches = Array.from({ length: 6 }, () => ({ az: x() * 360, km: x() * gates * gateKm, deg: 10 + x() * 70, len: 10 + x() * gates * gateKm * 0.5 }));
  const step = 0.5;
  const zero = wide ? 1000 : 129;
  const top = wide ? 2000 : 255;
  const data = wide ? new Uint16Array(R * gates) : new Uint8Array(R * gates);
  const table = new Float32Array(top + 1).fill(NaN);
  for (let l = 2; l <= top; l++) table[l] = (l - zero) * step * KT;
  const vns = new Float32Array(R);
  kept.forEach((k, r) => {
    const vn = x() < mixed ? (x() < 0.3 ? 0 : nyquist * (0.6 + x())) : nyquist;
    vns[r] = vn * KT;
    const az = (start + (k + 0.5) * width) % 360;
    for (let g = 0; g < gates; g++) {
      const km = firstKm + g * gateKm;
      const there = patches.some((p) => Math.abs(((az - p.az + 540) % 360) - 180) < p.deg && Math.abs(km - p.km) < p.len) && x() >= holes;
      if (!there) {
        if (x() < 0.01) data[r * gates + g] = 1;
        continue;
      }
      let v = wind * Math.cos((az - from - km) * DEG);
      for (const c of cores) {
        const dx = km * Math.sin(az * DEG) - c.km * Math.sin(c.az * DEG);
        const dy = km * Math.cos(az * DEG) - c.km * Math.cos(c.az * DEG);
        const d = Math.hypot(dx, dy) + 1e-6;
        v += ((d < c.r ? d / c.r : c.r / d) * c.v * (-dy * Math.sin(az * DEG) + dx * Math.cos(az * DEG))) / d;
      }
      v += (x() - 0.5) * 3 + (x() < noise ? (x() - 0.5) * 100 : 0);
      if (vn > 0) v -= 2 * vn * Math.round(v / (2 * vn));
      data[r * gates + g] = Math.max(2, Math.min(top, zero + Math.round(v / step)));
    }
  });
  return {
    lat: 35.333,
    lon: -97.278,
    heightM: 390,
    time: 0,
    elevation: 0.5,
    nRadials: R,
    nGates: gates,
    firstGateKm: firstKm,
    gateKm,
    azStart: Float32Array.from(kept, (k) => (start + k * width) % 360),
    azWidth: new Float32Array(R).fill(width),
    data,
    table,
    special: [
      { level: 0, label: "ND" },
      { level: 1, label: "RF" },
    ],
    nyquist: vns,
  };
}

/** What a sweep can look like, from a full one to a single gate. */
export const MESSES: Mess[] = [
  { gates: 400 },
  { gates: 300, lost: 0.1, holes: 0.3 },
  { radials: 360, gates: 230, gateKm: 1, nyquist: 12, noise: 0.1 },
  { radials: 360, gates: 250, mixed: 0.3, nyquist: 9 },
  { radials: 200, width: 0.5, gates: 400 },
  { radials: 90, width: 1, gates: 100, firstKm: -0.375, holes: 0.7 },
  { gates: 300, nyquist: 8, wind: 60, noise: 0.15 },
  { radials: 360, gates: 200, wide: true, nyquist: 15 },
  { radials: 40, width: 9, gates: 60 },
  { radials: 1, width: 1, gates: 50, holes: 0 },
  { radials: 2, width: 1, gates: 9, holes: 0.2 },
  { radials: 3, width: 1, gates: 1, holes: 0 },
  { radials: 3, width: 1, gates: 2, holes: 0.3 },
  { radials: 12, width: 1, gates: 5, holes: 0.3 },
];
