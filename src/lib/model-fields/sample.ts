/** Reading a grid between its points, for the color map and the wind particles: only the layer that draws them needs it, and it comes with that. */
import { mercatorY } from "../geo";
import type { ModelGrid } from "./grid";

/**
 * Bilinear value at a fractional grid position (`fx` columns, `fy` rows from
 * the north-west sample), clamped to the grid's edge. Missing neighbours are
 * left out of the blend; NaN when all four are missing.
 */
export function bilinear(values: Float32Array, cols: number, rows: number, fx: number, fy: number): number {
  const x = Math.max(0, Math.min(cols - 1, fx));
  const y = Math.max(0, Math.min(rows - 1, fy));
  const c0 = Math.floor(x);
  const r0 = Math.floor(y);
  const c1 = Math.min(cols - 1, c0 + 1);
  const r1 = Math.min(rows - 1, r0 + 1);
  const tx = x - c0;
  const ty = y - r0;
  // Written out rather than looped: this runs twice per particle per frame.
  const a = values[r0 * cols + c0]!;
  const b = values[r0 * cols + c1]!;
  const c = values[r1 * cols + c0]!;
  const d = values[r1 * cols + c1]!;
  const wa = (1 - tx) * (1 - ty);
  const wb = tx * (1 - ty);
  const wc = (1 - tx) * ty;
  const wd = tx * ty;
  const fa = Number.isFinite(a);
  const fb = Number.isFinite(b);
  const fc = Number.isFinite(c);
  const fd = Number.isFinite(d);
  if (fa && fb && fc && fd) return a * wa + b * wb + c * wc + d * wd;
  const wsum = (fa ? wa : 0) + (fb ? wb : 0) + (fc ? wc : 0) + (fd ? wd : 0);
  // All the weight on missing samples (exactly on one): any neighbour that has a value.
  if (wsum === 0) return fa ? a : fb ? b : fc ? c : fd ? d : Number.NaN;
  return ((fa ? a * wa : 0) + (fb ? b * wb : 0) + (fc ? c * wc : 0) + (fd ? d * wd : 0)) / wsum;
}

/** Wind speed and the direction it blows *from* (meteorological degrees) → east and north components. */
export function windComponents(speed: number, fromDeg: number): [number, number] {
  const r = (fromDeg * Math.PI) / 180;
  return [-speed * Math.sin(r), -speed * Math.cos(r)];
}

/**
 * One hour's wind as east/north components, so interpolating never averages
 * 350° and 10° into a southerly. Positions are longitude and Mercator Y.
 */
export class WindSampler {
  private readonly u: Float32Array;
  private readonly v: Float32Array;
  private readonly yN: number;
  private readonly yS: number;

  constructor(
    private readonly grid: ModelGrid,
    hour: number,
  ) {
    const speed = grid.values.wind_speed_10m[hour];
    const dir = grid.values.wind_direction_10m[hour];
    const n = grid.cols * grid.rows;
    this.u = new Float32Array(n).fill(Number.NaN);
    this.v = new Float32Array(n).fill(Number.NaN);
    for (let i = 0; speed && dir && i < n; i++) {
      if (!Number.isFinite(speed[i]!) || !Number.isFinite(dir[i]!)) continue;
      const [u, v] = windComponents(speed[i]!, dir[i]!);
      this.u[i] = u;
      this.v[i] = v;
    }
    this.yN = mercatorY(grid.bbox.north);
    this.yS = mercatorY(grid.bbox.south);
  }

  /** Wind at (lon, Mercator y) into `out` as [east, north] m/s; false outside the grid or where missing. */
  sample(lon: number, y: number, out: Float64Array): boolean {
    const { bbox, cols, rows } = this.grid;
    if (lon < bbox.west || lon > bbox.east || y > this.yN || y < this.yS) return false;
    const fx = ((lon - bbox.west) / (bbox.east - bbox.west)) * cols - 0.5;
    const fy = ((this.yN - y) / (this.yN - this.yS)) * rows - 0.5;
    const u = bilinear(this.u, cols, rows, fx, fy);
    const v = bilinear(this.v, cols, rows, fx, fy);
    if (!Number.isFinite(u) || !Number.isFinite(v)) return false;
    out[0] = u;
    out[1] = v;
    return true;
  }
}
