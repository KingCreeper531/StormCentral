/** The National Blend's grid for the 48 states (Lambert conformal, 2.54 km), and the squares of it that are kept. */
import { in48States } from "../src/lib/us-outline";

export const NX = 2345;
export const NY = 1597;
/** Points along one side of a square: what one place needs is read and unpacked together. */
export const SIDE = 16;
export const COLS = Math.ceil(NX / SIDE);
export const ROWS = Math.ceil(NY / SIDE);
/** Points of one square. */
export const POINTS = SIDE * SIDE;

const RADIUS = 6371200;
const SPACING = 2539.703;
const RAD = Math.PI / 180;
const N = Math.sin(25 * RAD);
const F = (Math.cos(25 * RAD) * Math.tan(Math.PI / 4 + (25 * RAD) / 2) ** N) / N;
const rho = (lat: number) => (RADIUS * F) / Math.tan(Math.PI / 4 + (lat * RAD) / 2) ** N;
const RHO0 = rho(25);
const plane = (lat: number, lon: number): [number, number] => {
  const theta = N * (lon + 95) * RAD;
  return [rho(lat) * Math.sin(theta), RHO0 - rho(lat) * Math.cos(theta)];
};
const [X0, Y0] = plane(19.229, -126.2766);

/** Where a place lies on the grid, in points from the lower left one. */
export function toPoint(lat: number, lon: number): [number, number] {
  const [x, y] = plane(lat, lon);
  return [(x - X0) / SPACING, (y - Y0) / SPACING];
}

/** A point of the grid as latitude and longitude. */
export function fromPoint(i: number, j: number): [number, number] {
  const x = X0 + i * SPACING;
  const y = RHO0 - (Y0 + j * SPACING);
  return [(2 * Math.atan(((RADIUS * F) / Math.hypot(x, y)) ** (1 / N)) - Math.PI / 2) / RAD, Math.atan2(x, y) / N / RAD - 95];
}

let kept: Int32Array | null = null;

/**
 * The squares with land of the 48 states in them or within three points of it, so every place there has all four of its
 * neighbours: about 5,900 of 14,700.
 */
export function keptSquares(): Int32Array {
  if (kept) return kept;
  const near = new Set<number>();
  for (let j = 0; j < NY; j += 3) {
    for (let i = 0; i < NX; i += 3) {
      const [lat, lon] = fromPoint(i, j);
      if (!in48States(lat, lon)) continue;
      for (const dj of [-3, 3]) for (const di of [-3, 3]) {
        const c = Math.floor((i + di) / SIDE);
        const r = Math.floor((j + dj) / SIDE);
        if (c >= 0 && r >= 0 && c < COLS && r < ROWS) near.add(r * COLS + c);
      }
    }
  }
  return (kept = Int32Array.from(near).sort());
}
