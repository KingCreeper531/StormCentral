/**
 * The height of a place itself. The Blend's points are 2.5 km apart, so in the mountains a town in a valley lies far
 * below the grid's ground, and its temperatures have to be moved down to it. From the terrain tiles on AWS Open Data
 * (the ones the radar map shades its hills with): some 1,200 of them for the 48 states, fetched once.
 */
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { inflateSync } from "node:zlib";
import { COLS, fromPoint, keptSquares, SIDE as SQUARE } from "./grid";
import { get, inTurns } from "./load";

const TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
/** About 240 m a pixel in the US. */
const ZOOM = 9;
const SIDE = 256;
/** Where a place lies, in pixels of the whole world. */
const pixel = (lat: number, lon: number): [number, number] => {
  const n = 2 ** ZOOM * SIDE;
  return [Math.floor(((lon + 180) / 360) * n), Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n)];
};
const tileOf = (x: number, y: number) => `${ZOOM}-${Math.floor(x / SIDE)}-${Math.floor(y / SIDE)}.png`;
/** Tiles in memory (128 KB each). */
const KEEP = 100;

/** Heights in metres from a "terrarium" PNG: 8 bits of red, green and blue. */
export function readTile(b: Uint8Array): Int16Array {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 40 || view.getUint32(0) !== 0x89504e47 || view.getUint32(16) !== SIDE || view.getUint32(20) !== SIDE || b[24] !== 8 || b[25] !== 2 || b[28] !== 0) throw new Error("A tile of another kind");
  const parts: Uint8Array[] = [];
  for (let at = 8; at + 8 <= b.length; at += view.getUint32(at) + 12) if (view.getUint32(at + 4) === 0x49444154) parts.push(b.subarray(at + 8, at + 8 + view.getUint32(at)));
  const raw = inflateSync(Buffer.concat(parts));
  const line = SIDE * 3;
  const out = new Int16Array(SIDE * SIDE);
  const above = new Uint8Array(line);
  for (let y = 0; y < SIDE; y++) {
    const filter = raw[y * (line + 1)]!;
    const row = raw.subarray(y * (line + 1) + 1, (y + 1) * (line + 1));
    for (let i = 0; i < line; i++) {
      const left = i >= 3 ? row[i - 3]! : 0;
      const up = above[i]!;
      const corner = i >= 3 ? above[i - 3]! : 0;
      const guess = left + up - corner;
      const [dl, du, dc] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
      row[i] = row[i]! + [0, left, up, (left + up) >> 1, dl <= du && dl <= dc ? left : du <= dc ? up : corner][filter]!;
    }
    // The next row is told apart from this one; this one's own bytes aren't needed after that.
    above.set(row);
    for (let x = 0; x < SIDE; x++) out[y * SIDE + x] = Math.round(row[x * 3]! * 256 + row[x * 3 + 1]! + row[x * 3 + 2]! / 256 - 32768);
  }
  return out;
}

/** Fetches the tiles that aren't in `dir` yet. */
export async function loadHeights(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  const have = new Set(await readdir(dir));
  const need = new Set<string>();
  for (const id of keptSquares()) {
    // A square is 40 km wide and a tile about 60: its corners touch every tile it's on.
    for (const [i, j] of [[0, 0], [SQUARE, 0], [0, SQUARE], [SQUARE, SQUARE]] as const) need.add(tileOf(...pixel(...fromPoint((id % COLS) * SQUARE + i, Math.floor(id / COLS) * SQUARE + j))));
  }
  await inTurns([...need].filter((n) => !have.has(n)), 4, async (name) => {
    const b = await get(`${TILES}/${name.replaceAll("-", "/")}`);
    if (!b) return;
    readTile(b);
    await writeFile(path.join(dir, `${name}.part`), b);
    await rename(path.join(dir, `${name}.part`), path.join(dir, name));
  });
}

export class Heights {
  private readonly tiles = new Map<string, Promise<Int16Array | null>>();
  constructor(private readonly dir: string) {}

  /** Metres above the sea, or null where there is no tile. */
  async at(lat: number, lon: number): Promise<number | null> {
    const [x, y] = pixel(lat, lon);
    const name = tileOf(x, y);
    let tile = this.tiles.get(name);
    if (!tile) {
      tile = readFile(path.join(this.dir, name)).then(readTile).catch(() => null);
      this.tiles.set(name, tile);
      if (this.tiles.size > KEEP) this.tiles.delete(this.tiles.keys().next().value!);
      // It may still be on its way: the next one looks again.
      void tile.then((t) => t ?? this.tiles.delete(name));
    }
    const heights = await tile;
    // The tiles have the sea floor too.
    return heights && Math.max(-90, heights[(y % SIDE) * SIDE + (x % SIDE)]!);
  }
}
