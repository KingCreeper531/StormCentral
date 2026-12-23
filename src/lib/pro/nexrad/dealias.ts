/**
 * Velocity dealiasing for Level II sweeps. A Doppler radar measures radial
 * velocity only modulo twice the Nyquist velocity Vn: a gate moving at v
 * shows as v − 2nVn for whichever whole n brings it inside ±Vn, so a strong
 * inbound wind can show as a band of outbound colour. This puts the folds
 * back, in the decode worker, before the sweep is coloured:
 *
 *  1. Regions. Neighbouring gates (along the radial, and across to the next
 *     radial by azimuth, through 0°/360°) whose raw values differ by under
 *     0.4 Vn are joined, so each region is one fold throughout.
 *  2. Region folds. From a seed per connected area (its largest region with a
 *     mean near zero), each region gets the fold that best matches the
 *     regions already done along their shared boundary, longest boundaries
 *     first. A region whose best match is still poor (over 0.7 Vn off on
 *     average) is ambiguous and keeps its raw values.
 *  3. Anchoring. A VAD-style fit (a + b cos az + c sin az) per range band
 *     gives the environmental wind; its constant term is near zero for real
 *     winds, so an area whose fit has |a| over Vn is a whole fold off and is
 *     shifted. Areas too small or too one-sided for a fit of their own are
 *     compared with the fit of the rest.
 *  4. Streaks. A gate over Vn from the median of its neighbourhood (3 radials
 *     × 5 gates) is unfolded towards it, when a whole fold brings it within
 *     0.5 Vn.
 *
 * Missing and range-folded gates stay as they are and only break continuity;
 * each radial unfolds with its own Nyquist velocity. Nothing is filled in or
 * smoothed: every gate keeps its measured value plus a whole number of folds.
 * The result is re-encoded on the sweep's own value scale, on 16-bit levels
 * when the unfolded values reach past the 8-bit ones.
 *
 * The four steps are written in Stormy: `stormy/kernels/dealias.stormy`.
 */
import { dealias, type Dealias } from "@/lib/stormy/kernels/dealias";
import type { Input } from "@/lib/stormy/runtime";
import type { Sweep } from "./sweep";

/**
 * Each radial's neighbour clockwise (-1 across a gap), from the radials'
 * centre azimuths: radials can start anywhere and wrap through north, and a
 * sweep still being scanned has a gap.
 */
export function clockwise(s: Pick<Sweep, "nRadials" | "azStart" | "azWidth">): { next: Int32Array; prev: Int32Array; centre: Float64Array } {
  const n = s.nRadials;
  const centre = new Float64Array(n);
  for (let r = 0; r < n; r++) centre[r] = (s.azStart[r]! + s.azWidth[r]! / 2) % 360;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => centre[a]! - centre[b]!);
  const next = new Int32Array(n).fill(-1);
  const prev = new Int32Array(n).fill(-1);
  for (let k = 0; n > 1 && k < n; k++) {
    const a = order[k]!;
    const b = order[(k + 1) % n]!;
    const gap = (centre[b]! - centre[a]! + 360) % 360;
    if (gap <= 1.5 * Math.max(s.azWidth[a]!, s.azWidth[b]!)) {
      next[a] = b;
      prev[b] = a;
    }
  }
  return { next, prev, centre };
}

/** Works the folds out within a Stormy job, from the sweep's levels on 16 bits into `out`. */
function findFolds(stormy: Dealias, s: Sweep, nyquist: Float32Array, levels: Input<Uint16Array>, out: Input<Int8Array>) {
  const { next, prev, centre } = clockwise(s);
  // What each level stands for (NaN: no data, range folded).
  const values = Float32Array.from(s.table);
  for (const sp of s.special) if (sp.level < values.length) values[sp.level] = NaN;
  stormy.folds({ data: levels, radials: s.nRadials, gates: s.nGates, next, prev }, values, nyquist, centre, s.firstGateKm, s.gateKm, out);
}

/** The sweep's Nyquist velocities; null when it doesn't carry them (Level III, other moments). */
const nyquistOf = ({ nyquist, nRadials, nGates }: Sweep) => (nyquist && nyquist.length === nRadials && nRadials && nGates ? nyquist : null);

/** Each gate's fold count n (the unfolded value is v + 2n·Vn), or null for a sweep without Nyquist velocities. */
export function velocityFolds(s: Sweep): Int8Array | null {
  const nyquist = nyquistOf(s);
  if (!nyquist) return null;
  const folds = new Int8Array(s.nRadials * s.nGates);
  dealias.run((stormy) => findFolds(stormy, s, nyquist, new Uint16Array(s.data), folds));
  return folds;
}

/**
 * The sweep with its velocities unfolded (see the top of this file). Sweeps
 * without Nyquist velocities, or with nothing folded, come back as they are.
 */
export function dealiasSweep(s: Sweep): Sweep {
  const { table, nRadials: rows, nGates: cols } = s;
  const nyquist = nyquistOf(s);
  // The value scale is linear from level 2 (Level II's: 0 below threshold, 1 range folded).
  const step = table[3]! - table[2]!;
  if (!nyquist || !(step > 0)) return s;
  // Levels after unfolding: 2nVn in level steps (rounded: under half a step off, finer than the data).
  const per = Float64Array.from(nyquist, (vn) => (2 * vn) / step);
  const done = dealias.run((stormy) => {
    const levels = stormy.hold(new Uint16Array(s.data));
    const folds = stormy.hold(new Int8Array(rows * cols));
    findFolds(stormy, s, nyquist, levels, folds);
    const [any, lo, hi] = stormy.reach({ data: levels, rows, cols }, { data: folds, rows, cols }, per);
    const fits = lo >= 2 && hi < table.length;
    // Past the original levels: 16-bit levels, moved up so the lowest is 2, on the same scale extended.
    const up = fits ? 0 : 2 - Math.min(2, lo);
    if (!any || hi + up > 65535) return null;
    const data = new Uint16Array(rows * cols);
    stormy.write({ data: levels, rows, cols }, { data: folds, rows, cols }, per, up, data);
    return { data, fits, up, hi };
  });
  if (!done) return s;
  if (done.fits) return { ...s, data: s.data instanceof Uint8Array ? new Uint8Array(done.data) : done.data };
  const longer = new Float32Array(Math.max(table.length, done.hi + done.up + 1)).fill(NaN);
  for (let l = 2; l < longer.length; l++) longer[l] = table[2]! + (l - done.up - 2) * step;
  return { ...s, data: done.data, table: longer };
}
