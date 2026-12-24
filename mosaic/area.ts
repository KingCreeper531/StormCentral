import { R_EARTH_KM } from "@/lib/pro/nexrad/sweep";
import { OVERLAP_KM, SEES_KM } from "@/lib/radar/joined";

export interface Site {
  /** Three letters, as in the bucket's names. */
  id: string;
  lat: number;
  lon: number;
  /** Above sea level. */
  heightM: number;
}

/** Directions an area is worked out for, half a degree each like the scan's radials. */
export const DIRECTIONS = 720;

const DEG = Math.PI / 180;
/** 4/3 of the earth's radius: a beam in ordinary air bends down a little. */
const KA = (4 / 3) * R_EARTH_KM;
/** The lowest scan of nearly every radar. */
const BEAM = 0.5 * DEG;
/** As far as the lowest scan goes, km on the ground. */
const REACH_KM = 455;
const STEP_KM = 2;
/** Another radar may be lower for this many steps in a row and the area goes on behind it. */
const MOST_LOST = 3;

/** How far a beam has climbed above its radar `km` away on the ground, km. */
const climb = (km: number) => (KA * Math.cos(BEAM)) / Math.cos(BEAM + km / KA) - KA;
/** The other way: how far away a beam is that high above its radar (0 below it). */
const away = (h: number) => (h <= 0 ? 0 : KA * (Math.acos((KA * Math.cos(BEAM)) / (KA + h)) - BEAM));

type V3 = readonly [number, number, number];
const unit = (lat: number, lon: number): V3 => [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Radars that matter to each other: nothing one of them does changes the area of another further away than this. */
export function canMeet(a: Site, b: Site): boolean {
  return a !== b && dot(unit(a.lat * DEG, a.lon * DEG), unit(b.lat * DEG, b.lon * DEG)) > Math.cos((SEES_KM + REACH_KM) / R_EARTH_KM);
}

/**
 * A radar's own area: in each direction, how far out (km on the ground) its beam is the lowest above sea level among
 * `others`, the radars that are working, but SEES_KM at most; plus the overlap. Mountains in the way don't change it:
 * what they hide is marked in the piece (hidden.ts), and NOAA's map shows there.
 */
export function ownArea(site: Site, others: readonly Site[]): Float32Array {
  const lat = site.lat * DEG;
  const lon = site.lon * DEG;
  const here = unit(lat, lon);
  const north: V3 = [-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)];
  const east: V3 = [-Math.sin(lon), Math.cos(lon), 0];
  const steps = SEES_KM / STEP_KM;
  // The nearest first: they take the most.
  const near = others
    .filter((o) => canMeet(site, o))
    .map((o) => ({ o, at: unit(o.lat * DEG, o.lon * DEG) }))
    .sort((a, b) => dot(b.at, here) - dot(a.at, here))
    .map(({ o, at }) => {
      // For each step out: within this distance of the other radar (as a cosine) its beam is the lower one.
      const lower = new Float64Array(steps + 1);
      for (let i = 0; i <= steps; i++) lower[i] = Math.cos(Math.min(REACH_KM, away(climb(i * STEP_KM) + (site.heightM - o.heightM) / 1000)) / R_EARTH_KM);
      return { at, lower };
    });
  /** How much another radar's beam is the lower one at a place `i` steps out (as a cosine); below 0 ours is. */
  const lost = (to: V3, i: number) => {
    const a = Math.cos((i * STEP_KM) / R_EARTH_KM);
    const b = Math.sin((i * STEP_KM) / R_EARTH_KM);
    const p: V3 = [a * here[0] + b * to[0], a * here[1] + b * to[1], a * here[2] + b * to[2]];
    return near.reduce((most, n) => Math.max(most, dot(p, n.at) - n.lower[i]!), -Infinity);
  };
  const out = new Float32Array(DIRECTIONS);
  for (let d = 0; d < DIRECTIONS; d++) {
    const az = ((d + 0.5) * 360 * DEG) / DIRECTIONS;
    const c = Math.cos(az);
    const s = Math.sin(az);
    const to: V3 = [c * north[0] + s * east[0], c * north[1] + s * east[1], c * north[2] + s * east[2]];
    let mine = 0;
    for (let i = 1, behind = 0; i <= steps && behind <= MOST_LOST; i++) {
      const a = Math.cos((i * STEP_KM) / R_EARTH_KM);
      const b = Math.sin((i * STEP_KM) / R_EARTH_KM);
      const x = a * here[0] + b * to[0];
      const y = a * here[1] + b * to[1];
      const z = a * here[2] + b * to[2];
      let lowest = true;
      for (const n of near) {
        if (x * n.at[0] + y * n.at[1] + z * n.at[2] > n.lower[i]!) {
          lowest = false;
          break;
        }
      }
      if (lowest) {
        behind = 0;
        mine = i;
      } else behind++;
    }
    // Where in the next step the two are level, or a border would have teeth.
    let more = 0;
    if (mine < steps && near.length) {
      const before = lost(to, mine);
      const after = lost(to, mine + 1);
      if (before <= 0 && after > 0) more = before / (before - after);
    }
    out[d] = (mine + more) * STEP_KM + OVERLAP_KM;
  }
  return out;
}

/** Goes up when the cleaning or the cutting changes, so a piece made the new way gets a new name. */
const EDITION = 4;

/**
 * A number for an area and what's hidden in it: the same ones have the same number, on every start. Even; the odd one
 * after it is for pieces with classes. `tables`: the version of the tables it's cleaned by (tables.ts), 0 without them.
 */
export function areaNumber(area: Float32Array, sees: Uint8Array | null, tables = 0): number {
  let h = (0x811c9dc5 ^ EDITION ^ (tables << 8)) >>> 0;
  const add = (n: number) => (h = Math.imul(h ^ n, 0x01000193) >>> 0);
  for (const km of area) add(Math.round(km * 4));
  for (const km of sees ?? []) add(km);
  return (h & ~1) >>> 0;
}
