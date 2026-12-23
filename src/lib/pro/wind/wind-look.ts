/**
 * What the page needs to draw a storm's worked-out wind and to talk about it.
 * Apart from solve.ts and storm-wind.ts, so the programs are only downloaded
 * by the worker.
 */
import type { Mesh } from "../isosurface";
import type { Rgb } from "../surface-look";
import type { StormMotion } from "./motion";
import type { StormWind } from "./storm-wind";

/** The wind's grid (solve.ts): nodes across, km between them, and km from the middle to its edge. */
const ACROSS = 41;
const RISE_KM = 0.5;
export const WIND_HALF_KM = 20;
/** The storm is what's within this many km of the middle: its strongest rising and sinking air are looked for there. */
export const STORM_KM = 10;

/** Striped, unlike anything a radar measured. Each kind has its own colour and its own way for the stripes to run (stripes per km east, north and up). */
export const RISING: { color: Rgb; stripes: [number, number, number] } = { color: [1, 0.76, 0.2], stripes: [0.3, 0.3, 0.45] };
export const SINKING: typeof RISING = { color: [0.33, 0.62, 1], stripes: [0.3, -0.3, 0.45] };
export const TURNING: typeof RISING = { color: [0.86, 0.45, 1], stripes: [0, 0, 1.1] };
export const ARROW_DARK: Rgb = [0.93, 0.95, 0.98];
export const ARROW_LIGHT: Rgb = [0.12, 0.16, 0.24];

/** An arrow for every so many km, and how long one is for ARROW_MS. */
const EVERY_KM = 2;
export const ARROW_KM = 3;
export const ARROW_MS = 20;
/** Weaker wind has no arrow (m/s). */
const CALM = 2;
/** The thickest part of an arrow (km), and how much of it is the point. */
const WIDE_KM = 0.42;
const POINT_KM = 1.1;
const SIDES = 6;

/** The height that's shown for a chosen one (km above sea level): the wind is known every half kilometer. */
export const arrowHeight = (wind: Pick<StormWind, "groundKm">, km: number) => wind.groundKm + Math.max(0, Math.round((km - wind.groundKm) / RISE_KM)) * RISE_KM;

/**
 * Arrows of the wind across the ground at a height (km above sea level), in the view's frame (km from the middle):
 * as it blows over the ground, or without the storm's own motion. `flat`: how much taller than life heights are
 * drawn, so the arrows stay round.
 */
export function arrowMesh(wind: StormWind, km: number, without: StormMotion | null, reachKm: number, flat: number): Mesh {
  const z = arrowHeight(wind, km);
  const level = Math.round((z - wind.groundKm) / RISE_KM) * ACROSS * ACROSS;
  const positions: number[] = [], normals: number[] = [], indices: number[] = [];
  /** A ring around the arrow's line, `along` km from its tail. */
  const ring = (x: number, y: number, dx: number, dy: number, along: number, wide: number, slope: number) => {
    const first = positions.length / 3;
    for (let i = 0; i < SIDES; i++) {
      const a = (i / SIDES) * 2 * Math.PI;
      const [side, up] = [Math.cos(a), Math.sin(a)];
      positions.push(x + dx * along - dy * side * wide, y + dy * along + dx * side * wide, z + (up * wide) / flat);
      const long = Math.hypot(1, slope);
      normals.push((-dy * side + dx * slope) / long, (dx * side + dy * slope) / long, (up * flat) / long);
    }
    return first;
  };
  const wall = (a: number, b: number) => {
    for (let i = 0; i < SIDES; i++) {
      const j = (i + 1) % SIDES;
      indices.push(a + i, a + j, b + i, b + i, a + j, b + j);
    }
  };
  for (let j = 0; j < ACROSS; j += EVERY_KM)
    for (let i = 0; i < ACROSS; i += EVERY_KM) {
      const [px, py] = [i - WIND_HALF_KM, j - WIND_HALF_KM];
      const n = level + i + ACROSS * j;
      const [u, v] = [wind.east[n]! - (without?.east ?? 0), wind.north[n]! - (without?.north ?? 0)];
      const speed = Math.hypot(u, v);
      if (!(speed >= CALM) || Math.hypot(px, py) > reachKm) continue;
      const [dx, dy] = [u / speed, v / speed];
      const long = (speed / ARROW_MS) * ARROW_KM;
      const point = Math.min(POINT_KM, long * 0.6);
      const thin = WIDE_KM * 0.36;
      const [x, y] = [px - (dx * long) / 2, py - (dy * long) / 2];
      const slope = WIDE_KM / point;
      wall(ring(x, y, dx, dy, 0, thin, 0), ring(x, y, dx, dy, long - point, thin, 0));
      wall(ring(x, y, dx, dy, long - point, WIDE_KM, slope), ring(x, y, dx, dy, long, 0.01, slope));
    }
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals), indices: Uint32Array.from(indices), top: positions.length ? z : null };
}

/** Rising or sinking air under this (m/s) is as good as nothing: in plain rain, two volumes in a row differ by 2 to 3. */
export const WEAKEST_AIR = 5;

/**
 * A worked-out speed (m/s) as the range it's said with: five m/s wide, or ten for a strong one. Never a single number
 * that looks measured. Null under WEAKEST_AIR.
 */
export function roughly(ms: number): [number, number] | null {
  if (!(ms >= WEAKEST_AIR)) return null;
  const from = Math.floor(ms / 5) * 5;
  return [from, from + (from >= 30 ? 10 : 5)];
}
