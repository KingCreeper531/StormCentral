/** The National Blend's grid for the 48 states (Lambert conformal, 2.54 km), and the squares of it that are kept. */
import { US_OUTLINE } from "../src/lib/us-outline-data";
import { ALSO, unpack } from "../src/lib/us-outline-exact";

export const NX = 2345;
export const NY = 1597;
/** Points along one side of a square: what one place needs is read and unpacked together. */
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
/** Where a place lies on it, in points from the lower left one. */
export const toHrrr = hrrr.toPoint;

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

/**
 * The squares with land of the 48 states in them or within three points of it, so every place there has all four of its
 * neighbours: about 21,000 of 58,800. Found by walking along the outline and filling in between, row by row: asking
 * `insideOutline` for every point takes 15 seconds.
 */
export function keptSquares(): Int32Array {
  if (kept) return kept;
  const near = new Set<number>();
  /** A place may lie 4 km off the outline, which is 1.6 points, and its neighbours one further. */
  const mark = (i: number, j: number) => {
    for (const dj of [-3, 3]) for (const di of [-3, 3]) {
      const c = Math.floor((i + di) / SIDE);
      const r = Math.floor((j + dj) / SIDE);
      if (c >= 0 && r >= 0 && c < COLS && r < ROWS) near.add(r * COLS + c);
    }
  };
  /** Where the outline crosses the middle of each row of squares. */
  const crossings: number[][] = Array.from({ length: ROWS }, () => []);
  for (const { x, y } of US_OUTLINE.map(unpack)) {
    let from = toPoint(y.at(-1)!, x.at(-1)!);
    x.forEach((lon, k) => {
      const [lat0, lon0] = [y.at(k - 1)!, x.at(k - 1)!];
      // Steps of a point at most: a straight line in degrees is a curve on this grid.
      const end = toPoint(y[k]!, lon);
      const steps = Math.ceil(Math.hypot(end[0] - from[0], end[1] - from[1]) * 1.1) || 1;
      for (let n = 1; n <= steps; n++) {
        const to = n === steps ? end : toPoint(lat0 + ((y[k]! - lat0) * n) / steps, lon0 + ((lon - lon0) * n) / steps);
        mark(to[0], to[1]);
        const r = Math.round((Math.max(from[1], to[1]) - SIDE / 2) / SIDE - 0.5);
        const middle = (r + 0.5) * SIDE;
        if (r >= 0 && r < ROWS && from[1] < middle !== to[1] < middle) crossings[r]!.push(from[0] + ((to[0] - from[0]) * (middle - from[1])) / (to[1] - from[1]));
        from = to;
      }
    });
  }
  crossings.forEach((at, r) => {
    at.sort((a, b) => a - b);
    for (let k = 0; k + 1 < at.length; k += 2) for (let c = Math.ceil(at[k]! / SIDE - 0.5); (c + 0.5) * SIDE <= at[k + 1]!; c++) near.add(r * COLS + c);
  });
  for (const [lat, lon] of ALSO) mark(...toPoint(lat, lon));
  return (kept = Int32Array.from(near).sort());
}
