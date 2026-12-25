/**
 * A model field as a picture: every pixel's value between the grid's points
 * (`bilinear`) in the field's colours (`writeColor`). That's 60,000 pixels
 * while someone drags the hour, so what a whole row or column shares is worked
 * out once, and a pixel looks for its colour from the last one's.
 */
import { type GridPlan } from "./grid";
import { bilinear } from "./sample";
import type { ColorStop } from "./scales";

/** Along one side: the place of each pixel's centre on the grid, the points before and after it, and how far it is between them. */
function along(points: number, pixels: number) {
  const place = Float64Array.from({ length: pixels }, (_, i) => Math.max(0, Math.min(points - 1, (i + 0.5) * (points / pixels) - 0.5)));
  const before = Int32Array.from(place, Math.floor);
  return { place, before, after: before.map((i) => Math.min(points - 1, i + 1)), far: place.map((x, i) => x - before[i]!) };
}

/** Paints `values` (row-major from the north-west) into an image `width` pixels wide that's still all clear. Places without a value stay clear. */
export function paintField(values: Float32Array, { cols, rows }: Pick<GridPlan, "cols" | "rows">, stops: readonly ColorStop[], out: Uint8ClampedArray, width: number): void {
  const height = out.length / 4 / width;
  const across = along(cols, width);
  const down = along(rows, height);
  /** The first stop that isn't below the last pixel's value. */
  let hi = 0;
  let at = 0;
  for (let y = 0; y < height; y++) {
    const above = down.before[y]! * cols;
    const below = down.after[y]! * cols;
    const ty = down.far[y]!;
    for (let x = 0; x < width; x++, at += 4) {
      const left = across.before[x]!;
      const right = across.after[x]!;
      const tx = across.far[x]!;
      let v = values[above + left]! * ((1 - tx) * (1 - ty)) + values[above + right]! * (tx * (1 - ty)) + values[below + left]! * ((1 - tx) * ty) + values[below + right]! * (tx * ty);
      if (!Number.isFinite(v)) {
        // One of the four is missing.
        v = bilinear(values, cols, rows, across.place[x]!, down.place[y]!);
        if (!Number.isFinite(v)) continue;
      }
      while (hi < stops.length && stops[hi]!.value < v) hi++;
      while (hi > 0 && stops[hi - 1]!.value >= v) hi--;
      const a = stops[Math.max(0, hi - 1)]!;
      const b = stops[Math.min(stops.length - 1, hi)]!;
      const f = b.value === a.value ? 0 : (v - a.value) / (b.value - a.value);
      const from = a.color;
      const to = b.color;
      out[at] = Math.round(from[0] + (to[0] - from[0]) * f);
      out[at + 1] = Math.round(from[1] + (to[1] - from[1]) * f);
      out[at + 2] = Math.round(from[2] + (to[2] - from[2]) * f);
      out[at + 3] = Math.round(from[3] + (to[3] - from[3]) * f);
    }
  }
}
