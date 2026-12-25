/**
 * What FEMA's flood map says about each spot of a square of ground, as one number a spot. The server works it out once
 * a square (lib/server/flood-zones.ts), and the browser draws it in every look and at every zoom (draw.ts).
 */


/** The squares: web map tiles of one zoom, so one saved copy serves every zoom. About 5 m a spot in the US, finer than FEMA's own accuracy. */
export const MASK_ZOOM = 13;
export const MASK_SIZE = 1024;

export interface Mask {
  zones: Uint8Array;
  /** It has holes where FEMA should have a map (fema.ts): worth asking again sooner. */
  unsure?: boolean;
}
/** The other way round, with the part of the tile. */
export const xOf = (lon: number, z = MASK_ZOOM) => ((lon + 180) / 360) * 2 ** z;
export const yOf = (lat: number, z = MASK_ZOOM) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z;

/** The square again as a grid of coarse cells, each with one bit for every zone in it: which are in view, without looking at every spot. */
export const CELLS = 32;

/** The zones (bits) in a part of a square, given in parts of its side. */
export function zonesIn(cells: Uint8Array, west: number, north: number, east: number, south: number): number {
  const first = (v: number) => Math.min(CELLS - 1, Math.max(0, Math.floor(v * CELLS)));
  const last = (v: number) => Math.min(CELLS - 1, Math.max(0, Math.ceil(v * CELLS) - 1));
  let bits = 0;
  for (let y = first(north); y <= last(south); y++) for (let x = first(west); x <= last(east); x++) bits |= cells[y * CELLS + x]!;
  return bits;
}
