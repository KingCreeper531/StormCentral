/**
 * Velocity dealiasing for Level II sweeps. A Doppler radar measures radial
 * velocity only modulo twice the Nyquist velocity Vn: a gate moving at v
 * shows as v − 2nVn for whichever whole n brings it inside ±Vn, so a strong
 * inbound wind can show as a band of outbound colour. This puts the folds
 * back, in the decode worker, before the sweep is coloured. All tilts of a
 * volume are unfolded together (`unfoldVolume`):
 *
 *  1. Mean wind. A uniform wind for every km of height, from all beams of all
 *     tilts. It's found from the raw values: a fold is one full turn of the
 *     phase the radar measures, so a wind can be compared with folded gates
 *     without knowing their folds. Every gate gets the fold nearest to it,
 *     except the ground's: a small echo of its own that mostly stands still (a
 *     hill, towers, a wind farm) keeps its raw values.
 *  2. Regions. Neighbouring gates (along the radial, and across to the next
 *     radial by azimuth, through 0°/360°) whose raw values differ by under
 *     0.4 Vn are joined, unless that fold changes between them. All regions of
 *     all tilts get their folds at once: those with the shortest walls between
 *     regions, the least difference from the tilt below at the same place, and
 *     (weakly) from the mean wind. That's a minimum cut, so the best answer
 *     doesn't depend on where it starts.
 *  3. Once more, with regions that also break where the tilts above and below
 *     have another fold.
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
 * One tilt alone (`unfoldSweep`, for a velocity picture) goes the same way,
 * with less to go by. In a tornado the wind can change by almost two Vn from
 * one gate to the next, which looks like no change at all, and through that
 * hole a folded area counts as part of its surroundings. In a volume, step 3
 * mends that. In one tilt, every gate near a jump that's left becomes a region
 * of its own for another round, only there and with a limit on the work. It
 * also prefers slower winds a little. When many gates are far from the wind it
 * found, it looks for another one that fits, and takes it if that's clearly
 * better: with echo on one side only, a wind and its mirror can look the same.
 * Around a hurricane neither fits, and it stays. The weather service unfolds
 * the same tilt with a forecast at hand; once that's there, its folds count
 * (`guidedSweep`).
 *
 * `dealiasSweep` is an older, quicker way for one sweep: it spreads the folds
 * from the largest region of each connected area over the longest borders, then
 * shifts whole areas so that a wind fits them. Only volumes with so many
 * regions that the cut would take many seconds still use it.
 *
 * All steps are written in Stormy: `stormy/kernels/dealias.stormy`.
 */
import { dealias, type Dealias } from "@/lib/stormy/kernels/dealias";
import type { Input } from "@/lib/stormy/runtime";
import { azimuthIndex, slantRange, type Sweep } from "./sweep";

const DEG = Math.PI / 180;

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

/** What each level stands for (NaN: no data, range folded). */
function worthOf(s: Sweep): Float32Array {
  const values = Float32Array.from(s.table);
  for (const sp of s.special) if (sp.level < values.length) values[sp.level] = NaN;
  return values;
}

/** Works the folds out within a Stormy job, from the sweep's levels on 16 bits into `out`. */
function findFolds(stormy: Dealias, s: Sweep, nyquist: Float32Array, levels: Input<Uint16Array>, out: Input<Int8Array>) {
  const { next, prev, centre } = clockwise(s);
  stormy.folds({ data: levels, radials: s.nRadials, gates: s.nGates, next, prev }, worthOf(s), nyquist, centre, s.firstGateKm, s.gateKm, out);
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

/** How many levels a whole fold is on each radial; null for a sweep that can't be unfolded. */
function foldSteps(s: Sweep): Float64Array | null {
  const nyquist = nyquistOf(s);
  // The value scale is linear from level 2 (Level II's: 0 below threshold, 1 range folded).
  const step = s.table[3]! - s.table[2]!;
  // 2nVn in level steps (rounded: under half a step off, finer than the data).
  return nyquist && step > 0 ? Float64Array.from(nyquist, (vn) => (2 * vn) / step) : null;
}

/** The sweep with these folds taken out, within a Stormy job; itself when there are none. */
function withFolds(stormy: Dealias, s: Sweep, per: Float64Array, levels: Input<Uint16Array>, folds: Input<Int8Array>): Sweep {
  const { table, nRadials: rows, nGates: cols } = s;
  const [any, lo, hi] = stormy.reach({ data: levels, rows, cols }, { data: folds, rows, cols }, per);
  const fits = lo >= 2 && hi < table.length;
  // Past the original levels: 16-bit levels, moved up so the lowest is 2, on the same scale extended.
  const up = fits ? 0 : 2 - Math.min(2, lo);
  if (!any || hi + up > 65535) return s;
  const data = new Uint16Array(rows * cols);
  stormy.write({ data: levels, rows, cols }, { data: folds, rows, cols }, per, up, data);
  if (fits) return { ...s, data: s.data instanceof Uint8Array ? new Uint8Array(data) : data };
  const step = table[3]! - table[2]!;
  const longer = new Float32Array(Math.max(table.length, hi + up + 1)).fill(NaN);
  for (let l = 2; l < longer.length; l++) longer[l] = table[2]! + (l - up - 2) * step;
  return { ...s, data, table: longer };
}

/**
 * The sweep unfolded the older way (see the top of this file). Sweeps
 * without Nyquist velocities, or with nothing folded, come back as they are.
 */
export function dealiasSweep(s: Sweep): Sweep {
  const nyquist = nyquistOf(s);
  const per = foldSteps(s);
  if (!nyquist || !per) return s;
  return dealias.run((stormy) => {
    const levels = stormy.hold(new Uint16Array(s.data));
    const folds = stormy.hold(new Int8Array(s.nRadials * s.nGates));
    findFolds(stormy, s, nyquist, levels, folds);
    return withFolds(stormy, s, per, levels, folds);
  });
}

// ── A whole volume ──────────────────────────────────────────────────────────

/** 4/3 effective earth radius, as in sweep.ts. */
const KA = (4 / 3) * 6371.0088;
/** The mean wind's layers, one for each km from 0 to 20. */
const LAYERS = 21;

/** Per gate of a tilt: how far along the ground it is, how high above the sea (km), and the cosine of the beam's slope there. */
export function gatePlaces(s: Pick<Sweep, "nGates" | "firstGateKm" | "gateKm" | "elevation" | "heightM">) {
  const ground = new Float64Array(s.nGates);
  const height = new Float64Array(s.nGates);
  const flat = new Float64Array(s.nGates);
  const up = s.elevation * DEG;
  for (let g = 0; g < s.nGates; g++) {
    const slant = s.firstGateKm + g * s.gateKm;
    const h = Math.sqrt(slant * slant + KA * KA + 2 * slant * KA * Math.sin(up)) - KA;
    ground[g] = KA * Math.asin((slant * Math.cos(up)) / (KA + h));
    height[g] = h + s.heightM / 1000;
    flat[g] = Math.cos(up + ground[g]! / KA);
  }
  return { ground, height, flat };
}

type Places = ReturnType<typeof gatePlaces>;

/** The radials and gates of the tilt `other` over the same places as a tilt's own (-1: none), and how far up or down that is (km). */
function besideOf(centre: Float64Array, places: Places, other: Sweep, otherPlaces: Places) {
  const azimuths = azimuthIndex(other);
  const radial = Int32Array.from(centre, (az) => azimuths[Math.floor(az * 10) % 3600] ?? -1);
  const gate = new Int32Array(places.ground.length).fill(-1);
  const apart = new Float64Array(gate.length);
  for (let g = 0; g < gate.length; g++) {
    const h = Math.round((slantRange(places.ground[g]!, other.elevation) - other.firstGateKm) / other.gateKm);
    if (!(h >= 0 && h < other.nGates)) continue;
    gate[g] = h;
    apart[g] = Math.abs(otherPlaces.height[h]! - places.height[g]!);
  }
  return { radial, gate, apart };
}

/** Lists one after another, and where each starts (one more at the end). */
function joined<A extends Float64Array | Int32Array | Float32Array | Uint16Array>(kind: { new (n: number): A }, lists: readonly ArrayLike<number>[]): { all: A; from: Int32Array } {
  const from = new Int32Array(lists.length + 1);
  lists.forEach((l, i) => (from[i + 1] = from[i]! + l.length));
  const all = new kind(from[lists.length]!);
  lists.forEach((l, i) => all.set(l, from[i]!));
  return { all, from };
}

/** The mean wind of a volume, knots toward the east and north, for every km of height above the sea from 0. */
export interface MeanWind {
  east: Float64Array;
  north: Float64Array;
}

/**
 * All tilts of one volume (lowest first) with their velocities unfolded
 * together (see the top of this file), and the mean wind that came with it
 * (null when each had to be unfolded alone). Tilts that can't be unfolded, or
 * have nothing folded, come back as they are.
 */
export function unfoldVolumeWithWind(sweeps: readonly Sweep[]): { sweeps: Sweep[]; wind: MeanWind | null } {
  const tilts = sweeps.flatMap((s, at) => {
    const nyquist = nyquistOf(s);
    const per = foldSteps(s);
    return nyquist && per ? [{ s, at, nyquist, per, ...clockwise(s), places: gatePlaces(s) }] : [];
  });
  if (!tilts.length) return { sweeps: [...sweeps], wind: null };
  const beside = (step: number) =>
    tilts.map((t, i) => {
      const o = tilts[i + step];
      return o ? besideOf(t.centre, t.places, o.s, o.places) : { radial: new Int32Array(t.s.nRadials).fill(-1), gate: new Int32Array(t.s.nGates).fill(-1), apart: new Float64Array(t.s.nGates) };
    });
  const [below, above] = [beside(-1), beside(1)];
  const worth = joined(Float32Array, tilts.map((t) => worthOf(t.s)));
  const nyquist = joined(Float32Array, tilts.map((t) => t.nyquist));
  const layer = joined(Float64Array, tilts.map((t) => t.places.height.map((h) => Math.min(LAYERS - 1.001, Math.max(0, h)))));
  const gates = Int32Array.from(tilts, (t) => t.s.nGates);
  const of = <A extends Float64Array | Int32Array>(kind: { new (n: number): A }, lists: readonly ArrayLike<number>[]) => joined(kind, lists).all;

  const together = dealias.run((stormy) => {
    const levels = joined(Uint16Array, tilts.map((t) => t.s.data));
    const folds = stormy.room(Int8Array, levels.all.length);
    const wind: MeanWind = { east: new Float64Array(LAYERS), north: new Float64Array(LAYERS) };
    const could = stormy.volume_folds(
      levels.all, worth.all, worth.from, nyquist.from, gates, layer.from, levels.from, nyquist.all,
      of(Int32Array, tilts.map((t) => t.next)), of(Int32Array, tilts.map((t) => t.prev)), of(Float64Array, tilts.map((t) => t.centre)),
      layer.all, of(Float64Array, tilts.map((t) => t.places.flat)),
      of(Int32Array, below.map((b) => b.radial)), of(Int32Array, below.map((b) => b.gate)), of(Float64Array, below.map((b) => b.apart)),
      of(Int32Array, above.map((b) => b.radial)), of(Int32Array, above.map((b) => b.gate)), of(Float64Array, above.map((b) => b.apart)),
      folds, wind.east, wind.north,
    );
    if (!could) return null;
    const found = folds.array.slice();
    const out = [...sweeps];
    tilts.forEach((t, i) => (out[t.at] = withFolds(stormy, t.s, t.per, levels.all.subarray(levels.from[i]!, levels.from[i + 1]!), found.subarray(levels.from[i]!, levels.from[i + 1]!))));
    return { sweeps: out, wind };
  });
  return together ?? { sweeps: sweeps.map(dealiasSweep), wind: null };
}

/** All tilts of one volume with their velocities unfolded together. */
export const unfoldVolume = (sweeps: readonly Sweep[]): Sweep[] => unfoldVolumeWithWind(sweeps).sweeps;

// ── One tilt ────────────────────────────────────────────────────────────────

/** One tilt unfolded with the volume's method: regions, the mean wind and the shortest walls, without the tilts beside it. */
export const unfoldSweep = (s: Sweep): Sweep => unfoldVolume([s])[0]!;

/** A step between two radials counts when it goes on for so many gates (a tornado's two sides are shorter). */
const LONG_STEP = 3;
/** A sweep is torn when so many of 1,000 gates with an echo are at one, */
const TORN = 0.5;
/** or so many in one place: 12 radials by 24 gates. */
const TORN_PLACE = 12;
const PLACE = { radials: 12, gates: 24 };

/**
 * Whether an unfolded sweep still has long steps of about a fold between
 * neighbouring radials, all over or in one place. The wind doesn't do that, so
 * an area is probably a fold off: around a hurricane's eye, say, where the mean
 * wind is no help, or a patch beside a tornado.
 */
export function isTorn(s: Sweep): boolean {
  const per = foldSteps(s);
  if (!per) return false;
  const { next } = clockwise(s);
  const { data, nRadials, nGates } = s;
  // Counted in quarters of a place: any two by two of them side by side are one, so that no edge cuts a patch in half.
  const rows = Math.ceil((2 * nRadials) / PLACE.radials);
  const cols = Math.ceil((2 * nGates) / PLACE.gates) + 1;
  const places = new Int32Array(rows * cols);
  let steps = 0;
  let echo = 0;
  for (let r = 0; r < nRadials; r++) {
    const far = per[r]! / 2;
    const at = r * nGates;
    const row = Math.floor((2 * r) / PLACE.radials) * cols;
    const beside = next[r]! < 0 ? -1 : next[r]! * nGates;
    let run = 0;
    for (let g = 0; g < nGates; g++) {
      const a = data[at + g]!;
      if (a < 2) {
        run = 0;
        continue;
      }
      echo++;
      const b = beside < 0 ? 0 : data[beside + g]!;
      if (b < 2 || Math.abs(a - b) <= far) run = 0;
      else if (++run >= LONG_STEP) {
        const more = run === LONG_STEP ? LONG_STEP : 1;
        steps += more;
        places[row + Math.floor((2 * g) / PLACE.gates)]! += more;
      }
    }
  }
  if (steps * 1000 > TORN * echo) return true;
  for (let r = 0; r < rows; r++) {
    const a = r * cols;
    const b = ((r + 1) % rows) * cols;
    for (let c = 0; c + 1 < cols; c++) if (places[a + c]! + places[a + c + 1]! + places[b + c]! + places[b + c + 1]! >= TORN_PLACE) return true;
  }
  return false;
}

/** The guide is the same scan when so much of what both have is the same wind but for whole folds. */
const SAME_SCAN = 0.75;
/** Its angle is given to a tenth of a degree. */
const SAME_ANGLE = 0.15;

/**
 * The sweep with the folds that the weather service found for the same scan
 * (`guide`: its Level III velocity). Where that has nothing, those of `own`
 * stay, which is the sweep as it was unfolded here; also inside a tornado's
 * rotation where the guide is a degree wide and mixes both of its sides. `own` itself when both
 * agree everywhere; null when the guide isn't this scan.
 */
export function guidedSweep(raw: Sweep, own: Sweep, guide: Sweep): Sweep | null {
  const nyquist = nyquistOf(raw);
  const per = foldSteps(raw);
  if (!nyquist || !per || Math.abs(guide.elevation - raw.elevation) > SAME_ANGLE || Math.abs(guide.gateKm - raw.gateKm) > 1e-3) return null;
  const azimuths = azimuthIndex(guide);
  const { centre, next, prev } = clockwise(raw);
  const width = Math.max(1, Math.round((guide.azWidth[0] ?? 1) * 10));
  const beside = new Int32Array(3 * raw.nRadials).fill(-1);
  for (let r = 0; r < raw.nRadials; r++) {
    const at = Math.floor(centre[r]! * 10);
    if (!Number.isFinite(at)) continue;
    [0, -width, width].forEach((d, k) => (beside[3 * r + k] = azimuths[(((at + d) % 3600) + 3600) % 3600]!));
  }
  // Two radials of half a degree in one of the guide's.
  const pair = Int32Array.from({ length: raw.nRadials }, (_, r) => [next[r]!, prev[r]!].find((q) => q >= 0 && beside[3 * r]! >= 0 && beside[3 * q] === beside[3 * r]) ?? -1);
  const first = Math.round((raw.firstGateKm - guide.firstGateKm) / guide.gateKm);
  const { nRadials: rows, nGates: cols } = raw;
  return dealias.run((stormy) => {
    const levels = stormy.hold(new Uint16Array(raw.data));
    const folds = stormy.hold(new Int8Array(rows * cols));
    const [both, same, changed] = stormy.guide_folds(
      { data: levels, rows, cols }, worthOf(raw), { data: new Uint16Array(own.data), rows, cols }, worthOf(own), nyquist,
      { data: new Uint16Array(guide.data), rows: guide.nRadials, cols: guide.nGates }, worthOf(guide), beside, pair, first, folds,
    );
    if (!both || same < SAME_SCAN * both) return null;
    return changed ? withFolds(stormy, raw, per, levels, folds) : own;
  });
}
