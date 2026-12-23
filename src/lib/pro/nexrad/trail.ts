/**
 * Max value trails: a running per-gate maximum over the volumes of a loop,
 * so a rotation or a hail core leaves a track behind it. Volume k shows the
 * maximum of volumes 1…k. Signed products (velocity, storm-relative
 * velocity, NROT) keep the value of largest magnitude, with its sign, so
 * inbound and anticyclonic extremes stay visible too.
 *
 * Every volume is looked up on the first one's gates (radials start at
 * different azimuths from one scan to the next), and the result is encoded
 * on the product's own value step.
 */
import { alignTo, encodeSweep } from "./polar";
import type { Sweep } from "./sweep";

/** What each level of a sweep is worth: nothing past its table, or where it means something else (range folded). */
function worth(s: Sweep): Float32Array {
  const v = new Float32Array(s.data.BYTES_PER_ELEMENT > 1 ? 65536 : 256).fill(NaN);
  v.set(s.table.subarray(0, v.length));
  for (const sp of s.special) v[sp.level] = NaN;
  return v;
}

/** Whether two sweeps have their gates in the same places. */
const sameGates = (a: Sweep, b: Sweep) => a === b || (a.nRadials === b.nRadials && a.nGates === b.nGates && a.firstGateKm === b.firstGateKm && a.gateKm === b.gateKm && a.azStart.every((x, i) => x === b.azStart[i]));
const upTo = (n: number) => Int32Array.from({ length: n }, (_, i) => i);

/**
 * Each volume's trail so far, oldest first (see the top of this file).
 *
 * The values themselves are never compared: every value a level can stand for
 * gets a number, from the weakest to the strongest, and the trail is made of
 * those. That turns each step into looking up a small table.
 */
export function maxTrails(sweeps: readonly Sweep[], signed: boolean): Sweep[] {
  const grid = sweeps[0];
  if (!grid) return [];
  const step = grid.table[3]! - grid.table[2]! || 1;
  const worths = sweeps.map(worth);
  // The scans of one product nearly always share a table.
  const tables = worths.filter((w, i) => worths.findIndex((x) => x.length === w.length && x.every((v, l) => Object.is(v, w[l]))) === i);
  const strength = (v: number) => (signed ? Math.abs(v) : v);
  const strengths = Float32Array.from(new Set(tables.flatMap((t) => [...t].filter((v) => v === v).map(strength)))).sort();
  // Number 0 is no value; a signed value and its opposite are as strong, and get two numbers in a row.
  const rank = new Map(Array.from(strengths, (v, i) => [v, i + 1]));
  const number = (v: number) => (v === v ? 2 * rank.get(strength(v))! + (v < 0 ? 1 : 0) : 0);
  const values = new Float32Array(2 * strengths.length + 2).fill(NaN);
  const numbers = worths.map((w) => Uint32Array.from(w, number));
  numbers.forEach((n, i) => n.forEach((k, l) => (values[k] = worths[i]![l]!)));
  values[0] = NaN;

  const { nRadials, nGates } = grid;
  const best = values.length > 65536 ? new Uint32Array(nRadials * nGates) : new Uint16Array(nRadials * nGates);
  return sweeps.map((s, k) => {
    const { radial, gate } = sameGates(s, grid) ? { radial: upTo(nRadials), gate: upTo(nGates) } : alignTo(s, grid);
    const of = numbers[k]!;
    const { data } = s;
    const used = new Uint8Array(values.length);
    for (let r = 0; r < nRadials; r++) {
      const from = radial[r]! * s.nGates;
      for (let g = 0, i = r * nGates; g < nGates; g++, i++) {
        const n = from < 0 || gate[g]! < 0 ? 0 : of[data[from + gate[g]!]!]!;
        const b = best[i]!;
        const m = n >> 1 > b >> 1 ? n : b;
        best[i] = m;
        used[m] = 1;
      }
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (let n = 1; n < used.length; n++) {
      if (!used[n]) continue;
      lo = Math.min(lo, values[n]!);
      hi = Math.max(hi, values[n]!);
    }
    if (!(lo <= hi)) lo = hi = 0;
    // The level for each number, then for each gate.
    const levels = encodeSweep({ ...grid, time: s.time }, values, Math.floor(lo / step) * step, hi, step);
    const out = levels.data instanceof Uint8Array ? new Uint8Array(best.length) : new Uint16Array(best.length);
    for (let i = 0; i < out.length; i++) out[i] = levels.data[best[i]!]!;
    return { ...levels, data: out };
  });
}
