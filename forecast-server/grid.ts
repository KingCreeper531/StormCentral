/** The National Blend's grid for the 48 states (Lambert conformal, 2.54 km), and the squares of it that are kept. */
import { in48States } from "../src/lib/us-outline";

export const NX = 2345;
export const NY = 1597;
/** Points along one side of a square: what one place needs is read and unpacked together. Change `FORMAT` (loader.ts) with it. */
export const SIDE = 8;
export const COLS = Math.ceil(NX / SIDE);
export const ROWS = Math.ceil(NY / SIDE);
/** Points of one square. */
export const POINTS = SIDE * SIDE;

const RAD = Math.PI / 180;

/** A Lambert grid that touches the earth at one latitude: from its lower left point, the way to a place and back. */
function lambert(radius: number, touches: number, middle: number, lat0: number, lon0: number, spacing: number) {
  const n = Math.sin(touches * RAD);
  const f = (Math.cos(touches * RAD) * Math.tan(Math.PI / 4 + (touches * RAD) / 2) ** n) / n;
  const rho = (lat: number) => (radius * f) / Math.tan(Math.PI / 4 + (lat * RAD) / 2) ** n;
  const base = rho(touches);
  const plane = (lat: number, lon: number): [number, number] => {
    const theta = n * (lon - middle) * RAD;
    return [rho(lat) * Math.sin(theta), base - rho(lat) * Math.cos(theta)];
  };
  const [x0, y0] = plane(lat0, lon0);
  return {
    toPoint(lat: number, lon: number): [number, number] {
      const [x, y] = plane(lat, lon);
      return [(x - x0) / spacing, (y - y0) / spacing];
    },
    fromPoint(i: number, j: number): [number, number] {
      const x = x0 + i * spacing;
      const y = base - (y0 + j * spacing);
      return [(2 * Math.atan(((radius * f) / Math.hypot(x, y)) ** (1 / n)) - Math.PI / 2) / RAD, Math.atan2(x, y) / n / RAD + middle];
    },
  };
}

/** Where a place lies on the Blend's grid, in points from the lower left one, and a point as latitude and longitude. */
export const { toPoint, fromPoint } = lambert(6371200, 25, -95, 19.229, -126.2766, 2539.703);

/** The HRRR's grid, 3 km. */
export const HRRR_NX = 1799;
export const HRRR_NY = 1059;
const hrrr = lambert(6371229, 38.5, -97.5, 21.138123, -122.719528, 3000);

/** For each kept point of the Blend's grid, in the order they are stored: the HRRR's point to its lower left, and how far on it lies. -1 outside. */
export function onHrrr(): { at: Int32Array; right: Float32Array; up: Float32Array } {
  const squares = keptSquares();
  const n = squares.length * POINTS;
  const at = new Int32Array(n);
  const right = new Float32Array(n);
  const up = new Float32Array(n);
  for (let p = 0; p < n; p++) {
    const id = squares[Math.floor(p / POINTS)]!;
    const k = p % POINTS;
    const [x, y] = hrrr.toPoint(...fromPoint((id % COLS) * SIDE + (k % SIDE), Math.floor(id / COLS) * SIDE + Math.floor(k / SIDE)));
    const [i, j] = [Math.floor(x), Math.floor(y)];
    at[p] = i >= 0 && j >= 0 && i < HRRR_NX - 1 && j < HRRR_NY - 1 ? j * HRRR_NX + i : -1;
    right[p] = x - i;
    up[p] = y - j;
  }
  return { at, right, up };
}

let kept: Int32Array | null = null;
/** Finding the squares takes some 10 seconds of one core, so the loader does it once and writes them down (loader.ts). */
export const setSquares = (squares: Int32Array) => void (kept = squares);

/**
 * The squares with land of the 48 states in them or within three points of it, so every place there has all four of its
 * neighbours: about 21,400 of 58,800.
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
