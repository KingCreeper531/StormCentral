/**
 * Rotation in one tilt: places where the wind along the beam changes fast from one side to the other, the way it does
 * around a storm's turning column. Clockwise from the radar's view the wind has to go from towards it to away from it
 * (counterclockwise rotation, as nearly all tornadic storms in the northern hemisphere have).
 *
 * The shear at a gate is a line fitted through the winds at the same distance, 1.25 km to both sides (at least one
 * radial), each the mean of five gates along the beam. A peak of it in echo is a rotation. Its place is the middle of
 * the shear around the peak, its strength half the difference between the fastest winds on both sides.
 *
 * It isn't the tornado: that is far smaller than the beam (beam.ts).
 */
import { clockwise } from "../nexrad/dealias";
import { gateValues, valuesOn } from "../nexrad/polar";
import { groundRange, type Sweep } from "../nexrad/sweep";
import { heightAbove } from "./beam";

const DEG = Math.PI / 180;
const MS_PER_KT = 1 / 1.943844;

export interface Rotation {
  /** Km east and north of the radar along the ground, and km above it. */
  x: number;
  y: number;
  z: number;
  /** When the beam was there, epoch ms. */
  time: number;
  /** Half the difference between the fastest winds on both sides, m/s. */
  speed: number;
  /** Between these two, km: never less than the beam can tell apart. */
  across: number;
  /** Highest shear, per second. */
  shear: number;
}

/** Reach of the fit to each side (km), and how far from the peak the fastest winds may be. */
const SIDE_KM = 1.25;
const WIND_KM = 3;
const ALONG_KM = 1.25;
/** Peaks nearer to each other than this are one. */
const APART_KM = 4;
const LEAST_SHEAR = 0.003;
export const LEAST_ECHO = 20;
export const LEAST_KM = 5;

export interface Around {
  /** Km east and north of the radar, and how far around. */
  x: number;
  y: number;
  km: number;
}

/** Rotations of at least `least` m/s in an unfolded velocity sweep (knots), strongest shear first. `echo`: reflectivity of the same tilt. */
export function findRotations(vel: Sweep, echo: Sweep | null, least = 10, around: Around | null = null, mostKm = 160): Rotation[] {
  const { nRadials: R, nGates: G, firstGateKm, gateKm } = vel;
  const v = gateValues(vel, MS_PER_KT);
  const dbz = echo ? valuesOn(echo, vel) : null;
  const { next, prev, centre } = clockwise(vel);
  const g0 = Math.max(2, Math.ceil((LEAST_KM - firstGateKm) / gateKm));
  const g1 = Math.min(G - 3, Math.floor((mostKm - firstGateKm) / gateKm));
  if (g1 <= g0) return [];

  // Which radials and gates to look at.
  let from = g0, to = g1;
  const look = new Uint8Array(R).fill(1);
  if (around) {
    const d = Math.hypot(around.x, around.y);
    from = Math.max(g0, Math.floor((d - around.km - firstGateKm) / gateKm));
    to = Math.min(g1, Math.ceil((d + around.km) / Math.cos(vel.elevation * DEG) / gateKm));
    if (d > around.km) {
      const at = Math.atan2(around.x, around.y) / DEG, span = Math.asin(around.km / d) / DEG + 1;
      for (let r = 0; r < R; r++) look[r] = Math.abs(((centre[r]! - at + 540) % 360) - 180) <= span ? 1 : 0;
    }
  }
  if (to <= from) return [];

  withoutEvenWind(v, centre, R, G, firstGateKm, gateKm);
  // Winds smoothed along the beam: five gates for the fit, three for the fastest wind.
  const five = new Float32Array(R * G).fill(NaN), three = new Float32Array(R * G).fill(NaN);
  for (let r = 0; r < R; r++)
    for (let g = Math.max(2, from - 8); g <= Math.min(G - 3, to + 8); g++) {
      let s5 = 0, n5 = 0, s3 = 0, n3 = 0;
      for (let k = -2; k <= 2; k++) {
        const w = v[r * G + g + k]!;
        if (w !== w) continue;
        s5 += w;
        n5++;
        if (k >= -1 && k <= 1) {
          s3 += w;
          n3++;
        }
      }
      if (n5 >= 3) five[r * G + g] = s5 / n5;
      if (n3 >= 2) three[r * G + g] = s3 / n3;
    }

  const step = Math.max(0.25, vel.azWidth[0] ?? 1) * DEG;
  const shear = new Float32Array(R * G);
  for (let r = 0; r < R; r++) {
    if (!look[r]) continue;
    for (let g = from; g <= to; g++) {
      if (five[r * G + g] !== five[r * G + g]) continue;
      const wide = (firstGateKm + g * gateKm) * step;
      const n = Math.max(1, Math.min(40, Math.round(SIDE_KM / wide)));
      let k = 1, sk = 0, sv = five[r * G + g]!, skk = 0, skv = 0, right = 0, left = 0;
      for (let i = 1, a = next[r]!, b = prev[r]!; i <= n; i++) {
        const p = a >= 0 ? five[a * G + g]! : NaN, q = b >= 0 ? five[b * G + g]! : NaN;
        if (p === p) {
          k++, sk += i, sv += p, skk += i * i, skv += i * p, right++;
        }
        if (q === q) {
          k++, sk -= i, sv += q, skk += i * i, skv -= i * q, left++;
        }
        if (a >= 0) a = next[a]!;
        if (b >= 0) b = prev[b]!;
      }
      // Both sides have to be there for half of the way.
      if (right * 2 < n || left * 2 < n) continue;
      const den = k * skk - sk * sk;
      if (den > 0) shear[r * G + g] = (k * skv - sk * sv) / den / wide / 1000;
    }
  }

  const peaks: { r: number; g: number; s: number }[] = [];
  const reachG = Math.max(1, Math.round(1 / gateKm));
  for (let r = 0; r < R; r++) {
    if (!look[r]) continue;
    for (let g = from; g <= to; g++) {
      const s = shear[r * G + g]!;
      if (s < LEAST_SHEAR || (dbz && !(near(dbz, r, g, prev, next, G) >= LEAST_ECHO))) continue;
      // The highest within a kilometre along the beam and two radials.
      let top = true;
      for (let q = -2, a = back(prev, r, 2); q <= 2 && top; q++, a = a < 0 ? -1 : next[a]!) {
        if (a < 0) continue;
        for (let k = -reachG; k <= reachG; k++) {
          const o = shear[a * G + g + k];
          if (o! > s || (o === s && (q < 0 || (q === 0 && k < 0)))) {
            top = false;
            break;
          }
        }
      }
      if (top) peaks.push({ r, g, s });
    }
  }
  peaks.sort((a, b) => b.s - a.s);

  const out: Rotation[] = [];
  const at = (r: number, g: number): [number, number] => {
    const km = groundRange(firstGateKm + g * gateKm, vel.elevation), a = centre[r]! * DEG;
    return [km * Math.sin(a), km * Math.cos(a)];
  };
  for (const p of peaks) {
    const [px, py] = at(p.r, p.g);
    if (around && Math.hypot(px - around.x, py - around.y) > around.km) continue;
    if (out.some((o) => Math.hypot(o.x - px, o.y - py) < APART_KM)) continue;
    const wide = (firstGateKm + p.g * gateKm) * step;
    const sides = Math.max(1, Math.min(60, Math.round(WIND_KM / wide)));
    const deep = Math.max(1, Math.round(ALONG_KM / gateKm));
    // The fastest wind on each side, and the middle of the shear.
    let high = -Infinity, low = Infinity, hr = 0, lr = 0, hg = 0, lg = 0;
    let sw = 0, sx = 0, sy = 0;
    for (const way of [next, prev])
      for (let i = 0, a = p.r; i <= sides && a >= 0; i++, a = way[a]!) {
        if (way === prev && i === 0) continue;
        for (let g = Math.max(2, p.g - deep); g <= Math.min(G - 3, p.g + deep); g++) {
          const w = three[a * G + g]!, s = shear[a * G + g]!;
          if (w === w && way === next && w > high) (high = w), (hr = i), (hg = g);
          if (w === w && (way === prev || i === 0) && w < low) (low = w), (lr = i), (lg = g);
          if (s >= p.s / 2) {
            const [x, y] = at(a, g);
            if (Math.hypot(x - px, y - py) <= 2) (sw += s), (sx += s * x), (sy += s * y);
          }
        }
      }
    const speed = (high - low) / 2;
    if (!(speed >= least)) continue;
    const x = sx / sw, y = sy / sw;
    out.push({ x, y, z: heightAbove(Math.hypot(x, y), vel.elevation), time: vel.time + (vel.seconds?.[p.r] ?? 0) * 1000, speed, across: Math.hypot((hr + lr) * wide, (hg - lg) * gateKm), shear: p.s });
  }
  return out;
}

/**
 * Takes the even wind out near the radar. There an even wind also changes fast from ray to ray, only because the beam
 * turns: 30 m/s look like a shear of 0.006 at 5 km. At each distance a wind is fitted all around, where there's enough.
 */
function withoutEvenWind(v: Float32Array, centre: Float64Array, R: number, G: number, firstGateKm: number, gateKm: number) {
  const last = Math.min(G, Math.ceil((40 - firstGateKm) / gateKm)), wide = Math.round(2.5 / gateKm);
  const sums = new Float64Array(5 * (last + 1)), sin = centre.map((a) => Math.sin(a * DEG)), cos = centre.map((a) => Math.cos(a * DEG));
  for (let g = 0; g < last; g++) {
    let ss = 0, cc = 0, sc = 0, vs = 0, vc = 0;
    for (let r = 0; r < R; r++) {
      const w = v[r * G + g]!;
      if (w !== w) continue;
      ss += sin[r]! ** 2, cc += cos[r]! ** 2, sc += sin[r]! * cos[r]!, vs += w * sin[r]!, vc += w * cos[r]!;
    }
    [ss, cc, sc, vs, vc].forEach((x, k) => (sums[5 * (g + 1) + k] = sums[5 * g + k]! + x));
  }
  for (let g = 0; g < last; g++) {
    const a = Math.max(0, g - wide), b = Math.min(last, g + wide + 1), [ss, cc, sc, vs, vc] = [0, 1, 2, 3, 4].map((k) => sums[5 * b + k]! - sums[5 * a + k]!) as [number, number, number, number, number];
    const den = ss * cc - sc * sc;
    // Rays on one side only don't tell a wind.
    if (ss + cc < 0.25 * R * (b - a) || den < 0.05 * (ss + cc) ** 2) continue;
    const east = (vs * cc - vc * sc) / den, north = (vc * ss - vs * sc) / den;
    for (let r = 0; r < R; r++) v[r * G + g]! -= east * sin[r]! + north * cos[r]!;
  }
}

function back(prev: Int32Array, r: number, n: number): number {
  let a = r;
  for (let i = 0; i < n && a >= 0; i++) a = prev[a]!;
  return a;
}

/** The strongest echo at a gate and the ones around it. */
function near(dbz: Float32Array, r: number, g: number, prev: Int32Array, next: Int32Array, G: number): number {
  let best = -Infinity;
  for (const a of [prev[r]!, r, next[r]!]) if (a >= 0) for (let k = -1; k <= 1; k++) if (dbz[a * G + g + k]! > best) best = dbz[a * G + g + k]!;
  return best;
}
