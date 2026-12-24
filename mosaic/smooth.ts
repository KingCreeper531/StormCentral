import { DIRECTIONS } from "./area";
import { PER_KM, QUARTERS } from "./rain";

/**
 * Weak and medium echo evened out over 2 km to each side. A single gate says little about rain that weak: it jumps by
 * 5 dB from one to the next. Storms stay as the radar saw them: near a core nothing is evened out, and echo only counts
 * for its neighbours when it's about as strong as they are, so hooks and sharp edges stay sharp.
 */
const REACH_KM = 2;
/** From the first strength on it's evened out less, from the second not at all, dBZ. Its own, and the strongest within reach. */
const OWN = [28, 38] as const;
const CORE = [38, 46] as const;
/** Echo that differs by more than this from the middle one doesn't count, dB. */
const ALIKE = 12;
/** Close to the radar a kilometre is many directions. */
const MOST_SIDE = 24;

const ramp = (v: number, [from, to]: readonly [number, number]) => (v <= from ? 1 : v >= to ? 0 : (to - v) / (to - from));

export function evenOut(dbz: Float32Array): Float32Array {
  const out = dbz.slice();
  const along = REACH_KM * PER_KM;
  const side = Int16Array.from({ length: QUARTERS }, (_, q) => Math.min(MOST_SIDE, Math.round(REACH_KM / ((((q + 0.5) / PER_KM) * 2 * Math.PI) / DIRECTIONS))));
  // The strongest within reach: along the beam first, then around.
  const row = new Float32Array(dbz.length).fill(-99);
  for (let d = 0; d < DIRECTIONS; d++) {
    const o = d * QUARTERS;
    for (let q = 0; q < QUARTERS; q++) {
      const v = dbz[o + q]!;
      if (v >= CORE[0]) for (let k = Math.max(0, q - along); k <= Math.min(QUARTERS - 1, q + along); k++) if (row[o + k]! < v) row[o + k] = v;
    }
  }
  const strongest = row.slice();
  for (let d = 0; d < DIRECTIONS; d++) {
    for (let q = 0; q < QUARTERS; q++) {
      const v = row[d * QUARTERS + q]!;
      if (v < CORE[0]) continue;
      for (let s = -side[q]!; s <= side[q]!; s++) {
        const i = ((d + s + DIRECTIONS) % DIRECTIONS) * QUARTERS + q;
        if (strongest[i]! < v) strongest[i] = v;
      }
    }
  }
  const step = 2;
  for (let d = 0; d < DIRECTIONS; d++) {
    for (let q = 0; q < QUARTERS; q++) {
      const i = d * QUARTERS + q;
      const v = dbz[i]!;
      if (!(v > -90)) continue;
      const w = Math.min(ramp(v, OWN), ramp(strongest[i]!, CORE));
      if (!w) continue;
      let sum = 0;
      let count = 0;
      const wide = side[q]!;
      const every = Math.max(1, Math.ceil(wide / 4));
      for (let s = -wide; s <= wide; s += every) {
        const o = ((d + s + DIRECTIONS) % DIRECTIONS) * QUARTERS;
        for (let k = Math.max(0, q - along); k <= Math.min(QUARTERS - 1, q + along); k += step) {
          const n = dbz[o + k]!;
          if (n > v - ALIKE && n < v + ALIKE) {
            sum += n;
            count++;
          }
        }
      }
      if (count) out[i] = v + w * (sum / count - v);
    }
  }
  return out;
}
