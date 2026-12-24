/** Values that a run has only every third or sixth hour, on every hour. */
import type { Series } from "../src/lib/api/forecast-shape";
import type { Steps } from "./store";

export const HOUR = 3600;

/** The value at each time (epoch seconds), on a smooth curve through the steps for temperatures, or straight between them. */
export function onHours(steps: Steps | undefined, began: number, time: readonly number[], smooth = false): Series {
  const at = steps ? [...steps].map(([h, v]) => [began + h * HOUR, v] as const).sort((a, b) => a[0] - b[0]) : [];
  let k = 0;
  return time.map((t) => {
    while (k + 1 < at.length && at[k + 1]![0] <= t) k++;
    const a = at[k];
    if (!a || a[0] > t) return null;
    if (a[0] === t) return a[1];
    const b = at[k + 1];
    // Between steps more than six hours apart, something is missing.
    if (!b || b[0] - a[0] > 6 * HOUR) return null;
    const size = b[0] - a[0];
    const x = (t - a[0]) / size;
    if (!smooth) return a[1] + (b[1] - a[1]) * x;
    // The slope at a step goes by the steps on either side of it.
    const slope = (i: number) => {
      const p = at[i - 1] ?? at[i]!;
      const q = at[i + 1] ?? at[i]!;
      const [d0, d1] = [at[i]![0] - p[0], q[0] - at[i]![0]];
      if (!d0 || !d1) return d0 + d1 ? (q[1] - p[1]) / (d0 + d1) : 0;
      return (((at[i]![1] - p[1]) / d0) * d1 + ((q[1] - at[i]![1]) / d1) * d0) / (d0 + d1);
    };
    const [m0, m1] = [slope(k) * size, slope(k + 1) * size];
    const x2 = x * x;
    const x3 = x2 * x;
    return (2 * x3 - 3 * x2 + 1) * a[1] + (x3 - 2 * x2 + x) * m0 + (3 * x2 - 2 * x3) * b[1] + (x3 - x2) * m1;
  });
}

/** An amount for each hour that ends: its own where the run has all six of a six-hour total, an even share of the total after that. */
export function amounts(one: Steps | undefined, six: Steps | undefined, began: number, time: readonly number[]): Series {
  const first = began / HOUR;
  return time.map((t) => {
    const h = t / HOUR - first;
    // Totals end at 0, 6, 12 and 18 UTC.
    const end = h + ((6 - ((t / HOUR) % 6)) % 6);
    const own = Array.from({ length: 6 }, (_, j) => one?.get(end - j));
    if (h > 0 && own.every((v, j) => v != null || end - j < 1)) return one!.get(h) ?? null;
    const total = six?.get(end);
    return h > 0 && total != null ? total / 6 : (one?.get(h) ?? null);
  });
}

/** A chance (%) for each hour that ends: its own, or that of the six hours it's in. */
export function chances(one: Steps | undefined, six: Steps | undefined, began: number, time: readonly number[]): Series {
  const first = began / HOUR;
  return time.map((t) => {
    const h = t / HOUR - first;
    if (h <= 0) return null;
    return one?.get(h) ?? six?.get(h + ((6 - ((t / HOUR) % 6)) % 6)) ?? null;
  });
}
