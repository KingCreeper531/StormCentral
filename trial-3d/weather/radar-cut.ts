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
  /** The air's temperature there now, when it's known: it settles `UNSURE`. */
  celsius?: number;
}

export const NO_RADAR = 255;
export const NOTHING = 0;
export const RAIN = 1;
export const SNOW = 2;
export const HAIL = 3;
/** Rain by NOAA's map, but close to freezing. */
export const UNSURE = 4;

/**
 * NOAA's own numbers for what falls (MRMS "PrecipFlag"): 3 is snow, 7 hail, the others kinds of rain. Below 0: not seen.
 * Its 10 ("cool" rain) is as often snow. At three moments in December 2026 (check-kind.ts), where airports reported one or the other and
 * the radar showed something:
 *
 *   | NOAA says | airports with snow | with rain |
 *   | 3         | 118                | 1         |
 *   | 1         | 2                  | 275       |
 *   | 10        | 39                 | 37        |
 */
export const kindOf = (flag: number) => (flag <= 0 ? NOTHING : flag === 3 ? SNOW : flag === 7 ? HAIL : flag === 10 ? UNSURE : RAIN);

/** Of the 10s all 20 up to 0.5 °C were snow and all 19 from 2.5 °C on rain; between them (36) it was both, and then we don't say. Taken from those same three moments, so it's a first guess. */
const settle = (kind: number, celsius: number | undefined) => (kind !== UNSURE || celsius === undefined ? kind : celsius <= 0.5 ? SNOW : celsius >= 2.5 ? RAIN : UNSURE);

/** Older than this, nothing falls on the map: a shower has moved on by then. */
export const OLDEST_MS = 15 * 60_000;
/** Less than this (tenths of a millimeter an hour) often doesn't reach the ground. */
export const LEAST = 2;

export interface Falling {
  kind: typeof RAIN | typeof SNOW | typeof HAIL | typeof UNSURE;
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
  const kind = settle(cut.kind[i]!, cut.celsius);
  const share = shareOf(cut.rate[i]!, kind);
  return share ? { kind: kind as Falling["kind"], share } : null;
}

/** The line beside it: what falls at a place, and how old the radar's picture is. Never "nothing" where nobody looked, or when it's too old to say. */
export function sayFalling(cut: RadarCut, lat: number, lon: number, now: number): string {
  const minutes = Math.max(0, Math.round((now - cut.time) / 60_000));
  const age = minutes ? `${minutes} min ago` : "just now";
  if (now - cut.time > OLDEST_MS) return `NOAA radar is ${minutes} min old, too old to show rain or snow`;
  const [x, y] = [Math.floor((lon - cut.west) / cut.cell), Math.floor((cut.north - lat) / cut.cell)];
  if (x < 0 || y < 0 || x >= cut.size || y >= cut.size || cut.rate[y * cut.size + x] === NO_RADAR) return "No radar looks here";
  const f = fallingAt(cut, lat, lon, now);
  return `${f ? { [RAIN]: "Rain", [SNOW]: "Snow", [HAIL]: "Hail", [UNSURE]: "Rain or snow" }[f.kind] : "No rain or snow on radar here"} · NOAA radar, ${age}`;
}

/** Rain from this many dBZ on, as "Rain now" counts (WET_DBZ in lib/radar/reading.ts); snow is much fainter on radar. */
export const RAIN_DBZ = 20;
export const SNOW_DBZ = 5;

/**
 * What falls by what the app has anyway: the radar picture on the screen (dBZ, NaN for no echo) and the place's
 * temperature. Up to 0.5 °C it's snow, from 2.5 °C on rain, and between them or without a temperature nobody says. README.md has how
 * often that's right.
 */
export function fallingFrom(dbz: number, celsius: number | null): Falling | null {
  const kind = settle(UNSURE, celsius ?? undefined) as typeof RAIN | typeof SNOW | typeof UNSURE;
  const least = kind === SNOW ? SNOW_DBZ : RAIN_DBZ;
  return dbz >= least ? { kind, share: Math.min(1, 0.2 + (0.8 * (dbz - least)) / 30) } : null;
}
