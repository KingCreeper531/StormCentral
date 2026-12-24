/**
 * What FEMA's flood map says about each spot of a square of ground, as one number a spot. The server works it out once
 * a square (lib/server/flood-zones.ts), and the browser draws it in every look and at every zoom (draw.ts).
 */
export const ZONE = {
  /** FEMA has mapped it, and it isn't one of the others. */
  other: 0,
  /** A Special Flood Hazard Area: the zones that start with A and V. */
  high: 1,
  /** Zone X with a levee in its description. */
  levee: 2,
  /** Zone D, and anything else that isn't an answer. */
  unknown: 3,
  /** No digital map. */
  none: 4,
} as const;
export type Zone = (typeof ZONE)[keyof typeof ZONE];
const ZONES = 5;

/** The squares: web map tiles of one zoom, so one saved copy serves every zoom. About 5 m a spot in the US, finer than FEMA's own accuracy. */
export const MASK_ZOOM = 13;
export const MASK_SIZE = 1024;
/** Flood zones show from here. FEMA's server has none farther out either. */
export const FLOOD_MIN_ZOOM = 13;

/** How the patterns are colored: for the dark map, the light ones, or photographs of the ground. */
export type Look = "dark" | "light" | "photo";

export interface Mask {
  zones: Uint8Array;
  /** It has holes where FEMA should have a map (fema.ts): worth asking again sooner. */
  unsure?: boolean;
}

/** Where FEMA maps: the states, Puerto Rico and the Virgin Islands, Guam and the Northern Marianas, American Samoa. West, south, east, north. */
const FEMA_MAPS: readonly (readonly [number, number, number, number])[] = [
  [-125, 24.3, -66.8, 49.5],
  [-180, 51, -129.9, 71.5],
  [172, 51, 180, 53.5],
  [-160.6, 18.8, -154.7, 22.4],
  [-68, 17.6, -64.5, 18.6],
  [144.5, 13.1, 146.2, 20.6],
  [-171.2, -14.7, -168, -10.9],
];

export const lonOf = (x: number, z = MASK_ZOOM) => (x / 2 ** z) * 360 - 180;
export const latOf = (y: number, z = MASK_ZOOM) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;
/** The other way round, with the part of the tile. */
export const xOf = (lon: number, z = MASK_ZOOM) => ((lon + 180) / 360) * 2 ** z;
export const yOf = (lat: number, z = MASK_ZOOM) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z;

/** Whether FEMA may have a map of any of this square. */
export function femaMaps(x: number, y: number): boolean {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= 2 ** MASK_ZOOM || y >= 2 ** MASK_ZOOM) return false;
  const west = lonOf(x);
  const east = lonOf(x + 1);
  const north = latOf(y);
  const south = latOf(y + 1);
  return FEMA_MAPS.some(([w, s, e, n]) => east > w && west < e && north > s && south < n);
}

/** A square without any map. */
export const unmapped = (): Mask => ({ zones: new Uint8Array(MASK_SIZE * MASK_SIZE).fill(ZONE.none) });

/**
 * Runs of the same zone, row after row: the zone in the first three bits, then the length less one, seven bits a byte
 * after the first four. A typical square is 2 to 10 KB, half of that zipped.
 */
export function packZones(zones: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < zones.length; ) {
    const zone = zones[i]!;
    let end = i + 1;
    while (end < zones.length && zones[end] === zone) end++;
    let rest = end - i - 1;
    let byte = zone | ((rest & 15) << 3);
    rest >>= 4;
    while (rest) {
      out.push(byte | 128);
      byte = rest & 127;
      rest >>= 7;
    }
    out.push(byte);
    i = end;
  }
  return Uint8Array.from(out);
}

/** Throws on anything that isn't exactly one square: a cut-off answer must never look like "no risk". */
export function unpackZones(packed: Uint8Array): Uint8Array {
  const zones = new Uint8Array(MASK_SIZE * MASK_SIZE);
  let at = 0;
  for (let i = 0; i < packed.length; ) {
    let byte = packed[i++]!;
    const zone = byte & 7;
    let length = (byte >> 3) & 15;
    for (let shift = 4; byte & 128; shift += 7) {
      if (i >= packed.length || shift > 25) throw new Error("Flood zones: cut off");
      byte = packed[i++]!;
      length |= (byte & 127) << shift;
    }
    const end = at + length + 1;
    if (zone >= ZONES || end > zones.length) throw new Error("Flood zones: not a square");
    zones.fill(zone, at, end);
    at = end;
  }
  if (at !== zones.length) throw new Error("Flood zones: cut off");
  return zones;
}

/** The square again as a grid of coarse cells, each with one bit for every zone in it: which are in view, without looking at every spot. */
export const CELLS = 32;
export function cellsOf(zones: Uint8Array): Uint8Array {
  const cells = new Uint8Array(CELLS * CELLS);
  const side = MASK_SIZE / CELLS;
  for (let y = 0, i = 0; y < MASK_SIZE; y++) {
    const row = Math.floor(y / side) * CELLS;
    for (let x = 0; x < MASK_SIZE; x++, i++) cells[row + Math.floor(x / side)]! |= 1 << zones[i]!;
  }
  return cells;
}

/** The zones (bits) in a part of a square, given in parts of its side. */
export function zonesIn(cells: Uint8Array, west: number, north: number, east: number, south: number): number {
  const first = (v: number) => Math.min(CELLS - 1, Math.max(0, Math.floor(v * CELLS)));
  const last = (v: number) => Math.min(CELLS - 1, Math.max(0, Math.ceil(v * CELLS) - 1));
  let bits = 0;
  for (let y = first(north); y <= last(south); y++) for (let x = first(west); x <= last(east); x++) bits |= cells[y * CELLS + x]!;
  return bits;
}
