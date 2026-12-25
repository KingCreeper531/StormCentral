import type { Level3Product } from "@/lib/pro/nexrad/level3";
import { azimuthIndex, slantRange } from "@/lib/pro/nexrad/sweep";

/**
 * How likely is it that rain or snow reaches the ground under each piece of a scan? Two sets of small decision trees say
 * it (model.json). They learned from what airport stations reported, storm by storm, and go by what's written here: the
 * echo and its surroundings, the radar's own classes, how alike the drops are, storm tops, the next higher beam, what
 * always echoes there, and NOAA's hourly short forecast.
 *
 * Everything is worked out on a grid of 1 degree x 1 km around the radar.
 */
export const DIRS = 360;
export const KMS = 250;
export const CELLS = DIRS * KMS;

/** Trees as flat lists: feature (-1: a leaf), limit or the leaf's value, where to go on, 1 when "not known" goes left. */
export interface Forest {
  features: string[];
  base: number;
  roots: number[];
  f: number[];
  t: number[];
  l: number[];
  r: number[];
  m: number[];
  /** From this likelihood on echo of 5 dBZ and more is rain. */
  from: number;
  /**
   * Weaker echo is only drawn where it's this likely: often it's snow or drizzle that a station reports. Around stronger
   * rain it takes the second one, or every storm would have a pale halo where the radar measured next to nothing.
   */
  weak: number;
  weakNearRain: number;
  /** What rain that likely looks like close to a radar, dBZ, in 2001 steps from 0 to 1: weak echo is drawn like this. */
  lift: number[];
}

/** What there is of one radar for one look. Only the lowest scan has to be there. */
export interface Look {
  scan: Level3Product;
  classes: Level3Product | null;
  /** Correlation: how alike the drops in a gate are. Rain and snow are, birds and the ground aren't. */
  alike: Level3Product | null;
  tops: Level3Product | null;
  /** Whether the radar shows the ground, when that's known already (rain.ts). */
  sick?: boolean;
  /** The next beam worth asking (1.3 degrees), and its classes. */
  above: Level3Product | null;
  aboveClasses: Level3Product | null;
}

/** Four gates to a kilometre. */
const PER_KM = 4;
/** "Nothing there", for a mean of dBZ. */
const EMPTY = -10;
/** Half of each square's side, km, as large as a circle of 1.2, 4, 12 and 30 km. */
const HALF: Record<string, number> = { "1": 1.2 * 0.886, "4": 4 * 0.886, "12": 12 * 0.886, "30": 30 * 0.886 };
/** The radar's classes as they are in the file, and what they count as. */
const CLASS: Record<string, readonly number[]> = { bio: [10], clu: [20], ice: [30, 40, 50], rain: [60, 70], big: [80] };

/**
 * One look needs about 80 grids, 30 MB of them. The same ones serve every look (startOver, once at its beginning), or the
 * process would grow by that much several times a second until its memory is cleaned up.
 */
const grids: Float32Array[] = [];
let taken = 0;
export function startOver() {
  taken = 0;
  added = null;
}
export function cells(): Float32Array {
  const g = (grids[taken++] ??= new Float32Array(CELLS));
  return g.fill(0);
}

/** For every quarter of a kilometre on the ground the gate that's over it, -1 past the last. */
export function gatesOver(p: Level3Product, km = KMS): Int16Array {
  return Int16Array.from({ length: km * PER_KM }, (_, i) => {
    const g = Math.floor((slantRange((i + 0.5) / PER_KM, p.elevation) - p.firstGateKm) / p.gateKm + 0.5);
    return g >= 0 && g < p.nGates ? g : -1;
  });
}

/** The strongest of a cell and those around it. */
export function strongestNear(v: Float32Array, i: number): number {
  const a = Math.floor(i / KMS);
  const k = i % KMS;
  let most = -99;
  for (let da = -1; da <= 1; da++) {
    for (let dk = -1; dk <= 1; dk++) {
      const at = v[((a + da + DIRS) % DIRS) * KMS + Math.min(KMS - 1, Math.max(0, k + dk))]!;
      if (at > most) most = at;
    }
  }
  return most;
}

/** Running totals along the beam and twice around, so that the size of a square costs nothing. */
const total = new Float64Array((2 * DIRS + 1) * (KMS + 1));
let added: Float32Array | null = null;
function addUp(v: Float32Array) {
  const w = KMS + 1;
  for (let a = 0; a < 2 * DIRS; a++) {
    let sum = 0;
    const from = (a % DIRS) * KMS;
    for (let k = 0; k < KMS; k++) {
      sum += v[from + k]!;
      total[(a + 1) * w + k + 1] = total[a * w + k + 1]! + sum;
    }
  }
}

/** Where each square begins and ends along the beam, how many directions it's wide, and how many cells it has. */
const SQUARES = Object.fromEntries(
  Object.entries(HALF).map(([size, half]) => [
    size,
    Array.from({ length: KMS }, (_, k) => {
      const k0 = Math.max(0, Math.round(k + 0.5 - half));
      const k1 = Math.min(KMS, Math.max(k0 + 1, Math.round(k + 0.5 + half)));
      const wide = Math.min(DIRS - 1, Math.max(1, Math.round((2 * half) / (((k + 0.5) * Math.PI) / 180))));
      return { k0, k1, wide, area: wide * (k1 - k0) };
    }),
  ]),
);

/** The mean of a value over the square around each cell. `per`: divided by the mean of this instead of by the area. */
function around(v: Float32Array, size: string, out: Float32Array, per?: Float32Array) {
  // Several squares of one value are asked for one after the other.
  if (added !== v) addUp(v);
  added = v;
  const w = KMS + 1;
  for (let k = 0; k < KMS; k++) {
    const { k0, k1, wide, area: all } = SQUARES[size]![k]!;
    const area = per ? 1 : all;
    for (let a = 0; a < DIRS; a++) {
      const from = ((a - (wide >> 1) + DIRS) % DIRS) * w;
      const to = from + wide * w;
      out[a * KMS + k] = (total[to + k1]! - total[from + k1]! - total[to + k0]! + total[from + k0]!) / area;
    }
  }
  if (per) for (let i = 0; i < CELLS; i++) out[i] = per[i]! > 1e-6 ? out[i]! / per[i]! : 0;
}

/** The mean echo within about a kilometre. */
export function meanNear(e: Echo): Float32Array {
  const out = cells();
  around(e.mean, "1", out);
  return out;
}

/** The highest value in the square around each cell. */
function highest(v: Float32Array, size: string, out: Float32Array) {
  const half = HALF[size]!;
  const along = Math.max(0, Math.round(half - 0.5));
  const row = cells();
  out.fill(0);
  for (let a = 0; a < DIRS; a++) {
    for (let k = 0; k < KMS; k++) {
      const x = v[a * KMS + k]!;
      if (x > 0) for (let j = Math.max(0, k - along); j <= Math.min(KMS - 1, k + along); j++) if (row[a * KMS + j]! < x) row[a * KMS + j] = x;
    }
  }
  for (let k = 0; k < KMS; k++) {
    const side = Math.max(0, Math.min(DIRS / 2, Math.round(half / (((k + 0.5) * Math.PI) / 180) - 0.5)));
    for (let a = 0; a < DIRS; a++) {
      const x = row[a * KMS + k]!;
      if (x > 0)
        for (let j = -side; j <= side; j++) {
          const q = ((a + j + DIRS) % DIRS) * KMS + k;
          if (out[q]! < x) out[q] = x;
        }
    }
  }
}

/** The strongest of a beam's mean echo within 4 km of each cell. */
export function coreNear(mean: Float32Array): Float32Array {
  const out = cells();
  highest(mean, "4", out);
  return out;
}

const AROUND_KM = 8;
const seenAround = new Float32Array(9 * 9);
/** Its middle value within 8 km of a cell, from at most 9 x 9 cells. Unlike the mean it isn't lower at an echo's edge. */
export function middleAround(mean: Float32Array, i: number): number {
  const a = Math.floor(i / KMS);
  const k = i % KMS;
  const wide = Math.max(1, Math.min(DIRS / 4, Math.round(AROUND_KM / (((k + 0.5) * Math.PI) / 180))));
  const steps = Math.min(4, wide);
  let n = 0;
  for (let da = -steps; da <= steps; da++) {
    const row = ((a + Math.round((da * wide) / steps) + DIRS) % DIRS) * KMS;
    for (let dk = -AROUND_KM; dk <= AROUND_KM; dk += 2) if (k + dk >= 0 && k + dk < KMS) seenAround[n++] = mean[row + k + dk]!;
  }
  return seenAround.subarray(0, n).sort()[n >> 1]!;
}

/** Goes over every cell's gates (two radials, four gates) and tells their levels. */
function gates(p: Level3Product, tell: (cell: number, level: number, middle: boolean) => void) {
  const at = azimuthIndex(p);
  const over = gatesOver(p);
  for (let a = 0; a < DIRS; a++) {
    for (const tenth of [2, 7]) {
      const radial = at[a * 10 + tenth]!;
      if (radial < 0) continue;
      for (let i = 0; i < over.length; i++) {
        const g = over[i]!;
        if (g >= 0) tell(a * KMS + ((i / PER_KM) | 0), p.data[radial * p.nGates + g]!, tenth === 2 && i % PER_KM === 2);
      }
    }
  }
}

export interface Echo {
  /** The gate in the middle of each cell, dBZ (-99: nothing). */
  middle: Float32Array;
  /** Mean dBZ, nothing counted as -10; and the share of a cell with any echo, and with 5, 15 and 25 dBZ and more. */
  mean: Float32Array;
  any: Float32Array;
  over5: Float32Array;
  over15: Float32Array;
}

/** One beam's echo on the grid. */
export function echoOf(p: Level3Product): Echo {
  added = null;
  const e: Echo = { middle: cells().fill(-99), mean: cells(), any: cells(), over5: cells(), over15: cells() };
  const share = 1 / (2 * PER_KM);
  // Under level 2 are "nothing" and "folded".
  const dbz = Float32Array.from(p.table, (v, i) => (i < 2 || Number.isNaN(v) ? -99 : v));
  // Where the beam doesn't reach is nothing too.
  e.mean.fill(EMPTY);
  gates(p, (i, level, middle) => {
    const x = dbz[level]!;
    if (middle) e.middle[i] = x;
    if (x <= -90) return;
    e.any[i]! += share;
    e.mean[i]! += (Math.max(EMPTY, x) - EMPTY) * share;
    if (x >= 5) e.over5[i]! += share;
    if (x >= 15) e.over15[i]! += share;
  });
  return e;
}

function classShares(p: Level3Product): Record<string, Float32Array> {
  const of = Array.from({ length: 256 }, (_, c) => Object.keys(CLASS).findIndex((k) => CLASS[k]!.includes(c)));
  const out = Object.keys(CLASS).map(cells);
  gates(p, (i, level) => {
    const c = of[level]!;
    if (c >= 0) out[c]![i]! += 1 / (2 * PER_KM);
  });
  return Object.fromEntries(Object.keys(CLASS).map((k, i) => [k, out[i]!]));
}

export type Evidence = Record<string, Float32Array>;

/** What one look says about each cell, by the names the trees know it by. `echo` is the lowest beam's. */
export function evidenceOf(look: Look, echo: Echo): Evidence {
  added = null;
  const x: Evidence = {};
  const say = (name: string, v: Float32Array, size: string, per?: Float32Array) => around(v, size, (x[name] = cells()), per);
  x.v = echo.middle;
  for (const size of ["1", "4", "12", "30"]) say(`m${size}`, echo.mean, size);
  for (const size of ["4", "12", "30"]) say(`f5_${size}`, echo.over5, size);
  for (const size of ["4", "12", "30"]) say(`f15_${size}`, echo.over15, size);
  x.km = cells();
  for (let i = 0; i < CELLS; i++) x.km[i] = (i % KMS) + 0.5;

  if (look.classes) for (const [k, v] of Object.entries(classShares(look.classes))) say(`${k}12`, v, "12");
  if (look.alike) {
    const { table } = look.alike;
    const some = cells();
    const sum = cells();
    const high = cells();
    const low = cells();
    gates(look.alike, (i, level) => {
      const c = table[level]!;
      if (!(c > 0)) return;
      some[i]!++;
      sum[i]! += c;
      if (c > 0.97) high[i]!++;
      if (c < 0.85) low[i]!++;
    });
    // Sums, both of them: the share of the gates that say anything.
    const all = cells();
    const one = cells().fill(1);
    around(some, "4", all, one);
    say("cc4", sum, "4", all);
    say("cch4", high, "4", all);
    say("ccl4", low, "4", all);
  }
  if (look.tops) {
    const kft = cells();
    const { table } = look.tops;
    const t = look.tops;
    const at = azimuthIndex(t);
    for (let a = 0; a < DIRS; a++) {
      const radial = at[a * 10 + 5]!;
      if (radial >= 0) for (let k = 0; k < Math.min(KMS, t.nGates); k++) kft[a * KMS + k] = Math.max(0, table[t.data[radial * t.nGates + k]!]! || 0);
    }
    highest(kft, "4", (x.topx4 = cells()));
    highest(kft, "12", (x.topx12 = cells()));
    say("topm12", kft, "12");
  }
  if (look.above) {
    const up = echoOf(look.above);
    x.vUp = up.middle;
    say("m1Up", up.mean, "1");
    say("m4Up", up.mean, "4");
    say("e4Up", up.any, "4");
    say("f5_4Up", up.over5, "4");
    say("f5_12Up", up.over5, "12");
  }
  if (look.aboveClasses) for (const [k, v] of Object.entries(classShares(look.aboveClasses))) say(`${k}4Up`, v, "4");
  return x;
}

const UNKNOWN = new Float32Array(CELLS).fill(NaN);

interface Compiled {
  roots: Int32Array;
  /** Feature, where to go on left and right, and 1 when "not known" goes left. */
  nodes: Int32Array;
  limits: Float64Array;
}
const compiled = new WeakMap<Forest, Compiled>();
function compile(forest: Forest): Compiled {
  let c = compiled.get(forest);
  if (!c) {
    const { f, t, l, r, m } = forest;
    c = { roots: Int32Array.from(forest.roots, (n) => n * 4), nodes: Int32Array.from({ length: f.length * 4 }, (_, i) => [f[i >> 2]!, l[i >> 2]! * 4, r[i >> 2]! * 4, m[i >> 2]!][i & 3]!), limits: Float64Array.from(t) };
    compiled.set(forest, c);
  }
  return c;
}

/** The trees' answer, 0 to 1, for every cell where `ask` isn't 0. */
export function likely(forest: Forest, evidence: Evidence, ask: Uint8Array): Float32Array {
  const { roots, nodes, limits } = compile(forest);
  const x = forest.features.map((name) => evidence[name] ?? UNKNOWN);
  const here = new Float32Array(x.length);
  const out = cells();
  for (let i = 0; i < CELLS; i++) {
    if (!ask[i]) continue;
    // One cell's evidence side by side: the trees go back to it hundreds of times.
    for (let k = 0; k < here.length; k++) here[k] = x[k]![i]!;
    let sum = forest.base;
    for (let k = 0; k < roots.length; k++) {
      let n = roots[k]!;
      let f = nodes[n]!;
      while (f >= 0) {
        const v = here[f]!;
        n = v <= limits[n >> 2]! || (v !== v && nodes[n + 3]) ? nodes[n + 1]! : nodes[n + 2]!;
        f = nodes[n]!;
      }
      sum += limits[n >> 2]!;
    }
    out[i] = 1 / (1 + Math.exp(-sum));
  }
  return out;
}
