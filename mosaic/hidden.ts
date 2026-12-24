import table from "./hidden.json" with { type: "json" };
import { R_EARTH_KM } from "@/lib/pro/nexrad/sweep";
import { DIRECTIONS } from "./area";

/**
 * Mountains that hide a radar's lowest beam. Worked out once from the ground's height (make-hidden.ts
 * writes hidden.json) and then only looked up.
 */

/** Half of the beam's width: it's about 1° across. */
const HALF_BEAM = ((0.95 / 2) * Math.PI) / 180;
const BEAM = (0.5 * Math.PI) / 180;
const KA = (4 / 3) * R_EARTH_KM;
/** With this much of the beam cut off, what's behind looks 3 dB weaker than it is, or isn't seen at all. */
const TOO_MUCH = 0.5;

/** How much of a round beam lies under a height `y` above its middle, both in beam radiuses. */
const under = (y: number) => (y <= -1 ? 0 : y >= 1 ? 1 : (y * Math.sqrt(1 - y * y) + Math.asin(y) + Math.PI / 2) / Math.PI);

/**
 * How far out a radar sees in one direction before mountains have cut off half of its beam, km (Infinity: they never do).
 * `ground`: the ground's height every `stepKm` from the radar, `antenna` the dish's, both in metres above the sea.
 */
export function seesUntil(ground: ArrayLike<number>, stepKm: number, antenna: number): number {
  for (let i = 1; i < ground.length; i++) {
    const km = i * stepKm;
    const middle = antenna + 1000 * ((KA * Math.cos(BEAM)) / Math.cos(BEAM + km / KA) - KA);
    if (under((ground[i]! - middle) / (1000 * km * Math.tan(HALF_BEAM))) > TOO_MUCH) return km;
  }
  return Infinity;
}

/** How much of a beam at `angle` degrees the ground has cut off by each step out, 0 to 1. `ground[0]` is one step out. */
export function hiddenShare(ground: ArrayLike<number>, stepKm: number, antenna: number, angle: number): Float32Array {
  const beam = (angle * Math.PI) / 180;
  const out = new Float32Array(ground.length);
  // Right beside the radar nothing counts: the dish stands above it.
  for (let i = 4, most = 0; i < ground.length; i++) {
    const km = (i + 1) * stepKm;
    const middle = antenna + 1000 * ((KA * Math.cos(beam)) / Math.cos(beam + km / KA) - KA);
    most = Math.max(most, under((ground[i]! - middle) / (1000 * km * Math.tan(HALF_BEAM))));
    out[i] = most;
  }
  return out;
}

const sites = table.sites.split(" ");
const all = Buffer.from(table.km, "base64");

/** Directions (half a degree each) to each side. */
const SLIT = 4;

/**
 * Gaps between two peaks that are narrower than 4.5° are closed. The beam is 1° wide and sees little through them, and on
 * the map they'd be thin stripes of our map across NOAA's.
 */
export function withoutSlits(km: Uint8Array): Uint8Array {
  const over = (v: Uint8Array, pick: (...n: number[]) => number) => v.map((_, d) => pick(...Array.from({ length: 2 * SLIT + 1 }, (_, k) => v[(d + k - SLIT + v.length) % v.length]!)));
  return over(over(km, Math.min), Math.max);
}

/** For each of the 720 directions, how far a radar sees (km, 255: as far as it matters), or null for one that isn't in the table. */
export function sees(site: string): Uint8Array | null {
  const i = sites.indexOf(site);
  return i < 0 ? null : withoutSlits(new Uint8Array(all.subarray(i * DIRECTIONS, (i + 1) * DIRECTIONS)));
}
