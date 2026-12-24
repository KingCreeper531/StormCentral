import type { Level3Product } from "@/lib/pro/nexrad/level3";
import { azimuthIndex } from "@/lib/pro/nexrad/sweep";

const BIOLOGICAL = 10, CLUTTER = 20, BIG_DROPS = 80, UNKNOWN = 140;
/** Around a gate: 5 radials to the sides, 9 gates along (2.25 km). */
const SIDE = 2, ALONG = 4;

/** Sums over the window, around the circle. */
function sums(v: Int8Array | Uint8Array, nR: number, nG: number): Int16Array {
  const row = new Int16Array(nR * nG), out = new Int16Array(nR * nG);
  for (let r = 0; r < nR; r++) {
    let s = 0;
    const o = r * nG;
    for (let g = -ALONG; g < nG; g++) {
      if (g + ALONG < nG) s += v[o + g + ALONG]!;
      if (g - ALONG - 1 >= 0) s -= v[o + g - ALONG - 1]!;
      if (g >= 0) row[o + g] = s;
    }
  }
  for (let r = 0; r < nR; r++)
    for (let k = -SIDE; k <= SIDE; k++) {
      const q = ((r + k + nR) % nR) * nG, o = r * nG;
      for (let g = 0; g < nG; g++) out[o + g]! += row[q + g]!;
    }
  return out;
}

/**
 * Which gates of a lowest tilt are weather (1) and which aren't (0: birds, insects, ground clutter).
 * `h`: the hydrometeor classes of the same scan (N0H), `e`: the storms' tops (EET), up to a volume old.
 *  - most classes in the window are weather (birds are often taken for big drops, so those count against it): weather;
 *  - the top is over 18 kft: weather, whatever the class (a tornado's debris counts as biological);
 *  - big drops count as weather where the top is over 10 kft;
 *  - past the classes' 300 km only with a top over 10 kft;
 *  - a gate nearly alone in its window goes.
 */
export function clean(b: Level3Product, h: Level3Product, e: Level3Product | null): Uint8Array {
  const nR = h.nRadials, nG = h.nGates, R = b.nRadials, G = b.nGates;
  const good = new Int8Array(nR * nG), sure = new Int8Array(nR * nG);
  for (let i = 0; i < good.length; i++) {
    const k = h.data[i]!;
    good[i] = k >= 30 && k < UNKNOWN ? 1 : k === BIOLOGICAL || k === CLUTTER ? -1 : 0;
    sure[i] = k === BIG_DROPS ? -1 : good[i]!;
  }
  const a = sums(good, nR, nG), s = sums(sure, nR, nG);
  const lut = azimuthIndex(h), top = e && azimuthIndex(e), keep = new Uint8Array(R * G);
  for (let r = 0; r < R; r++) {
    const bin = Math.floor((b.azStart[r]! + b.azWidth[r]! / 2) * 10) % 3600, q = lut[bin]!, qe = top ? top[bin]! : -1, o = r * G;
    for (let g = 0; g < G; g++) {
      if (b.data[o + g]! < 2) continue;
      const eg = (g / 4) | 0, t = qe >= 0 && eg < e!.nGates ? e!.table[e!.data[qe * e!.nGates + eg]!]! : NaN, kft = Number.isNaN(t) ? 0 : t;
      const i = q * nG + g, inside = q >= 0 && g < nG;
      keep[o + g] = kft >= 18 || (inside ? s[i]! > 0 || (a[i]! > 0 && kft >= 10) : kft >= 10) ? 1 : 0;
    }
  }
  const n = sums(keep, R, G);
  for (let i = 0; i < keep.length; i++) if (n[i]! < 9) keep[i] = 0;
  return keep;
}
