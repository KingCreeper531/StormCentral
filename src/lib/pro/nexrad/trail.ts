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
import { alignTo, encodeSweep, sameGates, stretch } from "./polar";
import type { Sweep } from "./sweep";

const bytesOf = (s: Sweep) => s.data.BYTES_PER_ELEMENT;

/** What each level a sweep's table has is worth: nothing where it means something else (range folded). */
function worth(s: Sweep): Float32Array {
  const v = s.table.slice(0, 256 ** bytesOf(s));
  for (const sp of s.special) if (sp.level < v.length) v[sp.level] = NaN;
  return v;
}

const upTo = (n: number) => Int32Array.from({ length: n }, (_, i) => i);

/**
 * The scans' levels as numbers that can be compared: two for each strength,
 * from the weakest up, the odd one of them for a value below 0 (a signed
 * value and its opposite are as strong). 0 is no value. `values` has what
 * each number stands for.
 */
function rank(sweeps: readonly Sweep[], signed: boolean) {
  const strength = (v: number) => (signed ? Math.abs(v) : v);
  const worths = sweeps.map(worth);
  // The scans of one product nearly always share a table.
  const again = worths.map((w, k) => k > 0 && bytesOf(sweeps[k]!) === bytesOf(sweeps[k - 1]!) && w.length === worths[k - 1]!.length && w.every((v, l) => Object.is(v, worths[k - 1]![l])));
  const all = new Set<number>();
  worths.forEach((w, k) => again[k] || w.forEach((v) => v === v && all.add(strength(v))));
  const strengths = Float32Array.from(all).sort();
  const place = new Map(Array.from(strengths, (v, i) => [v, i + 1]));
  const values = new Float32Array(2 * strengths.length + 2).fill(NaN);
  const Numbers = values.length > 65536 ? Uint32Array : Uint16Array;
  const numbers: (Uint16Array | Uint32Array)[] = [];
  worths.forEach((w, k) => {
    if (again[k]) return numbers.push(numbers[k - 1]!);
    // Room for every level there could be: some files have levels their table doesn't.
    const of = new Numbers(256 ** bytesOf(sweeps[k]!));
    w.forEach((v, l) => {
      if (v !== v) return;
      of[l] = 2 * place.get(strength(v))! + (v < 0 ? 1 : 0);
      values[of[l]!] = v;
    });
    numbers.push(of);
  });
  return { numbers, values, Numbers };
}

/** Each volume's trail so far, oldest first (see the top of this file). */
export function maxTrails(sweeps: readonly Sweep[], signed: boolean): Sweep[] {
  const grid = sweeps[0];
  if (!grid) return [];
  const step = grid.table[3]! - grid.table[2]! || 1;
  const { nRadials, nGates } = grid;
  const { numbers, values, Numbers } = rank(sweeps, signed);
  const best = new Numbers(nRadials * nGates);
  return sweeps.map((s, k) => {
    const { radial, gate } = sameGates(s, grid) ? { radial: upTo(nRadials), gate: upTo(nGates) } : alignTo(s, grid);
    const row = stretch(gate);
    const of = numbers[k]!;
    const { data } = s;
    for (let r = 0; r < nRadials; r++) {
      if (radial[r]! < 0) continue;
      const o = r * nGates;
      const from = radial[r]! * s.nGates;
      if (row) {
        for (let i = o + row.from, j = from + row.from + row.shift, end = o + row.to; i < end; i++, j++) {
          const n = of[data[j]!]!;
          if (n >> 1 > best[i]! >> 1) best[i] = n;
        }
        continue;
      }
      for (let g = 0; g < nGates; g++) {
        const n = gate[g]! < 0 ? 0 : of[data[from + gate[g]!]!]!;
        if (n >> 1 > best[o + g]! >> 1) best[o + g] = n;
      }
    }
    const used = new Uint8Array(values.length);
    for (let i = 0; i < best.length; i++) used[best[i]!] = 1;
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
