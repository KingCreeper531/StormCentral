import { RAD } from "../astro/core";

/**
 * How far a compass points beside true north: the World Magnetic Model 2025 of NOAA and the British Geological Survey
 * (public domain, good until the end of 2029), at sea level. In the lower 48 states it is up to 16 degrees.
 */
export const MODEL_YEAR = 2025;
const N = 12;
/** g, h, and what they change by in a year, for (n, m) = (1, 0), (1, 1), (2, 0) and so on. */
const COEFFICIENTS: readonly (readonly [number, number, number, number])[] = [
  [-29351.8, 0, 12, 0], [-1410.8, 4545.4, 9.7, -21.5], [-2556.6, 0, -11.6, 0], [2951.1, -3133.6, -5.2, -27.7],
  [1649.3, -815.1, -8, -12.1], [1361, 0, -1.3, 0], [-2404.1, -56.6, -4.2, 4], [1243.8, 237.5, 0.4, -0.3],
  [453.6, -549.5, -15.6, -4.1], [895, 0, -1.6, 0], [799.5, 278.6, -2.4, -1.1], [55.7, -133.9, -6, 4.1],
  [-281.1, 212, 5.6, 1.6], [12.1, -375.6, -7, -4.4], [-233.2, 0, 0.6, 0], [368.9, 45.4, 1.4, -0.5],
  [187.2, 220.2, 0, 2.2], [-138.7, -122.9, 0.6, 0.4], [-142, 43, 2.2, 1.7], [20.9, 106.1, 0.9, 1.9],
  [64.4, 0, -0.2, 0], [63.8, -18.4, -0.4, 0.3], [76.9, 16.8, 0.9, -1.6], [-115.7, 48.8, 1.2, -0.4],
  [-40.9, -59.8, -0.9, 0.9], [14.9, 10.9, 0.3, 0.7], [-60.7, 72.7, 0.9, 0.9], [79.5, 0, 0, 0],
  [-77, -48.9, -0.1, 0.6], [-8.8, -14.4, -0.1, 0.5], [59.3, -1, 0.5, -0.8], [15.8, 23.4, -0.1, 0],
  [2.5, -7.4, -0.8, -1], [-11.1, -25.1, -0.8, 0.6], [14.2, -2.3, 0.8, -0.2], [23.2, 0, -0.1, 0],
  [10.8, 7.1, 0.2, -0.2], [-17.5, -12.6, 0, 0.5], [2, 11.4, 0.5, -0.4], [-21.7, -9.7, -0.1, 0.4],
  [16.9, 12.7, 0.3, -0.5], [15, 0.7, 0.2, -0.6], [-16.8, -5.2, 0, 0.3], [0.9, 3.9, 0.2, 0.2], [4.6, 0, 0, 0],
  [7.8, -24.8, -0.1, -0.3], [3, 12.2, 0.1, 0.3], [-0.2, 8.3, 0.3, -0.3], [-2.5, -3.3, -0.3, 0.3],
  [-13.1, -5.2, 0, 0.2], [2.4, 7.2, 0.3, -0.1], [8.6, -0.6, -0.1, -0.2], [-8.7, 0.8, 0.1, 0.4],
  [-12.9, 10, -0.1, 0.1], [-1.3, 0, 0.1, 0], [-6.4, 3.3, 0, 0], [0.2, 0, 0.1, 0], [2, 2.4, 0.1, -0.2],
  [-1, 5.3, 0, 0.1], [-0.6, -9.1, -0.3, -0.1], [-0.9, 0.4, 0, 0.1], [1.5, -4.2, -0.1, 0], [0.9, -3.8, -0.1, -0.1],
  [-2.7, 0.9, 0, 0.2], [-3.9, -9.1, 0, 0], [2.9, 0, 0, 0], [-1.5, 0, 0, 0], [-2.5, 2.9, 0, 0.1], [2.4, -0.6, 0, 0],
  [-0.6, 0.2, 0, 0.1], [-0.1, 0.5, -0.1, 0], [-0.6, -0.3, 0, 0], [-0.1, -1.2, 0, 0.1], [1.1, -1.7, -0.1, 0],
  [-1, -2.9, -0.1, 0], [-0.2, -1.8, -0.1, 0], [2.6, -2.3, -0.1, 0], [-2, 0, 0, 0], [-0.2, -1.3, 0, 0],
  [0.3, 0.7, 0, 0], [1.2, 1, 0, -0.1], [-1.3, -1.4, 0, 0.1], [0.6, 0, 0, 0], [0.6, 0.6, 0.1, 0], [0.5, -0.1, 0, 0],
  [-0.1, 0.8, 0, 0], [-0.4, 0.1, 0, 0], [-0.2, -1, -0.1, 0], [-1.3, 0.1, 0, 0], [-0.7, 0.2, -0.1, -0.1],
];

/** Degrees to add to a magnetic direction for the true one (east is positive). */
export function magneticDeclination(lat: number, lon: number, date: Date): number {
  const year = date.getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  const since = year + (date.getTime() - start) / (Date.UTC(year + 1, 0, 1) - start) - MODEL_YEAR;
  // From the ellipsoid (WGS 84) to a sphere.
  const phi = Math.max(-89.99, Math.min(89.99, lat)) * RAD;
  const lam = lon * RAD;
  const e2 = 0.00669437999014;
  const rc = 6378.137 / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
  const p = rc * Math.cos(phi);
  const z = rc * (1 - e2) * Math.sin(phi);
  const r = Math.hypot(p, z);
  const sin = z / r;
  const cos = p / r;
  // Schmidt's half-normalised Legendre functions and their slope, one order after the other.
  const P: number[][] = [[1]];
  const D: number[][] = [[0]];
  let x = 0;
  let y = 0;
  let down = 0;
  let k = 0;
  for (let n = 1; n <= N; n++) {
    P[n] = [];
    D[n] = [];
    const size = (6371.2 / r) ** (n + 2);
    for (let m = 0; m <= n; m++) {
      if (n === m) {
        const f = n === 1 ? 1 : Math.sqrt(1 - 1 / (2 * n));
        P[n]![m] = f * cos * P[n - 1]![m - 1]!;
        D[n]![m] = f * (cos * D[n - 1]![m - 1]! - sin * P[n - 1]![m - 1]!);
      } else {
        const a = (2 * n - 1) / Math.sqrt(n * n - m * m);
        const b = Math.sqrt(((n - 1) ** 2 - m * m) / (n * n - m * m));
        P[n]![m] = a * sin * P[n - 1]![m]! - b * (P[n - 2]?.[m] ?? 0);
        D[n]![m] = a * (sin * D[n - 1]![m]! + cos * P[n - 1]![m]!) - b * (D[n - 2]?.[m] ?? 0);
      }
      const [g0, h0, g1, h1] = COEFFICIENTS[k++]!;
      const g = g0 + since * g1;
      const h = h0 + since * h1;
      const c = Math.cos(m * lam);
      const s = Math.sin(m * lam);
      x -= size * (g * c + h * s) * D[n]![m]!;
      y += (size * m * (g * s - h * c) * P[n]![m]!) / cos;
      down -= size * (n + 1) * (g * c + h * s) * P[n]![m]!;
    }
  }
  // Back to the ellipsoid's north.
  const tilt = Math.asin(sin) - phi;
  return Math.atan2(y, x * Math.cos(tilt) - down * Math.sin(tilt)) / RAD;
}
