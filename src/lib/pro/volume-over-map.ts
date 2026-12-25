/**
 * Puts a storm's points (volume-points.ts) where they are on the map: each gate at its own latitude and longitude, and as
 * high over the ground as the beam's middle was. One scale for all three directions, so a storm is as tall beside a
 * city as it was. Pure; the layer that draws them is components/map/layers/storm-3d-layer.ts.
 */
import { haversineKm, type LatLon } from "../geo";
import type { Sweep } from "./nexrad/sweep";
import { volumePoints } from "./volume-points";
import { topOf, type VolumeOptions, type VolumePoints } from "./volume3d";

const R_EARTH_M = 6_371_008.8;
/** The map's own earth is a little bigger: its circumference at the equator is 1 there. */
const AROUND_M = 2 * Math.PI * 6_378_137;
const DEG = Math.PI / 180;
/** How wide a WSR-88D's beam is, as an angle: as tall as each gate is drawn, so what no beam saw stays open. */
export const BEAM_RAD = 0.95 * DEG;

/** Web Mercator, 0 to 1 from the northwest corner, and how much of that a meter is there. */
export function mercator({ lat, lon }: LatLon): { x: number; y: number; perM: number } {
  const s = Math.sin(lat * DEG);
  return { x: lon / 360 + 0.5, y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI), perM: 1 / (AROUND_M * Math.cos(lat * DEG)) };
}

/** A place so many kilometers east and north of a radar, in the frame of volume3d.ts: the way there, by its direction and length. */
export function placeFrom(radar: LatLon, eastKm: number, northKm: number): LatLon {
  const d = (Math.hypot(eastKm, northKm) * 1000) / R_EARTH_M;
  if (!d) return { lat: radar.lat, lon: radar.lon };
  const az = Math.atan2(eastKm, northKm);
  const lat1 = radar.lat * DEG;
  const lat = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(az));
  const lon = radar.lon * DEG + Math.atan2(Math.sin(az) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat));
  return { lat: lat / DEG, lon: lon / DEG };
}

export interface StormOverMap {
  /** Where the points are counted from. */
  origin: LatLon;
  /** East and south from there and up from the sea, in the map's meters at the origin (a float32 is fine to a centimeter over a storm). Shuffled, so that the first half is the whole storm with half as many points. */
  positions: Float32Array;
  /** How tall the beam was at each, in the same meters. */
  sizes: Float32Array;
  colors: Uint8Array;
  values: Float32Array;
  /** Per point 0 to 255: whether the radar measured it (255) or it's worked out from the beams above and below (0); how much light it gets; how far inside the edge it is. */
  looks: Uint8Array;
  count: number;
}

/** A step through `n` things that comes by each of them once, far from the one before. */
function strideThrough(n: number): number {
  const shared = (a: number, b: number): number => (b ? shared(b, a % b) : a);
  let step = Math.max(1, Math.round(n * 0.618));
  while (shared(n, step) > 1) step++;
  return step;
}

export function stormOverMap(p: VolumePoints, radar: LatLon, origin: LatLon, looks: Uint8Array): StormOverMap {
  const o = mercator(origin);
  const positions = new Float32Array(p.count * 3);
  const sizes = new Float32Array(p.count);
  const colors = new Uint8Array(p.count * 3);
  const values = new Float32Array(p.count);
  const seen = new Uint8Array(p.count * 3);
  const step = strideThrough(p.count);
  for (let k = 0, i = 0; k < p.count; k++, i = (i + step) % p.count) {
    const [x, y, z] = [p.positions[3 * i]!, p.positions[3 * i + 1]!, p.positions[3 * i + 2]!];
    const [east, north] = [x - p.radar.x, y - p.radar.y];
    const m = mercator(placeFrom(radar, east, north));
    // A meter is longer on the map further north, up as well as along the ground.
    const grow = m.perM / o.perM;
    positions[3 * k] = (m.x - o.x) / o.perM;
    positions[3 * k + 1] = (m.y - o.y) / o.perM;
    positions[3 * k + 2] = z * 1000 * grow;
    colors.set(p.colors.subarray(3 * i, 3 * i + 3), 3 * k);
    seen.set(looks.subarray(3 * i, 3 * i + 3), 3 * k);
    values[k] = p.values[i]!;
    sizes[k] = Math.max(p.sizes[i]!, Math.hypot(east, north, z - p.radar.z) * BEAM_RAD) * 1000 * grow;
  }
  return { origin, positions, sizes, colors, values, looks: seen, count: p.count };
}

/** Fewer gates than this within a cell of so many kilometers and the eight around it, over all beams, are specks: ground, birds, noise. */
const SPECK = { gates: 40, km: 1.5 };

/** The points without lone specks: hanging over a city in 3D they'd look like things. */
export function withoutSpecks(p: VolumePoints): VolumePoints {
  const key = (x: number, y: number) => (x + 4096) * 8192 + y + 4096;
  const cell = (i: number, k: number) => Math.floor(p.positions[3 * i + k]! / SPECK.km);
  const n = new Map<number, number>();
  for (let i = 0; i < p.count; i++) {
    const k = key(cell(i, 0), cell(i, 1));
    n.set(k, (n.get(k) ?? 0) + 1);
  }
  const some = new Set<number>();
  for (const k of n.keys()) {
    let around = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) around += n.get(k + a * 8192 + b) ?? 0;
    // Thinned both ways there are fewer of them.
    if (around * p.stride ** 2 >= SPECK.gates) some.add(k);
  }
  const kept: number[] = [];
  for (let i = 0; i < p.count; i++) if (some.has(key(cell(i, 0), cell(i, 1)))) kept.push(i);
  return only(p, kept);
}

/**
 * The highest echo of `min` dBZ and more, km over the sea, and whether the storm may go on above it: close to a radar its
 * steepest beam passes under a tall storm's top. `steepest`: that beam's angle, degrees.
 */
export function topSeen(p: VolumePoints, min: number, steepest: number): { km: number; more: boolean } | null {
  let best = -1;
  for (let i = 0; i < p.count; i++) if (p.values[i]! >= min && (best < 0 || p.positions[3 * i + 2]! > p.positions[3 * best + 2]!)) best = i;
  if (best < 0) return null;
  const [x, y, z] = [p.positions[3 * best]!, p.positions[3 * best + 1]!, p.positions[3 * best + 2]!];
  const away = Math.hypot(x - p.radar.x, y - p.radar.y);
  // The earth falls away under the beam (4/3 of its radius, as everywhere here).
  const angle = Math.atan2(z - p.radar.z - away ** 2 / ((8 / 3) * (R_EARTH_M / 1000)), away) / DEG;
  return { km: z, more: angle > steepest - 0.5 };
}

/** With more than this many beams' room open between two of them nothing is worked out: too far apart to guess. */
const MOST_BEAMS_OPEN = 2;
/** So much light is left deep under a storm's top, and the storm fades out over so many of the last kilometers. */
const SHADE = { least: 0.35, deepKm: 7 };
const EDGE_KM = 5;

/**
 * What the drawing needs to know of each point beside its echo. In volume-points.ts a gate comes first and what's worked
 * out between it and the beam above right after it, straight over it: that's how the two are told apart here.
 */
export function looksOf(p: VolumePoints, radiusKm: number): { keep: Uint8Array; looks: Uint8Array } {
  const at = (i: number, k: number) => p.positions[3 * i + k]!;
  const keep = new Uint8Array(p.count).fill(1);
  const looks = new Uint8Array(p.count * 3);
  const tops = new Map<number, number>();
  const column = (i: number) => (Math.floor(at(i, 0)) + 4096) * 8192 + Math.floor(at(i, 1)) + 4096;
  for (let i = 0; i < p.count; ) {
    let end = i + 1;
    while (end < p.count && at(end, 0) === at(i, 0) && at(end, 1) === at(i, 1) && at(end, 2) > at(i, 2)) end++;
    looks[3 * i] = 255;
    if (end > i + 1) {
      // Equal steps: one more of them and it's the beam above.
      const apart = (at(i + 1, 2) - at(i, 2)) * (end - i);
      const beam = Math.hypot(at(i, 0) - p.radar.x, at(i, 1) - p.radar.y, at(i, 2) - p.radar.z) * BEAM_RAD;
      if (apart > (MOST_BEAMS_OPEN + 1) * beam) keep.fill(0, i + 1, end);
    }
    const c = column(i);
    tops.set(c, Math.max(tops.get(c) ?? -Infinity, at(i, 2)));
    i = end;
  }
  for (let i = 0; i < p.count; i++) {
    const deep = Math.min(1, (tops.get(column(i))! - at(i, 2)) / SHADE.deepKm);
    looks[3 * i + 1] = 255 * (1 - (1 - SHADE.least) * Math.max(0, deep));
    looks[3 * i + 2] = 255 * Math.min(1, Math.max(0, (radiusKm - Math.hypot(at(i, 0), at(i, 1))) / EDGE_KM));
  }
  return { keep, looks };
}

/** Some of the points. */
function only(p: VolumePoints, kept: readonly number[]): VolumePoints {
  if (kept.length === p.count) return p;
  const pick = <T extends Float32Array | Uint8Array>(from: T, to: T, each: number): T => {
    for (let j = 0; j < kept.length; j++) for (let k = 0; k < each; k++) to[j * each + k] = from[kept[j]! * each + k]!;
    return to;
  };
  return { ...p, count: kept.length, positions: pick(p.positions, new Float32Array(kept.length * 3), 3), colors: pick(p.colors, new Uint8Array(kept.length * 3), 3), sizes: pick(p.sizes, new Float32Array(kept.length), 1), values: pick(p.values, new Float32Array(kept.length), 1) };
}

export interface StormScan extends StormOverMap {
  /** topSeen for 18 dBZ, the weather service's echo top. */
  top: { km: number; more: boolean };
  /** The highest heavy rain (50 dBZ), km over the sea; null with none. */
  heavyKm: number | null;
  /** The radar's ground, km over the sea. */
  groundKm: number;
  /** How far the radar is, and how high over the radar's own ground the middle of its lowest beam passes there, km. */
  awayKm: number;
  lowestKm: number;
}

/** A volume's storm around a spot, ready for the map; null when there's none. Runs in isosurface.worker.ts. */
export function stormScan(sweeps: readonly Sweep[], o: VolumeOptions): StormScan | null {
  const [first, last] = [sweeps[0], sweeps.at(-1)];
  if (!first || !last) return null;
  const all = withoutSpecks(volumePoints(sweeps, { ...o, fill: true }));
  const { keep, looks } = looksOf(all, o.radiusKm);
  const kept = Array.from(keep.keys()).filter((i) => keep[i]);
  const p = only(all, kept);
  const seen = Uint8Array.from({ length: kept.length * 3 }, (_, i) => looks[3 * kept[Math.floor(i / 3)]! + (i % 3)]!);
  // What's said of it goes by every gate, however few of them this device draws.
  const every = withoutSpecks(volumePoints(sweeps, { ...o, fill: false, maxPoints: Infinity }));
  const top = topSeen(every, 18, last.elevation);
  if (!top) return null;
  const awayKm = haversineKm(first, o.focus);
  const lowestKm = awayKm * Math.tan(first.elevation * DEG) + awayKm ** 2 / ((8 / 3) * (R_EARTH_M / 1000));
  return { ...stormOverMap(p, first, o.focus, seen), top, heavyKm: topOf(every, 50), groundKm: first.heightM / 1000, awayKm, lowestKm };
}
