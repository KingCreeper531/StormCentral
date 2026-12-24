import { gzipSync } from "node:zlib";
import type { Level3Product } from "@/lib/pro/nexrad/level3";
import { azimuthIndex, slantRange } from "@/lib/pro/nexrad/sweep";
import { HIDDEN, LOWEST_LEVEL, writePiece, type Piece } from "@/lib/radar/joined";
import { DIRECTIONS } from "./area";
import { CANT_TELL, DEAF_KM, IS_WEATHER, markGaps } from "./clean";
import { gatesOver } from "./likely";
import { PER_KM, QUARTERS } from "./rain";

/** How many gates of each radial lie within so many km on the ground, given for 720 directions. */
export function gatesWithin(scan: Level3Product, km: ArrayLike<number>): Uint16Array {
  return Uint16Array.from({ length: scan.nRadials }, (_, r) => {
    const az = (scan.azStart[r]! + scan.azWidth[r]! / 2) % 360;
    const far = km[Math.floor((az * DIRECTIONS) / 360) % DIRECTIONS]!;
    return Math.max(0, Math.min(scan.nGates, Math.ceil((slantRange(far, scan.elevation) - scan.firstGateKm) / scan.gateKm)));
  });
}

/** Levels as pieces have them (half a dBZ a step from -32). NOAA's files have the same ones, until one doesn't. */
function levels(scan: Level3Product): Uint8Array {
  return Uint8Array.from({ length: 256 }, (_, i) => {
    const level = Math.round((scan.table[i]! + 33) * 2);
    return level >= LOWEST_LEVEL ? Math.min(255, level) : 0;
  });
}

/** NOAA's own level for echo that came back from a pulse before, from who knows where. */
const FOLDED = 1;

/**
 * One cleaned scan, cut to the radar's own area. `keep` is what clean() says, `sees` how far mountains let the beam see
 * (km, for 720 directions). `sure`: with the radar's classes. Without them, echo that wasn't kept may well be rain.
 */
export function cut(at: { site: string; time: number; area: number }, scan: Level3Product, keep: Uint8Array, end: Uint16Array, sees: Uint8Array | null, sure: boolean): Piece {
  const { nRadials, elevation, firstGateKm, gateKm } = scan;
  const nGates = end.reduce((a, b) => Math.max(a, b), 0);
  const level = levels(scan);
  const clear = sees && gatesWithin(scan, Uint16Array.from(sees, (km) => (km === 255 ? 9999 : km)));
  const deaf = Math.max(0, Math.round((DEAF_KM - firstGateKm) / gateKm + 0.5));
  const data = new Uint8Array(nRadials * nGates);
  for (let r = 0; r < nRadials; r++) {
    const from = r * scan.nGates;
    const to = r * nGates;
    const until = Math.min(end[r]!, clear ? clear[r]! : Infinity);
    data.fill(HIDDEN, to, to + Math.min(deaf, end[r]!));
    for (let g = deaf; g < until; g++) {
      const v = scan.data[from + g]!;
      if (v === FOLDED || keep[from + g] === CANT_TELL) data[to + g] = HIDDEN;
      else if (keep[from + g]) data[to + g] = level[v]!;
      else if (!sure && level[v]) data[to + g] = HIDDEN;
    }
    if (until < end[r]!) data.fill(HIDDEN, to + until, to + end[r]!);
  }
  const azimuths = Uint16Array.from(scan.azStart, (a) => (Math.round(a * 10) + 3600) % 3600);
  return { ...at, elevation, firstGateKm, gateKm, motion: null, nRadials, nGates, azimuths, ends: end, data };
}

/** Everything lies on the ground already: a gate's distance is the place's. */
const ON_THE_GROUND = { elevation: 0, firstGateKm: 0.5 / PER_KM, gateKm: 1 / PER_KM };
/** Weaker echo is either lifted to this or not drawn (rain.ts). */
const LEAST = 76;
const AZIMUTHS = Uint16Array.from({ length: DIRECTIONS }, (_, d) => d * 5);

/** The same for a look that rain.ts judged: dBZ on the ground, past the mountains. `scan` is its lowest one. */
export function cutJudged(at: { site: string; time: number; area: number }, scan: Level3Product, dbz: Float32Array, km: Float32Array): Piece {
  const ends = Uint16Array.from(km, (far) => Math.min(QUARTERS, Math.ceil(far * PER_KM)));
  const nGates = ends.reduce((a, b) => Math.max(a, b), 0);
  // Where rain has a hole because the radar's filter took it for the ground, NOAA's map shows. It's found in the rain
  // that is kept, against the raw scan.
  const raw = { ...scan, ...ON_THE_GROUND, nRadials: DIRECTIONS, nGates, azStart: Float32Array.from(AZIMUTHS, (a) => a / 10), azWidth: new Float32Array(DIRECTIONS).fill(0.5), data: new Uint8Array(DIRECTIONS * nGates) };
  const radial = azimuthIndex(scan);
  const over = gatesOver(scan);
  const keep = new Uint8Array(DIRECTIONS * nGates);
  for (let d = 0; d < DIRECTIONS; d++) {
    const r = radial[d * 5 + 2]!;
    for (let q = 0; q < nGates; q++) {
      const g = over[q]!;
      raw.data[d * nGates + q] = r >= 0 && g >= 0 ? scan.data[r * scan.nGates + g]! : 0;
      if (dbz[d * QUARTERS + q]! > -90) keep[d * nGates + q] = IS_WEATHER;
    }
  }
  markGaps(keep, raw);
  const data = new Uint8Array(DIRECTIONS * nGates);
  for (let d = 0; d < DIRECTIONS; d++) {
    for (let q = 0; q < ends[d]!; q++) {
      const i = d * nGates + q;
      const v = dbz[d * QUARTERS + q]!;
      const level = Math.round((v + 33) * 2);
      data[i] = Number.isNaN(v) || keep[i] === CANT_TELL ? HIDDEN : level >= LEAST ? Math.min(255, level) : 0;
    }
  }
  return { ...at, ...ON_THE_GROUND, motion: null, nRadials: DIRECTIONS, nGates, azimuths: AZIMUTHS, ends, data };
}

export const pack = (piece: Piece): Uint8Array => gzipSync(writePiece(piece), { level: 6 });
