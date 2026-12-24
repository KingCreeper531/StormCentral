import { gzipSync } from "node:zlib";
import type { Level3Product } from "@/lib/pro/nexrad/level3";
import { slantRange } from "@/lib/pro/nexrad/sweep";
import { HIDDEN, LOWEST_LEVEL, writePiece, type Piece } from "@/lib/radar/joined";
import { DIRECTIONS } from "./area";
import { FILTERED } from "./clean";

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
/** Right beside the antenna there's never anything in a scan, km: it can't listen yet while its own pulse goes out. */
const DEAF_KM = 2;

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
      if (v === FOLDED || keep[from + g] === FILTERED) data[to + g] = HIDDEN;
      else if (keep[from + g]) data[to + g] = level[v]!;
      else if (!sure && level[v]) data[to + g] = HIDDEN;
    }
    if (until < end[r]!) data.fill(HIDDEN, to + until, to + end[r]!);
  }
  const azimuths = Uint16Array.from(scan.azStart, (a) => (Math.round(a * 10) + 3600) % 3600);
  return { ...at, elevation, firstGateKm, gateKm, motion: null, nRadials, nGates, azimuths, ends: end, data };
}

export const pack = (piece: Piece): Uint8Array => gzipSync(writePiece(piece), { level: 6 });
