import type { Level3Product } from "@/lib/pro/nexrad/level3";
import { azimuthIndex } from "@/lib/pro/nexrad/sweep";
import { HIDDEN, levelDbz, LOWEST_LEVEL, type Piece } from "@/lib/radar/joined";
import type { Motion } from "./motion";

/** The radar's own classes (N0H), as they are in the file. From 30 (ice crystals) up to 130 they are weather. */
const BIOLOGICAL = 10;
const CLUTTER = 20;
const WEATHER = 30;
const BIG_DROPS = 80;
const UNKNOWN = 140;

/** What counts as around a gate: radials to each side, and gates (250 m) each way. */
const CLOSE = { side: 2, along: 4 };
/** The wider surroundings, 8° to each side and 10 km each way: is it raining there, or are birds about? */
const WIDE = { side: 8, along: 40 };
/** Ground clutter is never all taken for clutter: some of it passes for birds, hail or nothing known. 4° and 4 km each way. */
const NEARBY = { side: 4, along: 16 };
/** With this many more gates of clutter than of rain, snow and hail nearby (of 297), it's the ground, however high the tops. */
const MOSTLY_GROUND = 12;
/** With fewer gates than this left close around it (of 45), a gate is a speck. */
const FEWEST = 9;

/** Storm tops (thousands of feet) no bird reaches: anything under one is weather, whatever its class. */
const TALL = 18;
/** Birds on their way at night do reach 10,000 ft, but seldom this. */
const ABOVE_BIRDS = 14;
/** What it takes where there are no classes to go by. */
const FAIRLY_TALL = 10;
/** A patch of echo smaller than this (km²) without a fairly tall top anywhere: nearly always a wind farm or a ridge. */
const SMALL_KM2 = 20;
/** Gaps a patch may have: radials and gates. */
const GAP = { side: 2, along: 3 };

/** Echo this strong comes from a storm that reaches up. With this many gates of it nearby under low tops it's a wind farm
 * or a ridge that the air bends the beam down to: they look like hail then, 60 to 70 dBZ on a clear night. */
const HARD = { dbz: 45, gates: 3 };
/** How far off (degrees and km) a top may be from its storm. */
const TOP_NEAR = { side: 2, along: 3 };
/** In the file of the tops: it goes on above the highest beam. */
const HIGHER_STILL = 128;

/** Right beside the antenna there's never anything in a scan, km: it can't listen yet while its own pulse goes out. */
export const DEAF_KM = 2;

/** What clean() says about a gate. */
export const NOT_WEATHER = 0;
export const IS_WEATHER = 1;
/** This scan can't tell: the radar itself took the rain out, or the echo is more likely birds or the ground. Another map
 * has to say it. */
export const CANT_TELL = 2;

/** Echo of weather from here on is weather, whatever it's made of. Weaker echo is only kept where the radar says so. */
const SURE_LEVEL = 76;

/**
 * Taking echo out is a good guess, not knowledge: light rain close to a radar passes for birds, whole sectors of it.
 * Where enough of it was taken out NOAA's map, which is cleaned in other ways, has the last word. (Where it was birds
 * that map has nothing either: 94 of 100 places on a night full of them.)
 *
 * It's settled for whole areas, not gate by gate, or the edge between the two maps would be full of spikes, rings and
 * holes, and another one in every scan. On a grid of 1 km and 1°: of the places without weather within `km` around, the
 * share where echo was taken out (weak echo, from 0 dBZ, counts half). From `most` on it can't be told. Nor can it where
 * `thin` of a place is snow or drizzle too weak to be shown (from -10 dBZ): what's left of it would be specks. The last
 * scan has a say in both (`before`, less than `most`: on its own it settles nothing).
 */
const DOUBT = { km: 2, most: 0.3, thin: 0.5, thinDbz: -10, before: 0.2 };
/**
 * Where the wind blows across the beam, rain stands still for the radar and its own filter takes it out as if it were
 * the ground: two slits opposite each other, out to where that filter is on, with next to nothing in them and rain on
 * both sides. In light wind close to the radar they are whole sectors. How far out (km), how wide at most (degrees, or
 * km close in), how much rain there has to be on each side (a share of that), what rain is (dBZ, and how many gates of
 * the 45 around), and which gaps in it don't count (radials).
 */
const SLIT = { km: 40, degrees: 30, across: 14, beside: 0.6, dbz: 10, close: 30, gap: 4 };

/** For every gate the sum over what's around it. Radials go around the circle, gates end at both ends. */
function around(v: Int8Array | Uint8Array, radials: number, gates: number, { side, along }: typeof CLOSE): Int16Array {
  const row = new Int16Array(radials * gates);
  for (let r = 0; r < radials; r++) {
    const o = r * gates;
    let s = 0;
    for (let g = -along; g < gates; g++) {
      if (g + along < gates) s += v[o + g + along]!;
      if (g - along - 1 >= 0) s -= v[o + g - along - 1]!;
      if (g >= 0) row[o + g] = s;
    }
  }
  const out = new Int16Array(radials * gates);
  const sum = new Int16Array(gates);
  const at = (r: number) => ((r + radials) % radials) * gates;
  for (let k = -side; k <= side; k++) for (let g = 0, o = at(k); g < gates; g++) sum[g]! += row[o + g]!;
  for (let r = 0; r < radials; r++) {
    out.set(sum, r * gates);
    const next = at(r + side + 1);
    const last = at(r - side);
    for (let g = 0; g < gates; g++) sum[g]! += row[next + g]! - row[last + g]!;
  }
  return out;
}

/**
 * Storm tops where the storms are by the time of the scan. The radar works tops out over a whole volume, so they are
 * minutes older than the lowest scan, and a storm at 25 m/s is 5 km further on by then: without this it loses its front,
 * and birds and clutter behind it pass for a part of it. `seconds`: how much older they are.
 */
export function movedTops(tops: Level3Product, { east, north }: Motion, seconds: number): Level3Product {
  const dx = (east * seconds) / 1000;
  const dy = (north * seconds) / 1000;
  if (Math.hypot(dx, dy) < tops.gateKm / 2) return tops;
  const { nRadials, nGates } = tops;
  const at = azimuthIndex(tops);
  const data = new Uint8Array(tops.data.length);
  for (let r = 0; r < nRadials; r++) {
    const az = ((tops.azStart[r]! + tops.azWidth[r]! / 2) * Math.PI) / 180;
    const sin = Math.sin(az);
    const cos = Math.cos(az);
    for (let g = 0; g < nGates; g++) {
      // Where what's here now was then.
      const km = tops.firstGateKm + g * tops.gateKm;
      const x = km * sin - dx;
      const y = km * cos - dy;
      const from = Math.round((Math.hypot(x, y) - tops.firstGateKm) / tops.gateKm);
      const radial = at[Math.floor(((Math.atan2(x, y) * 1800) / Math.PI + 3600) % 3600)]!;
      if (radial >= 0 && from >= 0 && from < nGates) data[r * nGates + g] = tops.data[radial * nGates + from]!;
    }
  }
  return { ...tops, data };
}

/** Takes small patches out of `keep` where no top under them is fairly tall. */
function withoutSmall(keep: Uint8Array, high: Uint8Array, scan: Level3Product, G: number) {
  const { nRadials, nGates, data } = scan;
  const width = ((2 * Math.PI) / nRadials) * scan.gateKm;
  const seen = new Uint8Array(keep.length);
  const patch = new Int32Array(keep.length);
  const echo = (r: number, g: number) => keep[r * G + g]! && data[r * nGates + g]! >= SURE_LEVEL;
  for (let r0 = 0; r0 < nRadials; r0++) {
    for (let g0 = 0; g0 < G; g0++) {
      if (seen[r0 * G + g0] || !echo(r0, g0)) continue;
      let n = 0;
      let km2 = 0;
      let stays = false;
      seen[(patch[n++] = r0 * G + g0)] = 1;
      for (let k = 0; k < n; k++) {
        const i = patch[k]!;
        const r = (i / G) | 0;
        const g = i - r * G;
        km2 += width * (scan.firstGateKm + g * scan.gateKm);
        // It may go on past where we look.
        if (high[i] || (g === G - 1 && G < nGates)) stays = true;
        for (let a = -GAP.side; a <= GAP.side; a++) {
          const q = (r + a + nRadials) % nRadials;
          for (let j = Math.max(0, g - GAP.along); j <= Math.min(G - 1, g + GAP.along); j++) {
            if (!seen[q * G + j] && echo(q, j)) seen[(patch[n++] = q * G + j)] = 1;
          }
        }
      }
      if (!stays && km2 < SMALL_KM2) for (let k = 0; k < n; k++) keep[patch[k]!] = 0;
    }
  }
}

/** Takes the strongest echo with low tops, and all other with low tops around it, out of `keep`: this scan can't tell there. */
function withoutHard(keep: Uint8Array, low: Uint8Array, hard: Uint8Array, scan: Level3Product, G: number) {
  const { nRadials, nGates, data } = scan;
  const here = new Uint8Array(nRadials * G);
  let any = 0;
  for (let r = 0; r < nRadials; r++) for (let g = 0; g < G; g++) if (low[r * G + g]! && keep[r * G + g]! && hard[data[r * nGates + g]!]!) any += here[r * G + g] = 1;
  if (any < HARD.gates) return;
  const near = around(here, nRadials, G, { side: Math.round((NEARBY.side * nRadials) / 360), along: NEARBY.along });
  for (let i = 0; i < keep.length; i++) if (near[i]! >= HARD.gates && low[i] && keep[i]) keep[i] = CANT_TELL;
}

/** Weather that's strong enough to be shown whatever the radar takes it for. */
const SHOWN_DBZ = levelDbz(SURE_LEVEL);
/** The weakest that's shown at all. */
const WEAK_DBZ = levelDbz(LOWEST_LEVEL);

/** Each cell's mean over `half(b)` cells to each side around the circle (a part of a cell counts as that part) times the sum
 * over `along` cells out and in. A cells around, B out. */
function blur(v: Float32Array, A: number, B: number, half: (b: number) => number, along: number): Float32Array {
  const across = new Float32Array(v.length);
  const sums = new Float64Array(3 * A + 2);
  for (let b = 0; b < B; b++) {
    let s = 0;
    for (let i = 0, a = 0; i <= 3 * A; i++, a = a + 1 === A ? 0 : a + 1) {
      sums[i] = s;
      s += v[a * B + b]!;
    }
    if (sums[A] === 0) continue;
    const h = Math.min(half(b), A / 2) + 0.5;
    const from = Math.floor(A + 0.5 - h);
    const to = Math.floor(A + 0.5 + h);
    const partFrom = A + 0.5 - h - from;
    const partTo = A + 0.5 + h - to;
    for (let a = 0; a < A; a++) {
      const low = sums[from + a]! + partFrom * (sums[from + a + 1]! - sums[from + a]!);
      const high = sums[to + a]! + partTo * (sums[to + a + 1]! - sums[to + a]!);
      across[a * B + b] = (high - low) / (2 * h);
    }
  }
  const out = new Float32Array(v.length);
  for (let a = 0; a < A; a++) {
    for (let k = -along; k <= along; k++) {
      const to = Math.min(B, B - k);
      for (let b = Math.max(0, -k), o = a * B; b < to; b++) out[o + b]! += across[o + b + k]!;
    }
  }
  return out;
}

/** One cell of the grid DOUBT speaks of: gates of a radial. The radials follow from the scan. */
const CELL_GATES = 4;

/** For each cell the share of its gates that the scan before couldn't tell; -1 where it didn't say anything. */
function doubtsBefore(before: Piece, scan: Level3Product, per: number, A: number, B: number): Float32Array {
  const out = new Float32Array(A * B).fill(-1);
  if (before.gateKm !== scan.gateKm || before.nRadials !== scan.nRadials) return out;
  const first = Math.round(((scan.azStart[0]! - before.azimuths[0]! / 10) / 360) * before.nRadials);
  for (let a = 0; a < A; a++) {
    for (let b = 0; b < B; b++) {
      let n = 0;
      let doubt = 0;
      for (let k = 0; k < per; k++) {
        const r = (((a * per + k + first) % before.nRadials) + before.nRadials) % before.nRadials;
        for (let g = b * CELL_GATES; g < (b + 1) * CELL_GATES && g < before.ends[r]!; g++) {
          n++;
          if (before.data[r * before.nGates + g] === HIDDEN) doubt++;
        }
      }
      if (n) out[a * B + b] = doubt / n;
    }
  }
  return out;
}

/** What's in doubt about a gate, in halves: weak echo that was taken out, stronger echo or a slit; or thin weather. */
const WEAK = 1;
const TAKEN = 2;
const THIN = 3;

/** Marks as CANT_TELL what isn't surely weather in areas where too much is in `doubt` (DOUBT). */
function findDoubts(keep: Uint8Array, doubt: Uint8Array, sure: Uint8Array, scan: Level3Product, G: number, before: Piece | null) {
  const { nRadials, nGates, data } = scan;
  const per = Math.max(1, Math.round(nRadials / 360));
  const A = Math.floor(nRadials / per);
  const B = Math.ceil(G / CELL_GATES);
  const deaf = Math.ceil((DEAF_KM - scan.firstGateKm) / scan.gateKm);
  // Of each cell: gates taken out, gates without weather, gates with thin weather, all gates.
  const taken = new Float32Array(A * B);
  const empty = new Float32Array(A * B);
  const thin = new Float32Array(A * B);
  const gates = new Float32Array(A * B);
  let any = false;
  for (let r = 0; r < A * per; r++) {
    const row = Math.floor(r / per) * B;
    for (let g = deaf; g < G; g++) {
      const cell = row + ((g / CELL_GATES) | 0);
      const d = doubt[r * G + g]!;
      gates[cell]!++;
      if (d || keep[r * G + g] === NOT_WEATHER) empty[cell]!++;
      if (d === 0) continue;
      any = true;
      if (d === THIN) thin[cell]!++;
      else taken[cell]! += d / 2;
    }
  }
  if (!any && !before) return;
  // The same width in km at every distance: many cells close in, a part of one far out. Twice makes a round shape of it.
  const cellKm = CELL_GATES * scan.gateKm;
  const across = (b: number) => DOUBT.km / 2 / (((b + 0.5) * cellKm + scan.firstGateKm) * ((2 * Math.PI) / A));
  const along = Math.max(1, Math.round(DOUBT.km / 2 / cellKm));
  const [some, dry, weak, all] = [taken, empty, thin, gates].map((v) => blur(blur(v, A, B, across, along), A, B, across, along)) as [Float32Array, Float32Array, Float32Array, Float32Array];
  const last = before && doubtsBefore(before, scan, per, A, B);
  const share = new Float32Array(A * B);
  for (let i = 0; i < share.length; i++) {
    const s = Math.max(some[i]! / (dry[i]! + 1e-3), ((weak[i]! / (all[i]! + 1e-3)) * DOUBT.most) / DOUBT.thin);
    share[i] = last && last[i]! >= 0 ? s * (1 - DOUBT.before) + last[i]! * DOUBT.before : s;
  }
  for (let r = 0; r < nRadials; r++) {
    // Between the middles of the cells, so that the edge is a line and not a staircase.
    const x = (r + 0.5) / per - 0.5;
    const a0 = Math.floor(x);
    const u = x - a0;
    const p = ((a0 + A) % A) * B;
    const q = ((a0 + 1) % A) * B;
    for (let b0 = -1; b0 < B; b0++) {
      const low = Math.max(0, b0);
      const high = Math.min(B - 1, b0 + 1);
      const in0 = (1 - u) * share[p + low]! + u * share[q + low]!;
      const out0 = (1 - u) * share[p + high]! + u * share[q + high]!;
      if (in0 < DOUBT.most && out0 < DOUBT.most) continue;
      const first = b0 * CELL_GATES + CELL_GATES / 2;
      for (let g = Math.max(0, first); g < first + CELL_GATES && g < G; g++) {
        const v = (g - first + 0.5) / CELL_GATES;
        if ((1 - v) * in0 + v * out0 < DOUBT.most || (keep[r * G + g] !== NOT_WEATHER && sure[data[r * nGates + g]!])) continue;
        keep[r * G + g] = CANT_TELL;
      }
    }
  }
}

/** A gap this thin (km) with something on both sides, and this long (degrees) around the radar, is no gap between showers. */
const ARC = { km: 1, degrees: 3 };

/** Closes ARCs with CANT_TELL: black strokes around a radar that no rain leaves. */
function withoutArcs(keep: Uint8Array, scan: Level3Product, G: number) {
  const { nRadials } = scan;
  const most = Math.round(ARC.km / scan.gateKm);
  const least = Math.round((ARC.degrees * nRadials) / 360);
  const thin = new Uint8Array(nRadials * G);
  for (let r = 0; r < nRadials; r++) {
    const o = r * G;
    for (let g = 0, last = G; g < G; g++) {
      if (keep[o + g] === NOT_WEATHER) continue;
      if (g - last > 1 && g - last <= most + 1) thin.fill(1, o + last + 1, o + g);
      last = g;
    }
  }
  for (let g = 0; g < G; g++) {
    for (let r = 0, n = 0; r < nRadials + least; r++) {
      n = thin[(r % nRadials) * G + g] ? n + 1 : 0;
      if (n < least) continue;
      for (let k = n === least ? least - 1 : 0; k >= 0; k--) keep[((r - k + nRadials) % nRadials) * G + g] = CANT_TELL;
    }
  }
}

/** Finds the slits (SLIT) in what's kept and marks them in `doubt`; single holes in rain as CANT_TELL at once. */
function findSlits(keep: Uint8Array, doubt: Uint8Array, scan: Level3Product, G: number) {
  const { nRadials, nGates, data, table } = scan;
  const gates = Math.min(G, Math.ceil((SLIT.km - scan.firstGateKm) / scan.gateKm));
  const wet = new Uint8Array(nRadials * gates);
  for (let r = 0; r < nRadials; r++) for (let g = 0; g < gates; g++) wet[r * gates + g] = keep[r * G + g]! && table[data[r * nGates + g]!]! >= SLIT.dbz ? 1 : 0;
  const rain = around(wet, nRadials, gates, CLOSE);
  const shown = (i: number, g: number) => keep[i * G + g] === IS_WEATHER && table[data[i * nGates + g]!]! >= SHOWN_DBZ;
  // Single holes with rain all around: it's the filter again.
  for (let r = 0; r < nRadials; r++) for (let g = 0; g < gates; g++) if (rain[r * gates + g]! >= SLIT.close && !shown(r, g)) keep[r * G + g] = CANT_TELL;
  // The first gates have the empty ones over the antenna around them: what's beside them is asked a little further out.
  const near = Math.min(gates - 1, Math.round((DEAF_KM - scan.firstGateKm) / scan.gateKm) + CLOSE.along);
  const runs: { from: number; to: number }[] = [];
  for (let g = 0; g < gates; g++) {
    const most = Math.max(SLIT.degrees / 360, SLIT.across / (2 * Math.PI * Math.max(1, scan.firstGateKm + g * scan.gateKm))) * nRadials;
    const wetAt = (r: number) => shown(r, g) && rain[r * gates + Math.max(g, near)]! >= SLIT.close;
    // Once around: from where to where it rains.
    runs.length = 0;
    for (let r = 0, last = -9; r < nRadials; r++) {
      if (!wetAt(r)) continue;
      if (r - last <= SLIT.gap) runs.at(-1)!.to = r;
      else runs.push({ from: r, to: r });
      last = r;
    }
    for (let k = 0; k < runs.length; k++) {
      const one = runs[k]!;
      const other = runs[(k + 1) % runs.length]!;
      const wide = (k + 1 < runs.length ? other.from : other.from + nRadials) - one.to - 1;
      // Between two showers it's a gap like any other: the filter leaves a gap in rain that's wider than it.
      if (wide <= 0 || wide > most || Math.min(one.to - one.from, other.to - other.from) < wide * SLIT.beside) continue;
      let empty = 0;
      let echo = 0;
      for (let j = 1; j <= wide; j++) {
        const i = (one.to + j) % nRadials;
        if (shown(i, g)) continue;
        if (data[i * nGates + g]! >= 2) echo++;
        else empty++;
      }
      // A gap that's simply dry has no echo in it. Beside the antenna that says nothing: it hardly listens there yet.
      if (echo <= empty && g >= near) continue;
      for (let j = 1; j <= wide; j++) {
        const r = (one.to + j) % nRadials;
        if (shown(r, g)) continue;
        doubt[r * G + g] = TAKEN;
        if (keep[r * G + g] === IS_WEATHER) keep[r * G + g] = NOT_WEATHER;
      }
    }
  }
}

/** Marks where the radar's own filter took rain out (SLIT) as CANT_TELL: for a cleaning that isn't clean()'s. */
export function markGaps(keep: Uint8Array, scan: Level3Product) {
  const G = scan.nGates;
  const doubt = new Uint8Array(keep.length);
  findSlits(keep, doubt, scan, G);
  const strong = Uint8Array.from(scan.table, (dbz) => (dbz >= SHOWN_DBZ ? 1 : 0));
  findDoubts(keep, doubt, strong, scan, G, null);
  withoutArcs(keep, scan, G);
}

/**
 * Which gates of a radar's lowest scan are weather, and which aren't: birds, insects, ground clutter, wind farms,
 * specks. And which this scan can't tell (CANT_TELL).
 *
 * `classes` is what the radar takes each echo for (N0H, of the SAME scan: one two minutes old cuts the front off a
 * storm), `tops` how high storms reach (EET, moved to the scan's time). A gate stays
 *  - under a top of 18,000 ft or more, whatever its class, unless there's more ground clutter nearby than rain, snow and
 *    hail. A tornado's debris stays: it passes for rain, hail, birds or nothing known, never for clutter;
 *  - where most close around it is weather. Birds are often taken for big drops, so those only count where rain, snow
 *    or hail outnumber birds in the wider surroundings, or the top is at 14,000 ft or more;
 *  - where there are no classes (past 300 km, or none came): only under a top of 10,000 ft or more.
 * What is then left alone, or in a small patch with low tops, goes too, and so does echo of hail or heavy rain with low
 * tops (HARD). Where so much went that it may well have been weather, this scan can't tell.
 *
 * Tried on nine moments of the whole country against NOAA's own cleaned map (two nights of storms, two of bird
 * migration, a summer afternoon, a snowstorm, a clear cold night, two rainy days): where the map says it sees, it has 96%
 * of NOAA's echo of 20 dBZ and more, and under 1% of its own isn't in NOAA's.
 *
 * `gates`: how far out it's needed. Past that everything is 0. `before`: the radar's last piece.
 */
export function clean(scan: Level3Product, classes: Level3Product | null, tops: Level3Product | null, gates = scan.nGates, before: Piece | null = null): Uint8Array {
  const { nRadials, nGates } = scan;
  // What's around the last gate counts too.
  const G = Math.min(nGates, gates + CLOSE.along);
  const cR = classes?.nRadials ?? 0;
  const cG = classes ? Math.min(classes.nGates, G + WIDE.along) : 0;
  const any = new Int8Array(cR * cG);
  const sure = new Int8Array(cR * cG);
  const against = new Int8Array(cR * cG);
  const ground = new Int8Array(cR * cG);
  if (classes) {
    for (let r = 0; r < cR; r++) {
      for (let g = 0; g < cG; g++) {
        const c = classes.data[r * classes.nGates + g]!;
        const i = r * cG + g;
        const weather = c >= WEATHER && c < UNKNOWN;
        any[i] = weather ? 1 : c === BIOLOGICAL || c === CLUTTER ? -1 : 0;
        sure[i] = c === BIG_DROPS ? -1 : any[i]!;
        ground[i] = c === CLUTTER ? 1 : weather && c !== BIG_DROPS ? -1 : 0;
        against[i] = c === BIOLOGICAL ? -1 : weather && c !== BIG_DROPS ? 1 : 0;
      }
    }
  }
  const mostAny = around(any, cR, cG, CLOSE);
  const mostSure = around(sure, cR, cG, CLOSE);
  const raining = around(against, cR, cG, WIDE);
  const clutter = around(ground, cR, cG, NEARBY);

  const classAt = classes && azimuthIndex(classes);
  const topAt = tops && azimuthIndex(tops);
  const perTop = tops ? Math.round(tops.gateKm / scan.gateKm) : 1;
  const kft = tops ? Float32Array.from(tops.table, (v) => (Number.isNaN(v) ? 0 : v)) : null;
  const tall = tops && around(Int8Array.from(tops.data, (v) => (kft![v]! >= FAIRLY_TALL || v >= HIGHER_STILL ? 1 : 0)), tops.nRadials, tops.nGates, TOP_NEAR);
  const strong = Uint8Array.from(scan.table, (dbz) => (dbz >= SHOWN_DBZ ? 1 : 0));
  const hard = Uint8Array.from(scan.table, (dbz) => (dbz >= HARD.dbz ? 1 : 0));
  const keep = new Uint8Array(nRadials * G);
  const high = new Uint8Array(nRadials * G);
  /** The radar's own class says it's weather, whatever else there is to say for it. */
  const said = new Uint8Array(nRadials * G);
  /** There are tops, and none that's fairly tall. */
  const low = new Uint8Array(nRadials * G);
  for (let r = 0; r < nRadials; r++) {
    const az = Math.floor((scan.azStart[r]! + scan.azWidth[r]! / 2) * 10) % 3600;
    const c = classAt ? classAt[az]! : -1;
    const t = topAt ? topAt[az]! : -1;
    for (let g = 0; g < G; g++) {
      // 0 is nothing, 1 range folded.
      if (scan.data[r * nGates + g]! < 2) continue;
      const e = (g / perTop) | 0;
      const top = t >= 0 && e < tops!.nGates ? kft![tops!.data[t * tops!.nGates + e]!]! : 0;
      const i = c * cG + g;
      const known = c >= 0 && g < cG;
      const weather =
        top >= TALL ? !known || clutter[i]! < MOSTLY_GROUND : known ? mostSure[i]! > 0 || (mostAny[i]! > 0 && (top >= ABOVE_BIRDS || raining[i]! > 0)) : top >= FAIRLY_TALL;
      if (weather) keep[r * G + g] = 1;
      if (known && mostSure[i]! > 0) said[r * G + g] = 1;
      if (top >= FAIRLY_TALL) high[r * G + g] = 1;
      else if (tall && t >= 0 && e < tops!.nGates && !tall[t * tops!.nGates + e]) low[r * G + g] = 1;
    }
  }
  const left = around(keep, nRadials, G, CLOSE);
  for (let i = 0; i < keep.length; i++) if (left[i]! < FEWEST) keep[i] = 0;
  withoutSmall(keep, high, scan, G);
  withoutHard(keep, low, hard, scan, G);
  const doubt = new Uint8Array(nRadials * G);
  for (let r = 0; r < nRadials; r++) {
    for (let g = 0, o = r * G, from = r * nGates; g < G; g++, o++) {
      const v = scan.data[from + g]!;
      if (strong[v]) {
        if (keep[o] !== IS_WEATHER) doubt[o] = TAKEN;
        continue;
      }
      const dbz = scan.table[v]!;
      const weather = said[o] && keep[o];
      if (keep[o] === IS_WEATHER && !(weather && dbz >= WEAK_DBZ)) keep[o] = NOT_WEATHER;
      if (weather ? dbz < WEAK_DBZ && dbz >= DOUBT.thinDbz : dbz >= WEAK_DBZ) doubt[o] = weather ? THIN : WEAK;
    }
  }
  findSlits(keep, doubt, scan, G);
  findDoubts(keep, doubt, strong, scan, G, before);
  withoutArcs(keep, scan, G);
  const out = new Uint8Array(nRadials * nGates);
  for (let r = 0; r < nRadials; r++) out.set(keep.subarray(r * G, r * G + Math.min(G, gates)), r * nGates);
  return out;
}
