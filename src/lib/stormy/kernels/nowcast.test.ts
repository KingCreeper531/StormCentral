import { afterEach, describe, expect, it } from "vitest";
import { downsample, echoIntensity } from "@/lib/radar/nowcast";
import { useEngine } from "../runtime";
import { nowcast } from "./nowcast";

/** The matching as it was in plain TypeScript, before Stormy. */
function matchRegion(prev: Float32Array, next: Float32Array, w: number, h: number, x0: number, y0: number, bw: number, bh: number, search: number) {
  const side = 2 * search + 1;
  const cost = new Float64Array(side * side).fill(Number.NaN);
  let best = Infinity;
  let bi = -1;
  let sum = 0;
  let count = 0;
  for (let dy = -search; dy <= search; dy++)
    for (let dx = -search; dx <= search; dx++) {
      let s = 0;
      let n = 0;
      for (let y = y0; y < y0 + bh; y++) {
        const sy = y - dy;
        if (sy < 0 || sy >= h) continue;
        const row = y * w;
        const srow = sy * w;
        for (let x = x0; x < x0 + bw; x++) {
          const sx = x - dx;
          if (sx < 0 || sx >= w) continue;
          s += Math.abs(next[row + x]! - prev[srow + sx]!);
          n++;
        }
      }
      // Shifts that leave most of the block outside the older scan prove nothing.
      if (n < bw * bh * 0.5) continue;
      const c = s / n;
      const i = (dy + search) * side + dx + search;
      cost[i] = c;
      sum += c;
      count++;
      // Ties go to the smaller shift.
      if (c < best - 1e-9 || (Math.abs(c - best) <= 1e-9 && dx * dx + dy * dy < shiftSq(bi, side, search))) {
        best = c;
        bi = i;
      }
    }
  if (bi < 0 || !count) return null;
  // A minimum that barely stands out from the rest is texture-free (a uniform shield) or ambiguous.
  if (best > 0.85 * (sum / count)) return null;
  const bx = (bi % side) - search;
  const by = Math.floor(bi / side) - search;
  const refine = (l: number, c: number, r: number) => {
    const den = l - 2 * c + r;
    return Number.isFinite(den) && den > 1e-9 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * den))) : 0;
  };
  const at = (dx: number, dy: number) => (Math.abs(dx) > search || Math.abs(dy) > search ? Number.NaN : cost[(dy + search) * side + dx + search]!);
  return { u: bx + refine(at(bx - 1, by), best, at(bx + 1, by)), v: by + refine(at(bx, by - 1), best, at(bx, by + 1)) };
}

function shiftSq(i: number, side: number, search: number) {
  if (i < 0) return Infinity;
  const dx = (i % side) - search;
  const dy = Math.floor(i / side) - search;
  return dx * dx + dy * dy;
}


/** Blobs of echoes in every color and opacity a radar picture has, moved by (dx, dy). */
function picture(w: number, h: number, seed: number, dx: number, dy: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(w * h * 4);
  const noise = (x: number, y: number) => {
    const n = Math.sin(x * 12.9898 + y * 78.233 + seed) * 43758.5453;
    return n - Math.floor(n);
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [sx, sy] = [x - dx, y - dy];
      if (Math.sin(sx / 9 + seed) + Math.cos(sy / 7) < 0.2) continue;
      const p = (y * w + x) * 4;
      for (let k = 0; k < 4; k++) rgba[p + k] = 256 * noise(sx + k * 31, sy);
    }
  return rgba;
}

describe("motion matching in Stormy", () => {
  afterEach(() => useEngine());

  it("gives the plain TypeScript's answers bit for bit", () => {
    let found = 0;
    for (const [seed, w, h, f] of [[1, 90, 70, 1], [2, 97, 61, 2], [3, 40, 40, 1], [4, 200, 120, 3]] as const) {
      const [prev, next] = [picture(w, h, seed, 0, 0), picture(w, h, seed, 4, -3)].map((p) => downsample(echoIntensity(p, w, h), w, h, f)) as [ReturnType<typeof downsample>, ReturnType<typeof downsample>];
      const [cols, rows] = [prev.w, prev.h];
      for (const [x0, y0, bw, bh, search] of [[0, 0, 24, 24, 14], [cols - 24, rows - 20, 24, 20, 14], [8, 5, 17, 11, 5], [0, 0, cols, rows, 7], [3, 2, 1, 1, 2], [1, 1, 9, 9, 0]] as const) {
        const want = matchRegion(prev.data, next.data, cols, rows, x0, y0, bw, bh, search);
        if (want) found++;
        for (const engine of ["wasm", "js"] as const) {
          const [u, v] = nowcast.run((s) => s.match({ data: next.data, rows, cols }, { data: prev.data, rows, cols }, x0, y0, bw, bh, search), engine);
          expect(Number.isNaN(u) ? null : { u, v }, `${engine}, picture ${seed}, block ${x0},${y0} ${bw}x${bh}`).toEqual(want);
        }
      }
    }
    expect(found).toBeGreaterThan(8);
  });

  it("treats what isn't a number like the plain TypeScript did", () => {
    const next = Float32Array.from({ length: 30 * 30 }, (_, i) => (i % 97 === 5 ? NaN : Math.fround(((i * 7919) % 64) / 64)));
    const prev = Float32Array.from(next, (_, i) => next[i + 2] ?? 0);
    for (const [x0, y0] of [[0, 0], [12, 12], [20, 3]] as const) {
      const want = matchRegion(prev, next, 30, 30, x0, y0, 9, 6, 4);
      for (const engine of ["wasm", "js"] as const) {
        const [u, v] = nowcast.run((s) => s.match({ data: next, rows: 30, cols: 30 }, { data: prev, rows: 30, cols: 30 }, x0, y0, 9, 6, 4), engine);
        expect(Number.isNaN(u) ? null : { u, v }).toEqual(want);
      }
    }
  });

  it("finds nothing in an even or an empty picture", () => {
    for (const fill of [0, 2.5]) {
      const a = new Float32Array(50 * 40).fill(fill);
      const g = { data: a, rows: 40, cols: 50 };
      for (const engine of ["wasm", "js"] as const) {
        const got = nowcast.run((s) => s.match(g, g, 10, 10, 24, 24, 6), engine);
        const want = matchRegion(a, a, 50, 40, 10, 10, 24, 24, 6);
        expect(Number.isNaN(got[0]) ? null : { u: got[0], v: got[1] }).toEqual(want);
      }
    }
  });
});
