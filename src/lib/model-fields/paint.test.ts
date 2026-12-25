import { expect, it } from "vitest";
import { dice } from "@/lib/stormy/kernels/volume.fixture";
import { planGrid } from "./grid";
import { bilinear } from "./sample";
import { paintField } from "./paint";
import { FIELDS, MODEL_FIELDS, writeColor, type ColorStop } from "./scales";

/** The picture as it was painted before, one pixel at a time. */
function painted(values: Float32Array, cols: number, rows: number, stops: readonly ColorStop[], width: number, height: number) {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) writeColor(stops, bilinear(values, cols, rows, (x + 0.5) * (cols / width) - 0.5, (y + 0.5) * (rows / height) - 0.5), out, (y * width + x) * 4);
  return out;
}

it("paints every pixel as before, with and without places that have no value", () => {
  const d = dice(6);
  const plans = [planGrid({ west: -112, east: -82, south: 28, north: 48 }), planGrid({ west: 4, east: 16, south: 46, north: 55 }), { cols: 2, rows: 2 }, { cols: 3, rows: 41 }];
  let clear = 0;
  for (const { cols, rows } of plans)
    for (const id of MODEL_FIELDS)
      for (const gaps of [0, 0.02, 0.4, 1]) {
        const { stops } = FIELDS[id];
        const [low, high] = [stops[0]!.value, stops.at(-1)!.value];
        // Past both ends of the scale, exactly on its stops, and now and then something that isn't a number people can use.
        const values = Float32Array.from({ length: cols * rows }, () => (d.chance(gaps) ? d.pick([NaN, NaN, Infinity, -Infinity]) : d.chance(0.2) ? d.pick(stops).value : low + (high - low) * d.between(-0.2, 1.2) * d.next()));
        const scale = Math.max(1, Math.min(9, Math.ceil(90 / Math.max(cols, rows))));
        const [width, height] = [cols * scale, rows * scale];
        const out = new Uint8ClampedArray(width * height * 4);
        paintField(values, { cols, rows }, stops, out, width);
        const want = painted(values, cols, rows, stops, width, height);
        expect(out.findIndex((v, i) => v !== want[i]), `${id}, ${cols} x ${rows}, ${gaps} missing`).toBe(-1);
        for (let i = 3; i < out.length; i += 4) if (!out[i]) clear++;
      }
  expect(clear).toBeGreaterThan(10_000);
});
