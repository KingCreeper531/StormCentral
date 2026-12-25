/** The HRRR's grid (Lambert conformal, 3 km) and the squares of 6 by 6 of its points that the outlook works on. */

export const NX = 1799;
export const NY = 1059;
/** HRRR points along one side of a square, which is then 18 km wide. */
export const BLOCK = 6;
/** Squares across and up. The odd points at the right and upper edge, far out at sea and in Canada, are left out. */
export const COLS = Math.floor(NX / BLOCK);
export const ROWS = Math.floor(NY / BLOCK);
export const CELL_KM = (3 * BLOCK);

const RADIUS = 6371229;
const RAD = Math.PI / 180;
const PARALLEL = 38.5 * RAD;
const N = Math.sin(PARALLEL);
const F = (Math.cos(PARALLEL) * Math.tan(Math.PI / 4 + PARALLEL / 2) ** N) / N;
const rho = (lat: number) => (RADIUS * F) / Math.tan(Math.PI / 4 + (lat * RAD) / 2) ** N;
const RHO0 = rho(38.5);
const plane = (lat: number, lon: number): [number, number] => {
  const theta = N * (lon + 97.5) * RAD;
  return [rho(lat) * Math.sin(theta), RHO0 - rho(lat) * Math.cos(theta)];
};
const [X0, Y0] = plane(21.138123, -122.719528);

/** Where a place lies on the HRRR's grid, in points from the lower left one. */
export function toPoint(lat: number, lon: number): [number, number] {
  const [x, y] = plane(lat, lon);
  return [(x - X0) / 3000, (y - Y0) / 3000];
}

/** A place on the HRRR's grid as latitude and longitude. */
export function fromPoint(i: number, j: number): [number, number] {
  const x = X0 + i * 3000;
  const y = RHO0 - (Y0 + j * 3000);
  const r = Math.hypot(x, y);
  return [(2 * Math.atan(((RADIUS * F) / r) ** (1 / N)) - Math.PI / 2) / RAD, Math.atan2(x, y) / N / RAD - 97.5];
}

/** The square a place lies in, or -1 off the grid. */
export function squareOf(lat: number, lon: number): number {
  const [i, j] = toPoint(lat, lon);
  const c = Math.floor((i + 0.5) / BLOCK);
  const r = Math.floor((j + 0.5) / BLOCK);
  return c >= 0 && c < COLS && r >= 0 && r < ROWS ? r * COLS + c : -1;
}

/** The middle of a square. */
export const middleOf = (square: number): [number, number] =>
  fromPoint((square % COLS) * BLOCK + (BLOCK - 1) / 2, Math.floor(square / COLS) * BLOCK + (BLOCK - 1) / 2);

/** Each square's mean or highest of a field's points. A square with a missing point gets the mean of the rest. */
export function toSquares(values: Float32Array, how: "mean" | "max"): Float32Array {
  const out = new Float32Array(COLS * ROWS);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      let sum = 0;
      let n = 0;
      let top = -Infinity;
      for (let y = r * BLOCK; y < (r + 1) * BLOCK; y++) {
        for (let at = y * NX + c * BLOCK, end = at + BLOCK; at < end; at++) {
          const v = values[at]!;
          if (v !== v) continue;
          sum += v;
          n++;
          if (v > top) top = v;
        }
      }
      out[r * COLS + c] = n === 0 ? NaN : how === "mean" ? sum / n : top;
    }
  }
  return out;
}
