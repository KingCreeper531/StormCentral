/**
 * Helpers for products worked out from decoded sweeps (storm-relative
 * velocity, NROT, debris probability, max trails): a sweep's gates as
 * physical values, one sweep's gates looked up on another's grid (the
 * moments of a split cut come from two scans with their own radials), and
 * values encoded back into a sweep the map layer and the readout use like
 * any decoded one.
 */
import { levels } from "@/lib/stormy/kernels/levels";
import type { Sweep } from "./sweep";
import { azimuthIndex } from "./sweep";

const DEG = Math.PI / 180;

/** Where a sweep's gates are: everything but the data. */
export type Grid = Pick<Sweep, "lat" | "lon" | "heightM" | "time" | "elevation" | "nRadials" | "nGates" | "firstGateKm" | "gateKm" | "azStart" | "azWidth">;

/** How many gates a Stormy job gets at a time: few enough to stay in the processor's cache and to keep its memory small. */
export const BLOCK = 1 << 15;

/** What each level is worth times `k` (NaN: no data or a special level such as range folded). */
export function worth(s: Pick<Sweep, "table" | "special">, k = 1): Float32Array {
  const lut = Float32Array.from(s.table, (v) => v * k);
  for (const sp of s.special) if (sp.level < lut.length) lut[sp.level] = NaN;
  return lut;
}

/** Each gate's value times `k` (NaN: no data or a special level such as range folded). */
export function gateValues(s: Sweep, k = 1): Float32Array {
  const lut = worth(s, k);
  const out = new Float32Array(s.nRadials * s.nGates);
  for (let i = 0; i < out.length; i++) out[i] = lut[s.data[i]!]!;
  return out;
}

/** Each radial's centre azimuth, degrees. */
export function centres(s: Pick<Sweep, "nRadials" | "azStart" | "azWidth">): Float64Array {
  const c = new Float64Array(s.nRadials);
  for (let r = 0; r < s.nRadials; r++) c[r] = (s.azStart[r]! + s.azWidth[r]! / 2) % 360;
  return c;
}

/**
 * For every gate of `dst`, the gate of `src` under its centre: `radial[r]`
 * (−1: none) and `gate[g]` (−1: out of range), so a value is
 * `srcValues[radial[r] * src.nGates + gate[g]]`.
 */
export function alignTo(src: Grid, dst: Grid): { radial: Int32Array; gate: Int32Array } {
  const lut = azimuthIndex(src);
  const c = centres(dst);
  const radial = new Int32Array(dst.nRadials);
  for (let r = 0; r < dst.nRadials; r++) radial[r] = lut[Math.floor(c[r]! * 10) % 3600]!;
  const gate = new Int32Array(dst.nGates);
  for (let g = 0; g < dst.nGates; g++) {
    const km = dst.firstGateKm + g * dst.gateKm;
    const j = Math.round((km - src.firstGateKm) / src.gateKm);
    gate[g] = j >= 0 && j < src.nGates ? j : -1;
  }
  return { radial, gate };
}

/** Whether two sweeps have their gates in the same places. */
export const sameGates = (a: Grid, b: Grid) => a.nRadials === b.nRadials && a.nGates === b.nGates && a.firstGateKm === b.firstGateKm && a.gateKm === b.gateKm && a.azStart.every((x, i) => x === b.azStart[i]);

/** The gates that have one under them, when those follow each other without a jump (both sweeps have the same spacing). */
export function stretch(gate: Int32Array): { from: number; to: number; shift: number } | null {
  const from = gate.findIndex((j) => j >= 0);
  if (from < 0) return null;
  const to = gate.findLastIndex((j) => j >= 0) + 1;
  const shift = gate[from]! - from;
  for (let g = from; g < to; g++) if (gate[g] !== g + shift) return null;
  return { from, to, shift };
}

/** `src`'s values on `dst`'s gates (NaN where it has none). */
export function resample(values: Float32Array, src: Grid, dst: Grid): Float32Array {
  if (sameGates(src, dst)) return values;
  const { radial, gate } = alignTo(src, dst);
  const row = stretch(gate);
  const out = new Float32Array(dst.nRadials * dst.nGates).fill(NaN);
  for (let r = 0; r < dst.nRadials; r++) {
    const q = radial[r]!;
    if (q < 0) continue;
    const i = r * dst.nGates;
    const o = q * src.nGates;
    if (row) out.set(values.subarray(o + row.from + row.shift, o + row.to + row.shift), i + row.from);
    else for (let g = 0; g < dst.nGates; g++) if (gate[g]! >= 0) out[i + g] = values[o + gate[g]!]!;
  }
  return out;
}

/** `resample(gateValues(s, k), s, dst)`, without working out the gates in between. */
export function valuesOn(s: Sweep, dst: Grid, k = 1): Float32Array {
  if (sameGates(s, dst)) return gateValues(s, k);
  const lut = worth(s, k);
  const { radial, gate } = alignTo(s, dst);
  const row = stretch(gate);
  const out = new Float32Array(dst.nRadials * dst.nGates).fill(NaN);
  const { data, nGates } = s;
  for (let r = 0; r < dst.nRadials; r++) {
    const q = radial[r]!;
    if (q < 0) continue;
    const i = r * dst.nGates;
    const o = q * nGates;
    if (row) for (let g = row.from, j = o + g + row.shift; g < row.to; g++, j++) out[i + g] = lut[data[j]!]!;
    else for (let g = 0; g < dst.nGates; g++) if (gate[g]! >= 0) out[i + g] = lut[data[o + gate[g]!]!]!;
  }
  return out;
}

/**
 * Values (NaN: no data) as a sweep on `grid`: levels from 2 in `step`s up
 * from `lo` (0 is no data, 1 left for range folding as in Level II), values
 * past `hi` clamped to it. 8-bit levels when they fit, else 16-bit. The grid's
 * arrays are copied, so the new sweep can be handed to another thread alone.
 */
export function encodeSweep(grid: Grid, values: Float32Array, lo: number, hi: number, step: number, special: Sweep["special"] = []): Sweep {
  const top = 2 + Math.max(0, Math.round((hi - lo) / step));
  const data = top < 256 ? new Uint8Array(values.length) : new Uint16Array(values.length);
  levels.run((stormy) => {
    for (let i = 0; i < values.length; i += BLOCK) {
      const from = values.subarray(i, i + BLOCK);
      if (data instanceof Uint8Array) stormy.encode8(from, lo, step, top, data.subarray(i, i + BLOCK));
      else stormy.encode16(from, lo, step, top, data.subarray(i, i + BLOCK));
    }
  });
  const table = new Float32Array(top + 1).fill(NaN);
  for (let l = 2; l <= top; l++) table[l] = lo + (l - 2) * step;
  return {
    lat: grid.lat,
    lon: grid.lon,
    heightM: grid.heightM,
    time: grid.time,
    elevation: grid.elevation,
    nRadials: grid.nRadials,
    nGates: grid.nGates,
    firstGateKm: grid.firstGateKm,
    gateKm: grid.gateKm,
    azStart: grid.azStart.slice(),
    azWidth: grid.azWidth.slice(),
    data,
    table,
    special,
  };
}

/** A copy whose arrays can be moved to another thread while the original stays (cached). */
export function cloneSweep(s: Sweep): Sweep {
  return { ...s, data: s.data.slice(), table: s.table.slice(), azStart: s.azStart.slice(), azWidth: s.azWidth.slice(), ...(s.nyquist && { nyquist: s.nyquist.slice() }) };
}

/** Ground position (km east, km north of the radar) of radial `az` (deg) at slant range `km`. */
export function groundXY(az: number, km: number, elevDeg: number): [number, number] {
  const ground = km * Math.cos(elevDeg * DEG);
  return [ground * Math.sin(az * DEG), ground * Math.cos(az * DEG)];
}
