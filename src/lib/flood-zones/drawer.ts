import { LruCache } from "../lru";
import { gunzipIfNeeded } from "../pro/nexrad/gzip";
import { drawTile, TILE, type Square } from "./draw";
import { MASK_SIZE, MASK_ZOOM } from "./mask";
import { cellsOf, unpackZones } from "./mask-pack";
import type { Look } from "./shown";

/**
 * Keeps the squares and draws tiles from them. Runs in the worker, or on the page where that can't start. Unpacked, a
 * square is a megabyte: only the ones just used stay that way.
 */
const packed = new LruCache<Uint8Array>({ maxEntries: 400, maxBytes: 8_000_000, sizeOf: (b) => b.length });
const open = new LruCache<Square>({ maxEntries: 24 });

/** The square may be up to about a megabyte; anything longer isn't one. */
const MOST = MASK_SIZE * MASK_SIZE * 2;

async function unpack(key: string, bytes: Uint8Array): Promise<Square> {
  const zones = unpackZones(await gunzipIfNeeded(bytes, MOST));
  const square = { zones, cells: cellsOf(zones) };
  open.set(key, square);
  return square;
}

/** Takes in a square as the server sent it. Answers with which zones are where, roughly (mask-pack.ts `cellsOf`). */
export async function addSquare(key: string, bytes: Uint8Array): Promise<Uint8Array> {
  const { cells } = await unpack(key, bytes);
  packed.set(key, bytes);
  return cells;
}

/** A map tile, or null when none of its square has anything to draw. Throws when the square isn't here. */
export async function drawSquare(z: number, x: number, y: number, look: Look, ratio: number): Promise<ImageBitmap | null> {
  const parts = 2 ** (z - MASK_ZOOM);
  const key = `${Math.floor(x / parts)}/${Math.floor(y / parts)}`;
  let square = open.get(key);
  if (!square) {
    const bytes = packed.get(key);
    if (!bytes) throw new Error("Flood zones: square not loaded");
    square = await unpack(key, bytes);
  }
  const image = drawTile(square, z, x, y, look, ratio);
  return image && createImageBitmap(new ImageData(image, TILE * ratio, TILE * ratio));
}
