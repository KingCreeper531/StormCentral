/** Only for tests: future radar's frames as they were in plain TypeScript, before Stormy. */
import type { Motion } from "@/lib/radar/nowcast";

function sampleInto(m: Motion, x: number, y: number, out: Float64Array) {
  const gx = Math.max(0, Math.min(m.cols - 1, (x - m.ox) / m.block - 0.5));
  const gy = Math.max(0, Math.min(m.rows - 1, (y - m.oy) / m.block - 0.5));
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const x1 = Math.min(m.cols - 1, x0 + 1);
  const y1 = Math.min(m.rows - 1, y0 + 1);
  const fx = gx - x0;
  const fy = gy - y0;
  const i00 = y0 * m.cols + x0;
  const i10 = y0 * m.cols + x1;
  const i01 = y1 * m.cols + x0;
  const i11 = y1 * m.cols + x1;
  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;
  out[0] = m.u[i00]! * w00 + m.u[i10]! * w10 + m.u[i01]! * w01 + m.u[i11]! * w11;
  out[1] = m.v[i00]! * w00 + m.v[i10]! * w10 + m.v[i01]! * w01 + m.v[i11]! * w11;
}

/** Bilinear motion at full-grid pixel (x, y). */
export function sampleMotion(m: Motion, x: number, y: number): [number, number] {
  const out = new Float64Array(2);
  sampleInto(m, x, y, out);
  return [out[0]!, out[1]!];
}

export function* advectFrames(
  rgba: ArrayLike<number>,
  w: number,
  h: number,
  m: Motion,
  steps: number,
  perStep: number,
  fade: (step: number) => number = () => 1,
): Generator<Uint8ClampedArray<ArrayBuffer>> {
  const n = w * h;
  const xs = new Float32Array(n);
  const ys = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    xs[i] = (i % w) + 0.5;
    ys[i] = Math.floor(i / w) + 0.5;
  }
  const uv = new Float64Array(2);
  for (let s = 1; s <= steps; s++) {
    const out = new Uint8ClampedArray(n * 4);
    const f = fade(s);
    for (let i = 0; i < n; i++) {
      sampleInto(m, xs[i]!, ys[i]!, uv);
      xs[i] = xs[i]! - uv[0]! * perStep;
      ys[i] = ys[i]! - uv[1]! * perStep;
      const sx = Math.floor(xs[i]!);
      const sy = Math.floor(ys[i]!);
      if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
      const src = (sy * w + sx) * 4;
      const a = rgba[src + 3]!;
      if (!a) continue;
      const dst = i * 4;
      out[dst] = rgba[src]!;
      out[dst + 1] = rgba[src + 1]!;
      out[dst + 2] = rgba[src + 2]!;
      out[dst + 3] = a * f;
    }
    yield out;
  }
}
