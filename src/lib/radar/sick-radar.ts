/**
 * When a radar's filter against the ground fails, its picture shows hills and buildings as strong storms: Beale's in
 * California did for more than an hour on April 15, 2026, over 13,000 km². NOAA leaves such a radar out of its national
 * map; its own picture stays as it is. Two things give it away together: a lot of strong echo where the national map has
 * none, and that echo's correlation, which is lower than any rain's. ARCHITECTURE.md ("A radar that shows the ground")
 * has the counts. Change a number here only with a new count.
 */
import { iemSiteId } from "./frames";
import { xToLon, yToLat, type Grid } from "./nowcast-view";
import { azimuthIndex, levelAt, slantRange, type Sweep } from "../pro/nexrad/sweep";

/** Strong echo, in dBZ. */
export const STRONG_DBZ = 35;
/** Looked at from 10 km from the radar, where even a healthy one sees the ground, to 150 km. */
const FROM_KM = 10;
const TO_KM = 150;
/** This much of it has to be wrong. */
export const SICK_KM2 = 1500;
/** And this share of all the strong echo. */
const SICK_SHARE = 0.4;
/** Rain, snow and hail correlate better than this. */
const ALIKE = 0.8;
/** The national map has nothing at a place: less than this, in dBZ, so many km around. */
const NOTHING_DBZ = 20;
const NOTHING_KM = 5;

/** Directions and steps along the ground the scan is read at. */
const DIRECTIONS = 720;
const PER_KM = 4;

/**
 * Whether the lowest scan shows the ground, by its correlation. It speaks for all beams of the same round: they fail
 * together, but higher up what the ground sends back is mixed with less of it, and its correlation gives nothing away.
 */
export function isSick(scan: Sweep, alike: Sweep): boolean {
  const [at, atAlike] = [azimuthIndex(scan), azimuthIndex(alike)];
  const gate = (s: Sweep, km: number) => Math.floor((slantRange(km, s.elevation) - s.firstGateKm) / s.gateKm + 0.5);
  let strong = 0;
  let unlike = 0;
  for (let q = FROM_KM * PER_KM; q < TO_KM * PER_KM; q++) {
    const km = (q + 0.5) / PER_KM;
    const [g, k] = [gate(scan, km), gate(alike, km)];
    if (g < 0 || g >= scan.nGates) continue;
    const km2 = (km * 2 * Math.PI) / DIRECTIONS / PER_KM;
    for (let d = 0; d < DIRECTIONS; d++) {
      const r = at[d * 5 + 2]!;
      if (r < 0 || !(scan.table[scan.data[r * scan.nGates + g]!]! >= STRONG_DBZ)) continue;
      strong += km2;
      const c = atAlike[d * 5 + 2]!;
      const a = c >= 0 && k >= 0 && k < alike.nGates ? alike.table[alike.data[c * alike.nGates + k]!]! : NaN;
      if (!(a >= ALIKE)) unlike += km2;
    }
  }
  return unlike > SICK_KM2 && unlike > SICK_SHARE * strong;
}

/** Calls `each` for every pixel in reach of the radar in the middle of a picture, a pixel per km. */
function inReach(w: number, each: (i: number, x: number, y: number) => void) {
  const mid = w / 2;
  for (let y = 0; y < w; y++)
    for (let x = 0; x < w; x++) {
      const km = Math.hypot(x + 0.5 - mid, y + 0.5 - mid);
      if (km >= FROM_KM && km < TO_KM) each(y * w + x, x, y);
    }
}

/**
 * NOAA's picture of one radar only says whether it's worth a look at the scan itself. Read with the national map's
 * colors its 35 dBZ are 32.5 (December 2026, New York's and Portland's radar against their scans), and it's asked for
 * small, one pixel for `LOOK_KM` km each way: that's a quarter of the bytes. So a little less is enough.
 */
export const LOOK_KM = 2;
export const LOOK_DBZ = 32;
export const LOOK_KM2 = 1200;

/** A small picture with a pixel per km again. */
export function enlarged(small: Float32Array, w: number): Float32Array {
  return Float32Array.from({ length: small.length * LOOK_KM ** 2 }, (_, i) => small[Math.floor(i / w / LOOK_KM) * (w / LOOK_KM) + Math.floor((i % w) / LOOK_KM)]!);
}

/** Strong echo, km². */
export function strongKm2(one: Float32Array, w: number, from = STRONG_DBZ): number {
  let n = 0;
  inReach(w, (i) => one[i]! >= from && n++);
  return n;
}

/** The scan's values on a grid, NaN where there are none. */
export function onGrid(scan: Sweep, g: Grid): Float32Array {
  const lut = azimuthIndex(scan);
  const lons = Array.from({ length: g.width }, (_, x) => xToLon(g.west + ((x + 0.5) * (g.east - g.west)) / g.width));
  const out = new Float32Array(g.width * g.height).fill(NaN);
  for (let y = 0; y < g.height; y++) {
    const lat = yToLat(g.north - ((y + 0.5) * (g.north - g.south)) / g.height);
    for (let x = 0; x < g.width; x++) {
      const level = levelAt(scan, lat, lons[x]!, lut);
      if (level >= 0) out[y * g.width + x] = scan.table[level]!;
    }
  }
  return out;
}

/** How much of it stands where the national map has nothing, km². */
export function aloneKm2(one: Float32Array, national: Float32Array, w: number, from = STRONG_DBZ): number {
  let n = 0;
  inReach(w, (i, x, y) => {
    if (!(one[i]! >= from)) return;
    for (let yy = Math.max(0, y - NOTHING_KM); yy <= Math.min(w - 1, y + NOTHING_KM); yy++)
      for (let xx = Math.max(0, x - NOTHING_KM); xx <= Math.min(w - 1, x + NOTHING_KM); xx++) if (national[yy * w + xx]! >= NOTHING_DBZ) return;
    n++;
  });
  return n;
}

const pad = (n: number) => String(n).padStart(2, "0");
/** A radar's lowest scans of an hour have names that begin like this. The hour's list is a few kilobytes. */
export function scanFiles(icao: string, time: number): string {
  const d = new Date(time);
  return `${iemSiteId(icao)}_N0B_${d.getUTCFullYear()}_${pad(d.getUTCMonth() + 1)}_${pad(d.getUTCDate())}_${pad(d.getUTCHours())}`;
}

/** IEM's pictures tell the scan's time to the minute, the others to the second. */
export const SAME_SCAN_MS = 60_000;

export interface SickJob {
  id: number;
  icao: string;
  /** Start of the round, epoch ms: all its beams have it, and all the products made from them. */
  time: number;
  /** The radar's surroundings, a pixel per km. */
  grid: Grid;
  /** The radar's own picture of its lowest beam and the national map's of that time: a WMS template each. */
  one: string;
  national: string;
}

/** `null`: it can't be told, or not yet. */
export interface SickAnswer {
  id: number;
  sick: boolean | null;
}
