/**
 * The elevation tiles made fit for a weather map, before MapLibre shades them or bends the map over them.
 *
 * Two things in the free tiles (lib/map/style TERRAIN_SOURCE) are right for an atlas and wrong here:
 * - They go on down to the sea floor. The sea shows its surface, so in 3D the water beside a coast sank by up to
 *   thousands of metres, radar and warnings with it, and over the satellite map undersea canyons were shaded like
 *   mountains. The sea is held at its surface.
 * - Zoomed out, the shores of many reservoirs have single wild values (Lake Thunderbird at Norman, Oklahoma: 916 m and
 *   -261 m where the lake is at 323 m), left by how the tiles were shrunk. They stood on the plains as dashes in the
 *   shading and as spires in 3D. One that sticks out from ground that otherwise agrees is replaced by its surroundings.
 *
 * Pure; components/map/elevation-protocol.ts fetches the tiles and hands them to MapLibre.
 */

/** Everything lower counts as sea and is held here, a little under 0 so that polders (the lowest is at -7 m) keep their shape. */
export const SEA_LEVEL = -12;

/** Dry land lower than that: a box around it (west, south, east, north) and its lowest point. */
const LOWLANDS: readonly (readonly [number, number, number, number, number])[] = [
  [-117.4, 35.6, -116.4, 36.9, -86], // Death Valley
  [-116.4, 32.4, -115.1, 33.8, -72], // Salton Sea and the Imperial Valley
  [35.2, 30.4, 35.9, 33, -432], // Dead Sea and the Jordan valley
  [46, 36.4, 55, 48.5, -29], // the Caspian shore
  [26, 28.6, 29.5, 30.6, -134], // Qattara
  [40, 11.2, 42.6, 14.9, -157], // Danakil and Lake Assal
  [88.4, 42.2, 90.6, 43.3, -155], // Turpan
  [-68.6, -49.8, -68, -49.3, -106], // Laguna del Carbón
];

/** A pixel counts as wild when it is this far (metres) beyond all four neighbours… */
const WILD = 30;

// Heights are kept as the tiles have them: whole 256ths of a metre above -32768 m.
const units = (metres: number) => Math.round((metres + 32768) * 256);
const SEA = units(SEA_LEVEL);

const lonAt = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
const latAt = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;

const near = new Int32Array(8);
const far = new Int32Array(4);
/** The middle of the eight around a pixel where the ground there agrees with itself much better than with the pixel, else the pixel. */
function mended(h: Int32Array, x: number, y: number, size: number): number {
  const i = y * size + x;
  let k = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) near[k++] = h[i + dy * size + dx]!;
  near.sort();
  const middle = (near[3]! + near[4]!) >> 1;
  // On a real peak or in a real pit the ground goes on falling or rising farther out.
  const FAR = 3;
  far[0] = h[y * size + Math.max(0, x - FAR)]!;
  far[1] = h[y * size + Math.min(size - 1, x + FAR)]!;
  far[2] = h[Math.max(0, y - FAR) * size + x]!;
  far[3] = h[Math.min(size - 1, y + FAR) * size + x]!;
  far.sort();
  const lie = Math.abs(middle - ((far[1]! + far[2]!) >> 1));
  // Another wild one or two may be among the eight: the two highest and the two lowest don't count.
  return Math.abs(h[i]! - middle) > WILD * 256 + 2 * (near[5]! - near[2]!) + 2 * lie ? middle : h[i]!;
}

/** Goes over the tile once, forwards or backwards, and mends every pixel that sticks out. True when there were any. */
function mendAll(h: Int32Array, size: number, step: 1 | -1): boolean {
  const wild = WILD * 256;
  const [from, to] = step > 0 ? [1, size - 1] : [size - 2, 0];
  let any = false;
  for (let y = from; y !== to; y += step)
    for (let x = from, i = y * size + from; x !== to; x += step, i += step) {
      const v = h[i]!;
      const left = h[i - 1]!;
      if (v - left > wild) {
        if (v - h[i + 1]! <= wild || v - h[i - size]! <= wild || v - h[i + size]! <= wild) continue;
      } else if (left - v > wild) {
        if (h[i + 1]! - v <= wild || h[i - size]! - v <= wild || h[i + size]! - v <= wild) continue;
      } else continue;
      const better = mended(h, x, y, size);
      if (better === v) continue;
      h[i] = better;
      any = true;
    }
  return any;
}

/** Cleans one tile's pixels (RGBA, Terrarium encoding) in place. False when nothing had to change. */
export function cleanElevation(px: Uint8ClampedArray, size: number, tile: { z: number; x: number; y: number }): boolean {
  const n = size * size;
  const h = new Int32Array(n);
  let changed = false;
  let lowest = Infinity;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const v = (px[p]! << 16) | (px[p + 1]! << 8) | px[p + 2]!;
    h[i] = v;
    if (v < lowest) lowest = v;
  }

  if (lowest < SEA) {
    const lows = lowlandsIn(tile, size);
    for (let y = 0, i = 0; y < size; y++)
      for (let x = 0; x < size; x++, i++) {
        if (h[i]! >= SEA) continue;
        let floor = SEA;
        for (const l of lows) if (x >= l.x0 && x < l.x1 && y >= l.y0 && y < l.y1) floor = Math.min(floor, l.floor);
        if (h[i]! < floor) {
          h[i] = floor;
          changed = true;
        }
      }
  }

  // There and back: of two wild ones side by side, the second only sticks out once the first is mended.
  if (mendAll(h, size, 1)) {
    mendAll(h, size, -1);
    changed = true;
  }

  if (changed)
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const v = h[i]!;
      px[p] = v >> 16;
      px[p + 1] = (v >> 8) & 255;
      px[p + 2] = v & 255;
    }
  return changed;
}

/** The lowlands in a tile, as boxes of its pixels. */
function lowlandsIn({ z, x, y }: { z: number; x: number; y: number }, size: number) {
  const [west, east, north, south] = [lonAt(x, z), lonAt(x + 1, z), latAt(y, z), latAt(y + 1, z)];
  return LOWLANDS.filter(([w, s, e, n]) => w < east && e > west && s < north && n > south).map(([w, s, e, n, lowest]) => {
    const px = (lon: number) => Math.round((((lon + 180) / 360) * 2 ** z - x) * size);
    const py = (lat: number) => {
      const r = (lat * Math.PI) / 180;
      return Math.round((((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * 2 ** z - y) * size);
    };
    return { x0: px(w), x1: px(e), y0: py(n), y1: py(s), floor: units(lowest) };
  });
}
