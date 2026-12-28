/**
 * The USGS's pictures of Puerto Rico and the Virgin Islands end in plain white off the coast, for a mile or so, before
 * they are see-through as everywhere else. On the map that was a gray patch on the sea, easily taken for the radar.
 * Here it's cut out of a picture, so the world's picture underneath shows. Nowhere else: in Alaska it would find snow.
 */
import type { BBox } from "../geo";

/** West, south, east, north. */
const ISLANDS = [-68.1, 17.6, -64.4, 18.7] as const;

/** Whether the middle of the view is there: close in, the view is much smaller than the box. */
export function whiteEdged({ west, south, east, north }: BBox): boolean {
  const lat = (south + north) / 2;
  const lon = ((((west + east) / 2 + 180) % 360) + 360) % 360 - 180;
  return lon >= ISLANDS[0] && lat >= ISLANDS[1] && lon <= ISLANDS[2] && lat <= ISLANDS[3];
}

/** As white as this. A picture saved as JPEG isn't quite white all over. */
const WHITE = 250;
/** The edge goes through many tiles, so on land what's less than this many pixels is a roof at the tile's border. At sea a corner of the edge is as likely, and nobody misses a wave. */
const LEAST = { land: 200, sea: 6 } as const;
/** JPEG smears the edge over the squares of 8 pixels it goes through: what's still bright this close to it goes too, and a thin line of whatever it is. */
const SMEAR = { bright: 200, far: 10, line: 2 } as const;

/** Whether most of what isn't white is water, bluer than it is red, or there is nothing else. */
function atSea(data: Uint8ClampedArray): boolean {
  let blue = 0;
  for (let i = 0; i < data.length; i += 4 * 7) if (data[i + 3] === 255 && data[i]! < WHITE) blue += data[i + 2]! > data[i]! + 10 ? 1 : -1;
  return blue >= 0;
}

/** Makes white that reaches the border of a square picture (RGBA) see-through. False: there was none, and nothing changed. */
export function cutWhiteEdge(data: Uint8ClampedArray, size: number): boolean {
  const white = (i: number) => data[4 * i + 3] === 255 && data[4 * i]! >= WHITE && data[4 * i + 1]! >= WHITE && data[4 * i + 2]! >= WHITE;
  /** The pixels beside one. */
  const each = (i: number, visit: (i: number) => void) => {
    const x = i % size;
    if (x > 0) visit(i - 1);
    if (x < size - 1) visit(i + 1);
    if (i >= size) visit(i - size);
    if (i < size * (size - 1)) visit(i + size);
  };
  const seen = new Uint8Array(size * size);
  const cut: number[] = [];
  const least = atSea(data) ? LEAST.sea : LEAST.land;
  const from = (start: number) => {
    if (seen[start] || !white(start)) return;
    const area = [start];
    seen[start] = 1;
    const reach = (i: number) => {
      if (seen[i] || !white(i)) return;
      seen[i] = 1;
      area.push(i);
    };
    for (let k = 0; k < area.length; k++) each(area[k]!, reach);
    if (area.length >= least) for (const i of area) cut.push(i);
  };
  for (let k = 0; k < size; k++) for (const i of [k, size * (size - 1) + k, size * k, size * k + size - 1]) from(i);
  let rim = cut;
  for (const i of cut) data[4 * i + 3] = 0;
  for (let step = 0; step < SMEAR.far + SMEAR.line; step++) {
    const least = step < SMEAR.far ? SMEAR.bright : 0;
    // The thin line goes around all that's gone by then.
    if (step === SMEAR.far) rim = cut;
    const next: number[] = [];
    for (const i of rim)
      each(i, (j) => {
        if (data[4 * j + 3] === 0 || Math.min(data[4 * j]!, data[4 * j + 1]!, data[4 * j + 2]!) < least) return;
        data[4 * j + 3] = 0;
        next.push(j);
      });
    for (const i of next) cut.push(i);
    rim = next;
  }
  return cut.length > 0;
}
