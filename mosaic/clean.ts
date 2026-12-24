import type { Level3Product } from "@/lib/pro/nexrad/level3";
import { azimuthIndex } from "@/lib/pro/nexrad/sweep";
import { levelDbz, LOWEST_LEVEL } from "@/lib/radar/joined";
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

/** Right beside the antenna there's never anything in a scan, km: it can't listen yet while its own pulse goes out. */
export const DEAF_KM = 2;

/** What clean() says about a gate. */
export const NOT_WEATHER = 0;
export const IS_WEATHER = 1;
/** This scan can't tell: the radar itself took the rain out, or the echo is more likely birds or the ground. Another map
 * has to say it. */
export const CANT_TELL = 2;
/**
 * Taking echo out is a good guess, not knowledge: light rain close to a radar passes for birds, whole sectors of it.
 * With this many gates of it around a gate (of 45) NOAA's map, which is cleaned in other ways, has the last word. Where
 * it was birds that map has nothing either (94 of 100 places on a night full of them).
 */
const TAKEN_OUT = 12;
/**
 * Where the wind blows across the beam, rain stands still for the radar and its own filter takes it out as if it were
 * the ground: two slits opposite each other, out to where that filter is on, with next to nothing in them and rain on
 * both sides. In light wind close to the radar they are whole sectors. How far out (km), how wide at most (degrees, or
 * km close in), what rain is (dBZ, and how many gates of the 45 around), and how deep an arc may be (km, withoutArcs).
 */
const SLIT = { km: 40, degrees: 30, across: 14, dbz: 10, close: 30, arc: 4 };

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
  const echo = (r: number, g: number) => keep[r * G + g]! && data[r * nGates + g]! >= LOWEST_LEVEL;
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

/** Weather that's strong enough to be shown. */
const SHOWN_DBZ = levelDbz(LOWEST_LEVEL);

/** Marks where echo was taken out as CANT_TELL, with the gaps in it. Single specks stay out. */
function findDoubts(keep: Uint8Array, { nRadials, nGates, data, table }: Level3Product, G: number) {
  const strong = Uint8Array.from(table, (dbz) => (dbz >= SHOWN_DBZ ? 1 : 0));
  const out = new Uint8Array(nRadials * G);
  for (let r = 0; r < nRadials; r++) for (let g = 0; g < G; g++) out[r * G + g] = !keep[r * G + g] && strong[data[r * nGates + g]!]! ? 1 : 0;
  const near = around(out, nRadials, G, CLOSE);
  for (let r = 0; r < nRadials; r++) {
    for (let g = 0; g < G; g++) if (near[r * G + g]! >= TAKEN_OUT && !(keep[r * G + g] && strong[data[r * nGates + g]!])) keep[r * G + g] = CANT_TELL;
  }
}

/**
 * Whether a place can be told is settled ring by ring, and now and then a ring goes the other way: a black arc in the
 * middle of rain. Close to the radar, a short way along the beam between two places that can't be told belongs to them.
 */
function withoutArcs(keep: Uint8Array, scan: Level3Product, G: number) {
  const gates = Math.min(G, Math.ceil((SLIT.km - scan.firstGateKm) / scan.gateKm));
  const most = Math.round(SLIT.arc / scan.gateKm);
  for (let r = 0; r < scan.nRadials; r++) {
    for (let g = 0, from = -1; g < gates; g++) {
      const v = keep[r * G + g]!;
      if (v === IS_WEATHER) from = -1;
      if (v !== CANT_TELL) continue;
      if (from >= 0 && g - from <= most) keep.fill(CANT_TELL, r * G + from, r * G + g);
      from = g;
    }
  }
}

/** Finds the slits (SLIT) in what's kept, and marks them as CANT_TELL. */
function findSlits(keep: Uint8Array, scan: Level3Product, G: number) {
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
  for (let g = 0; g < gates; g++) {
    const most = Math.max(SLIT.degrees / 360, SLIT.across / (2 * Math.PI * Math.max(1, scan.firstGateKm + g * scan.gateKm))) * nRadials;
    const wetAt = (r: number) => shown(r % nRadials, g) && rain[(r % nRadials) * gates + Math.max(g, near)]! >= SLIT.close;
    let first = 0;
    while (first < nRadials && !wetAt(first)) first++;
    // Once around, from rain to rain. (Nowhere any: there's nothing to go around to.)
    for (let r = first, from = first; first < nRadials && r <= first + nRadials; r++) {
      if (!wetAt(r)) continue;
      const wide = r - from - 1;
      if (wide > 0 && wide <= most) {
        let empty = 0;
        let echo = 0;
        for (let k = from + 1; k < r; k++) {
          const i = k % nRadials;
          if (shown(i, g)) continue;
          if (data[i * nGates + g]! >= 2) echo++;
          else empty++;
        }
        // A gap that's simply dry has no echo in it. Beside the antenna that says nothing: it hardly listens there yet.
        if (echo > empty || g < near) for (let k = from + 1; k < r; k++) if (!shown(k % nRadials, g)) keep[(k % nRadials) * G + g] = CANT_TELL;
      }
      from = r;
    }
  }
}

/** Marks where the radar's own filter took rain out (SLIT) as CANT_TELL: for a cleaning that isn't clean()'s. */
export function markGaps(keep: Uint8Array, scan: Level3Product) {
  findSlits(keep, scan, scan.nGates);
  withoutArcs(keep, scan, scan.nGates);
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
 * What is then left alone, or in a small patch with low tops, goes too.
 *
 * Tried on nine moments of the whole country against NOAA's own cleaned map (two nights of storms, two of bird
 * migration, a summer afternoon, a snowstorm, a clear cold night, two rainy days): where the map says it sees, it has 96%
 * of NOAA's echo of 20 dBZ and more, and under 1% of its own isn't in NOAA's.
 *
 * `gates`: how far out it's needed. Past that everything is 0.
 */
export function clean(scan: Level3Product, classes: Level3Product | null, tops: Level3Product | null, gates = scan.nGates): Uint8Array {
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
  const keep = new Uint8Array(nRadials * G);
  const high = new Uint8Array(nRadials * G);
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
      if (top >= FAIRLY_TALL) high[r * G + g] = 1;
    }
  }
  const left = around(keep, nRadials, G, CLOSE);
  for (let i = 0; i < keep.length; i++) if (left[i]! < FEWEST) keep[i] = 0;
  withoutSmall(keep, high, scan, G);
  findSlits(keep, scan, G);
  findDoubts(keep, scan, G);
  withoutArcs(keep, scan, G);
  const out = new Uint8Array(nRadials * nGates);
  for (let r = 0; r < nRadials; r++) out.set(keep.subarray(r * G, r * G + Math.min(G, gates)), r * nGates);
  return out;
}
