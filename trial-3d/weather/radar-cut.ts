/** What the radar sees falling around the map's middle: a small square of NOAA's grid. Numbers only, no drawing. */
export interface RadarCut {
  /** When the radars looked, epoch ms (the older one of both maps). */
  time: number;
  /** The square's northwest corner and the size of a cell, degrees. */
  west: number;
  north: number;
  cell: number;
  /** Cells a side. */
  size: number;
  /** Row by row from the north: tenths of a millimeter an hour (water), `NO_RADAR` where none looks. */
  rate: number[];
  kind: number[];
}

export const NO_RADAR = 255;
export const NOTHING = 0;
export const RAIN = 1;
export const SNOW = 2;
export const HAIL = 3;

/** NOAA's own numbers for what falls (MRMS "PrecipFlag"): 3 is snow, 7 hail, the others kinds of rain. Below 0: not seen. */
export const kindOf = (flag: number) => (flag <= 0 ? NOTHING : flag === 3 ? SNOW : flag === 7 ? HAIL : RAIN);

/** Older than this, nothing falls on the map: a shower has moved on by then. */
export const OLDEST_MS = 15 * 60_000;
/** Less than this (tenths of a millimeter an hour) often doesn't reach the ground. */
export const LEAST = 2;

export interface Falling {
  kind: typeof RAIN | typeof SNOW | typeof HAIL;
  /** 0 to 1: the share of the drops that's drawn. */
  share: number;
}

/** How many of the drops, by how much falls: 0.2 mm an hour a few, from 25 on all of them. Snow holds less water, so all of its flakes from 5 on. */
export function shareOf(rate: number, kind: number): number {
  if (rate < LEAST || rate === NO_RADAR || kind === NOTHING) return 0;
  const full = kind === SNOW ? 50 : 250;
  return Math.min(1, 0.12 + 0.88 * Math.sqrt(rate / full));
}

/** What falls at a place, or null: nothing, no radar, outside the square, or too long ago. */
export function fallingAt(cut: RadarCut | null, lat: number, lon: number, now: number): Falling | null {
  if (!cut || now - cut.time > OLDEST_MS || now < cut.time - 60_000) return null;
  const x = Math.floor((lon - cut.west) / cut.cell);
  const y = Math.floor((cut.north - lat) / cut.cell);
  if (x < 0 || y < 0 || x >= cut.size || y >= cut.size) return null;
  const i = y * cut.size + x;
  const share = shareOf(cut.rate[i]!, cut.kind[i]!);
  return share ? { kind: cut.kind[i] as Falling["kind"], share } : null;
}
