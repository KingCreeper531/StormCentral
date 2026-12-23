import { afterEach, describe, expect, it } from "vitest";
import { advectFrames, echoIntensity, type Motion } from "@/lib/radar/nowcast";
import { useEngine as run } from "../runtime";
import * as before from "./reference/frames";
import { dice, same } from "./reference/sweeps";

afterEach(() => run());
const ENGINES = ["wasm", "js"] as const;

/** Colors of every kind: gray, pure, equal channels, faint, and stretches of nothing. */
function picture(w: number, h: number, seed: number) {
  const x = dice(seed);
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; ) {
    const run = 1 + Math.floor(x() * 20);
    const kind = x();
    const color = [0, 1, 2].map(() => (kind < 0.2 ? 128 + x() * 6 : kind < 0.5 ? (x() < 0.5 ? 0 : 255) : x() * 256));
    const opacity = kind > 0.7 ? 0 : x() < 0.5 ? 255 : x() * 80;
    for (let k = 0; k < run && i < w * h; k++, i++) out.set([...color, opacity], i * 4);
  }
  return out;
}

/** A field of motions, up to `far` pixels. */
function motion(cols: number, rows: number, block: number, seed: number, far: number): Motion {
  const x = dice(seed);
  const field = () => Float32Array.from({ length: cols * rows }, () => (x() - 0.5) * 2 * far);
  return { cols, rows, block, ox: Math.floor(x() * 20), oy: Math.floor(x() * 20), u: field(), v: field(), valid: new Uint8Array(cols * rows).fill(1) };
}

describe("the strength of the echoes", () => {
  it("is the one the TypeScript gave, for every kind of color", () => {
    for (const [w, h, seed] of [[200, 100, 1], [33, 7, 2], [1, 1, 3], [0, 5, 4]] as const) {
      const from = picture(w, h, seed);
      const want = before.echoIntensity(from, w, h);
      for (const engine of ENGINES) {
        run(engine);
        same(echoIntensity(from, w, h), want, `${w} x ${h}, ${engine}`);
        same(echoIntensity([...from], w, h), want, `a plain array, ${engine}`);
      }
    }
  });

  it("is the same for each step of the color wheel, and each opacity", () => {
    const from = new Uint8ClampedArray(4 * 52 * 52 * 52 + 4 * 256);
    let i = 0;
    for (let r = 0; r < 256; r += 5) for (let g = 0; g < 256; g += 5) for (let b = 0; b < 256; b += 5) from.set([r, g, b, 255], 4 * i++);
    for (let a = 0; a < 256; a++) from.set([200, 40, 30, a], 4 * i++);
    const want = before.echoIntensity(from, i, 1);
    for (const engine of ENGINES) {
      run(engine);
      same(echoIntensity(from, i, 1), want, engine);
    }
  });
});

describe("the frames", () => {
  it("are the ones the TypeScript drew", () => {
    const cases: [w: number, h: number, m: Motion, part: number][] = [
      [160, 120, motion(8, 6, 20, 1, 3), 0.6],
      [97, 61, motion(3, 2, 48, 2, 12), 1.3],
      [64, 64, motion(1, 1, 64, 3, 5), 0.5],
      [50, 30, motion(40, 30, 1, 4, 2), 1],
      // Most of it comes from far outside.
      [40, 90, motion(4, 4, 24, 5, 400), 2],
      [5, 3, motion(2, 2, 24, 6, 1), 1],
      [30, 30, motion(4, 4, 7, 7, 1e12), 1],
      // Two scans of the same minute: nothing to go by.
      [30, 30, motion(4, 4, 7, 8, 0), Infinity],
      [30, 30, motion(4, 4, 7, 9, 3), Infinity],
    ];
    cases.forEach(([w, h, m, part], k) => {
      const from = picture(w, h, k + 20);
      const fade = (s: number) => 1 - 0.07 * s;
      const want = [...before.advectFrames(from, w, h, m, 5, part, fade)];
      for (const engine of ENGINES) {
        run(engine);
        const got = [...advectFrames(from, w, h, m, 5, part, fade)];
        expect(got).toHaveLength(5);
        got.forEach((f, s) => same(f, want[s]!, `picture ${k}, frame ${s + 1}, ${engine}`));
      }
    });
  });

  it("don't change the picture they're made from, wherever it is in memory", () => {
    const [w, h] = [40, 20];
    const from = picture(w, h, 5);
    const m = motion(3, 2, 20, 6, 4);
    const want = [...before.advectFrames(from, w, h, m, 2, 1)];
    for (const shift of [0, 1, 4]) {
      const inside = new Uint8ClampedArray(w * h * 4 + 9).subarray(shift, shift + w * h * 4);
      inside.set(from);
      for (const engine of ENGINES) {
        run(engine);
        [...advectFrames(inside, w, h, m, 2, 1)].forEach((f, s) => same(f, want[s]!, `${shift} bytes in, ${engine}`));
        same(inside, from, engine);
      }
    }
  });
});
