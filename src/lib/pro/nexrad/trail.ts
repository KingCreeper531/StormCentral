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
 *
 * The values themselves are never compared. Where every scan has the same
 * evenly spaced levels, those are compared directly; elsewhere (unfolded
 * wind, for one, whose scans each have their own) each level gets a number
 * first. kernels/trail.stormy does both. Without WebAssembly the second way
 * is quicker in TypeScript.
 */
import { trail } from "@/lib/stormy/kernels/trail";
import { alignTo, encodeSweep, sameGates, stretch } from "./polar";
import type { Sweep } from "./sweep";

const bytesOf = (s: Sweep) => s.data.BYTES_PER_ELEMENT;
const stepOf = (s: Sweep) => s.table[3]! - s.table[2]! || 1;

/** What each level a sweep's table has is worth: nothing where it means something else (range folded). */
function worth(s: Sweep): Float32Array {
  const v = s.table.slice(0, 256 ** bytesOf(s));
  for (const sp of s.special) if (sp.level < v.length) v[sp.level] = NaN;
  return v;
}

const sameValues = (a: Float32Array, b: Float32Array) => a.length === b.length && a.every((v, l) => Object.is(v, b[l]));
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
  const again = worths.map((w, k) => k > 0 && bytesOf(sweeps[k]!) === bytesOf(sweeps[k - 1]!) && sameValues(w, worths[k - 1]!));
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

/** Which radial of a scan lies under each of the trail's, and which gates (`row`: when those follow each other without a jump). */
function under(s: Sweep, grid: Sweep) {
  const { nRadials, nGates } = grid;
  if (sameGates(s, grid)) return { radial: upTo(nRadials), gate: upTo(nGates), row: { from: 0, to: nGates, shift: 0 } };
  const { radial, gate } = alignTo(s, grid);
  // None in reach at all is a stretch too.
  return { radial, gate, row: gate.every((j) => j < 0) ? { from: 0, to: 0, shift: 0 } : stretch(gate) };
}

/** A trail with values from `lo` to `hi`: `levels` has the level for each of `values`, and the gates are still to come. */
function encode(grid: Sweep, time: number, values: Float32Array, lo: number, hi: number) {
  const step = stepOf(grid);
  const { data: levels, ...sweep } = encodeSweep({ ...grid, time }, values, Math.floor(lo / step) * step, hi, step);
  const n = grid.nRadials * grid.nGates;
  return { sweep, levels, data: levels instanceof Uint8Array ? new Uint8Array(n) : new Uint16Array(n) };
}

/**
 * How the scans' levels compare, when that can be told from the levels alone:
 * all of them in one byte, with the same values in even steps from `low` to
 * `high`. For a signed product, `middle` is twice the level that stands for 0
 * (no level may do so exactly), and a level farther from it has to be stronger.
 */
function evenly(sweeps: readonly Sweep[], signed: boolean) {
  const first = sweeps[0]!;
  const values = worth(first);
  if (bytesOf(first) > 1 || !sweeps.every((s) => s === first || (bytesOf(s) === 1 && sameValues(worth(s), values)))) return null;
  const low = values.findIndex((v) => v === v);
  const high = values.findLastIndex((v) => v === v);
  // Level 0 is the trail's own for "nothing yet".
  if (low < 1) return null;
  const step = stepOf(first);
  for (let l = low + 1; l <= high; l++) if (!(Math.abs(values[l]! - values[l - 1]! - step) < step / 100)) return null;
  if (!signed) return { values, low, high, middle: 0 };
  const middle = Math.round(2 * (low - values[low]! / step));
  const far = (l: number) => Math.abs(2 * l - middle);
  const strength = (l: number) => Math.abs(values[l]!);
  const order = Array.from({ length: high - low + 1 }, (_, i) => low + i).sort((a, b) => far(a) - far(b));
  for (let i = 1; i < order.length; i++) {
    const [a, b] = [order[i - 1]!, order[i]!];
    if (far(a) === far(b) ? strength(a) !== strength(b) : !(strength(b) > strength(a))) return null;
  }
  return { values, low, high, middle };
}

/** Each volume's trail so far, oldest first (see the top of this file). */
export function maxTrails(sweeps: readonly Sweep[], signed: boolean): Sweep[] {
  const grid = sweeps[0];
  if (!grid) return [];
  const { nRadials: rows, nGates: cols } = grid;
  const places = sweeps.map((s) => under(s, grid));
  const inRows = places.every((p) => p.row);
  const even = inRows ? evenly(sweeps, signed) : null;
  if (even) {
    const { values, low, high, middle } = even;
    return trail.run((stormy) => {
      const held = stormy.room(Uint8Array, rows * cols);
      return sweeps.map((s, k) => {
        const { radial, row } = places[k]!;
        const [lo, hi] = stormy.add({ data: s.data as Uint8Array, rows: s.nRadials, cols: s.nGates }, radial, row!.from, row!.to, row!.shift, signed, middle, low, high, { data: held, rows, cols });
        const { sweep, levels, data } = encode(grid, s.time, values, hi ? values[lo]! : 0, hi ? values[hi]! : 0);
        const down = hi ? lo - levels[lo]! : 0;
        // Halfway between two levels, rounding can take neighbors different ways.
        if (data instanceof Uint8Array && levels.subarray(lo, hi + 1).every((l, i) => l === lo + i - down)) stormy.move(held, down, data);
        else {
          // `array` is a new view each time it's read, so it's read once and not for every gate.
          const best = held.array;
          for (let i = 0; i < data.length; i++) data[i] = levels[best[i]!]!;
        }
        return { ...sweep, data };
      });
    });
  }

  const { numbers, values, Numbers } = rank(sweeps, signed);
  /** The lowest and highest value of these numbers, 0 and 0 without any. */
  const span = (used: readonly number[]): [number, number] => {
    const lo = used.reduce((a, n) => Math.min(a, values[n]!), Infinity);
    return used.length ? [lo, used.reduce((a, n) => Math.max(a, values[n]!), -Infinity)] : [0, 0];
  };
  if (inRows && Numbers === Uint16Array && trail.engine() === "wasm")
    return trail.run((stormy) => {
      const held = stormy.room(Uint16Array, rows * cols);
      const best = { data: held, rows, cols };
      return sweeps.map((s, k) => {
        const { radial, row } = places[k]!;
        const { from, to, shift } = row!;
        const of = numbers[k] as Uint16Array;
        if (s.data instanceof Uint8Array) stormy.rank8({ data: s.data, rows: s.nRadials, cols: s.nGates }, of, radial, from, to, shift, best);
        else stormy.rank16({ data: s.data, rows: s.nRadials, cols: s.nGates }, of, radial, from, to, shift, best);
        const { sweep, levels, data } = encode(grid, s.time, values, ...span(stormy.ends(best).filter((n) => n > 0 && n < values.length)));
        if (data instanceof Uint8Array) stormy.write8(held, levels as Uint8Array, data);
        else stormy.write16(held, levels as Uint16Array, data);
        return { ...sweep, data };
      });
    });

  const best = new Numbers(rows * cols);
  return sweeps.map((s, k) => {
    const { radial, gate, row } = places[k]!;
    const of = numbers[k]!;
    const { data: now } = s;
    for (let r = 0; r < rows; r++) {
      if (radial[r]! < 0) continue;
      const o = r * cols;
      const from = radial[r]! * s.nGates;
      if (row) {
        for (let i = o + row.from, j = from + row.from + row.shift, end = o + row.to; i < end; i++, j++) {
          const n = of[now[j]!]!;
          if (n >> 1 > best[i]! >> 1) best[i] = n;
        }
        continue;
      }
      for (let g = 0; g < cols; g++) {
        const n = gate[g]! < 0 ? 0 : of[now[from + gate[g]!]!]!;
        if (n >> 1 > best[o + g]! >> 1) best[o + g] = n;
      }
    }
    const there = new Uint8Array(values.length);
    for (let i = 0; i < best.length; i++) there[best[i]!] = 1;
    const used: number[] = [];
    there.forEach((yes, n) => yes && n && used.push(n));
    const { sweep, levels, data } = encode(grid, s.time, values, ...span(used));
    for (let i = 0; i < data.length; i++) data[i] = levels[best[i]!]!;
    return { ...sweep, data };
  });
}
