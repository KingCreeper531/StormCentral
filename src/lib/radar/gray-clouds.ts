/**
 * NASA's infrared pictures in gray: the colder a cloud's top and so the higher, the whiter. NASA paints the cold tops blue,
 * green, yellow and red, close to a radar's colors, and beside a radar, or where none looks, that would pass for rain.
 * The temperatures come from NASA's own color table (Clean_Longwave_Infrared_Window_Band). Its colors are one each, but
 * a tile's pixels are partly mixed from neighbors, so each gets the temperature of the nearest color. Checked against the
 * satellite's own file (GOES-19, 2026-12-28 22:00 UTC, seven tiles at zoom 4 to 6): half the pixels are within 0.2 to 1.2 °C.
 */

/** NASA's table in °C and red, green, blue: straight lines between these, but none across a `null`. */
const COLORS: readonly (readonly [number, number, number, number] | null)[] = [
  [-91.1, 127, 0, 127], [-81.1, 255, 127, 203], null,
  [-70.1, 26, 0, 0], [-61.1, 255, 0, 0], [-51.1, 255, 255, 0], [-41.1, 0, 255, 0], [-30.1, 0, 0, 115], [-29.1, 0, 13, 122], [-19.6, 0, 255, 255],
];
/** Two stretches of it are gray: from the ground up to -19 °C, and once more for the coldest tops of storms. */
const COLD_GRAY: readonly (readonly [number, number])[] = [[-92.1, 255], [-80.1, 230], [-79.1, 204], [-78.1, 177], [-77.1, 155], [-74.1, 76], [-73.1, 54], [-72.1, 27], [-71.1, 5]];
const warmGray = (g: number) => 56.9 - ((g - 1) * 76) / 196;
/** A gray spot is that cold only where the colors around it are nearly as cold. */
const COLD_EDGE = -50;
/** One pixel this far (°C) from all around it is a mixed color read wrong. */
const ODD = 25;

function coldGray(g: number): number {
  for (let i = 1; i < COLD_GRAY.length; i++) {
    const [t0, g0] = COLD_GRAY[i - 1]!;
    const [t1, g1] = COLD_GRAY[i]!;
    if (g >= g1) return t0 + ((g0 - g) / (g0 - g1)) * (t1 - t0);
  }
  return -71.1;
}

/** The temperature of the nearest color in the table. */
export function colorTemp(r: number, g: number, b: number): number {
  let best = Infinity;
  let temp = 0;
  // The purple of the very coldest tops: other grayish mixtures lie near it as well.
  const purple = r > g + 60 && b > g + 40;
  for (let i = purple ? 1 : 4; i < COLORS.length; i++) {
    const p = COLORS[i - 1];
    const q = COLORS[i];
    if (!p || !q) continue;
    const [dr, dg, db] = [q[1] - p[1], q[2] - p[2], q[3] - p[3]];
    const at = Math.max(0, Math.min(1, ((r - p[1]) * dr + (g - p[2]) * dg + (b - p[3]) * db) / (dr * dr + dg * dg + db * db)));
    const d = (r - p[1] - at * dr) ** 2 + (g - p[2] - at * dg) ** 2 + (b - p[3] - at * db) ** 2;
    if (d < best) {
      best = d;
      temp = p[0] + at * (q[0] - p[0]);
    }
  }
  return temp;
}

/** 75 °C below zero and colder is white; warm ground is a dark gray. */
export const grayOf = (temp: number) => Math.max(30, Math.min(255, Math.round(100 - 2.07 * temp)));

/** What was looked up before: the same colors come back on every tile. */
const known = new Map<number, number>();
const MAX_KNOWN = 60_000;

const NOTHING = 999;

/** The temperature of each pixel of such a picture, `NOTHING` where it's see-through. */
export function cloudTemps(rgba: Uint8ClampedArray, w: number): Float32Array {
  const n = rgba.length >> 2;
  const temps = new Float32Array(n);
  /** 1: gray, still to be judged by what is around it. */
  const gray = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const [r, g, b] = [rgba[4 * i]!, rgba[4 * i + 1]!, rgba[4 * i + 2]!];
    if (!rgba[4 * i + 3]) temps[i] = NOTHING;
    else if (Math.max(r, g, b) - Math.min(r, g, b) <= 3) {
      gray[i] = 1;
      temps[i] = warmGray(g);
    } else {
      const key = (r << 16) | (g << 8) | b;
      let t = known.get(key);
      if (t === undefined) {
        t = colorTemp(r, g, b);
        if (known.size >= MAX_KNOWN) known.clear();
        known.set(key, t);
      }
      temps[i] = t;
    }
  }
  const next = (i: number, f: (j: number) => void) => {
    const x = i % w;
    if (x > 0) f(i - 1);
    if (x < w - 1) f(i + 1);
    if (i >= w) f(i - w);
    if (i < n - w) f(i + w);
  };
  // Each gray spot as a whole: what stands around it says which of the two grays it is.
  const spot: number[] = [];
  for (let s = 0; s < n; s++) {
    if (gray[s] !== 1) continue;
    spot.length = 0;
    spot.push(s);
    gray[s] = 2;
    let sum = 0;
    let edge = 0;
    const look = (j: number) => {
      if (gray[j] === 1) {
        gray[j] = 2;
        spot.push(j);
      } else if (!gray[j] && temps[j] !== NOTHING) {
        sum += temps[j]!;
        edge++;
      }
    };
    for (let k = 0; k < spot.length; k++) next(spot[k]!, look);
    if (edge && sum / edge < COLD_EDGE) for (const i of spot) temps[i] = coldGray(rgba[4 * i + 1]!);
  }
  // Single pixels read wrong.
  const around: number[] = [];
  const add = (j: number) => temps[j] !== NOTHING && around.push(temps[j]!);
  for (let i = 0; i < n; i++) {
    const t = temps[i]!;
    if (t === NOTHING) continue;
    around.length = 0;
    next(i, add);
    if (around.length > 1 && around.every((a) => Math.abs(a - t) > ODD)) temps[i] = around.sort((a, b) => a - b)[around.length >> 1]!;
  }
  return temps;
}

/** Repaints such a picture in place. How see-through each pixel is stays. */
export function grayClouds(rgba: Uint8ClampedArray, w: number) {
  const temps = cloudTemps(rgba, w);
  for (let i = 0; i < temps.length; i++) if (temps[i] !== NOTHING) rgba[4 * i] = rgba[4 * i + 1] = rgba[4 * i + 2] = grayOf(temps[i]!);
}
