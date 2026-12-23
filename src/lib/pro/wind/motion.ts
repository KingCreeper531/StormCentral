/**
 * How a storm moves, from its own echo: the lowest tilt of one radar now and
 * a few minutes earlier, laid over each other until the storm fits best.
 *
 * The two radars look at different minutes, so without the storm's motion
 * their winds can't be put together (solve.ts). Storm cells and warnings give
 * one too, but not in the past, and often for another storm.
 *
 * Widespread rain can fit in a wrong place too, more often the longer the two
 * are apart: one radar with ten minutes between them was wrong in one of five
 * places on eleven days. So the volume just before is taken, and both radars
 * have to find the same motion on their own (`agreed`).
 */
import type { LatLon } from "@/lib/geo";
import { azimuthIndex, slantRange, type Sweep } from "../nexrad/sweep";
import { MS_TO_KT } from "../surface-look";
import { focusFromRadar } from "../volume3d";

export interface StormMotion {
  /** m/s. */
  east: number;
  north: number;
}

/** The storm is looked at this far around the spot (km), every STEP km. */
const AROUND = 20;
const STEP = 1;
/** No storm goes faster (m/s). */
const FASTEST = 45;
/** Echo under this (dBZ) counts as none: the light rain around a storm goes another way than the storm. */
const FLOOR = 30;
/** The two have to match this well, and this much of the square has to have echo. */
const MATCH = 0.4;
const FILLED = 0.02;

/** Reflectivity every STEP km up to `reach` km around the spot, FLOOR where there's less. */
function squareOf(s: Sweep, spot: LatLon, reach: number) {
  const n = 2 * Math.round(reach / STEP) + 1;
  const { x, y } = focusFromRadar(s, spot);
  const azimuths = azimuthIndex(s);
  const dbz = new Float32Array(n * n).fill(FLOOR);
  let seconds = 0, radials = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const [px, py] = [x - reach + i * STEP, y - reach + j * STEP];
      const turn = ((Math.atan2(px, py) * 180) / Math.PI + 360) % 360;
      const r = azimuths[Math.floor(turn * 10) % 3600]!;
      const g = Math.round((slantRange(Math.hypot(px, py), s.elevation) - s.firstGateKm) / s.gateKm);
      if (r < 0 || g < 0 || g >= s.nGates) continue;
      seconds += s.seconds?.[r] ?? 0;
      radials++;
      const v = s.table[s.data[r * s.nGates + g]!]!;
      if (v > FLOOR) dbz[i + n * j] = v;
    }
  return { n, dbz, time: s.time + (radials ? (seconds / radials) * 1000 : 0) };
}

/** The motion of the storm at `spot` (where it is in `now`), or null when the two don't match. */
export function motionFromEcho(now: Sweep, before: Sweep, spot: LatLon): StormMotion | null {
  const a = squareOf(now, spot, AROUND);
  // The earlier one's time is only known once it's read: nearly the volumes' own difference.
  const apart = Math.abs(now.time - before.time) / 1000;
  if (!(apart > 120)) return null;
  const most = Math.ceil((FASTEST * apart) / 1000 / STEP);
  const b = squareOf(before, spot, AROUND + most * STEP);
  let filled = 0, mean = 0;
  for (const v of a.dbz) {
    if (v > FLOOR) filled++;
    mean += v;
  }
  if (filled < FILLED * a.dbz.length) return null;
  mean /= a.dbz.length;
  let own = 0;
  for (const v of a.dbz) own += (v - mean) ** 2;

  const tries = 2 * most + 1;
  const match = new Float64Array(tries * tries).fill(-1);
  let best = -1;
  for (let dj = 0; dj < tries; dj++)
    for (let di = 0; di < tries; di++) {
      if (Math.hypot(di - most, dj - most) > most) continue;
      let sum = 0, squares = 0, both = 0;
      for (let j = 0; j < a.n; j++)
        for (let i = 0, p = a.n * j, q = di + b.n * (dj + j); i < a.n; i++, p++, q++) {
          const v = b.dbz[q]!;
          sum += v;
          squares += v * v;
          both += v * a.dbz[p]!;
        }
      const n = a.dbz.length;
      const spread = squares - (sum * sum) / n;
      const m = spread > 0 && own > 0 ? (both - mean * sum) / Math.sqrt(own * spread) : -1;
      match[di + tries * dj] = m;
      if (best < 0 || m > match[best]!) best = di + tries * dj;
    }
  if (best < 0 || match[best]! < MATCH) return null;
  const [di, dj] = [best % tries, Math.floor(best / tries)];
  // Between the steps: the top of a parabola through the best one and its neighbours.
  const between = (step: number, at: number) => {
    const [l, m, r] = [match[best - step], match[best]!, match[best + step]];
    if (at < 1 || at > tries - 2 || l === undefined || r === undefined || l < 0 || r < 0) return 0;
    const bend = l - 2 * m + r;
    return bend < 0 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * bend))) : 0;
  };
  // Where the storm was, from where it is now.
  const [wasX, wasY] = [(di - most + between(1, di)) * STEP, (dj - most + between(tries, dj)) * STEP];
  const seconds = (a.time - b.time) / 1000;
  return { east: (-wasX * 1000) / seconds, north: (-wasY * 1000) / seconds };
}

/** Two radars' motions of one storm have to be this near each other (m/s). The wind hardly gets worse with one that's 10 m/s off. */
const AGREE = 10;

/** The motion that two radars found on their own, or null when they don't find the same. */
export function agreed(a: StormMotion | null, b: StormMotion | null): StormMotion | null {
  if (!a || !b || Math.hypot(a.east - b.east, a.north - b.north) > AGREE) return null;
  return { east: (a.east + b.east) / 2, north: (a.north + b.north) / 2 };
}

/** A motion as the storm tools give it (degrees toward, knots) in m/s to the east and north. */
export function asStormMotion(m: { towardDeg: number; speedKt: number } | null): StormMotion | null {
  if (!m) return null;
  const a = (m.towardDeg * Math.PI) / 180;
  const speed = m.speedKt / MS_TO_KT;
  return { east: speed * Math.sin(a), north: speed * Math.cos(a) };
}
