/**
 * The height of a place itself. The Blend's points are 2.5 km apart, so in the mountains a town in a valley lies far
 * below the grid's ground, and its temperatures have to be moved down to it. From the terrain tiles on AWS Open Data
 * (the ones the radar map shades its hills with), kept on disk as they are asked for.
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { inflateSync } from "node:zlib";

const TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
/** About 120 m a pixel in the US. */
const ZOOM = 10;
const SIDE = 256;
/** A first answer for an area may wait this long; after that it goes by the grid's ground, and the next has the tile. */
const WAIT_MS = 400;
/** Tiles in memory (128 KB each). */
const KEEP = 200;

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

export class Heights {
  private readonly tiles = new Map<string, Promise<Int16Array>>();
  constructor(private readonly dir: string) {}

  private tile(id: string): Promise<Int16Array> {
    const kept = this.tiles.get(id);
    if (kept) return kept;
    const file = path.join(this.dir, `${id.replaceAll("/", "-")}.png`);
    const made = (async () => {
      const old = await readFile(file).catch(() => null);
      if (old) return readTile(old);
      const res = await fetch(`${TILES}/${id}.png`, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`${res.status} for a terrain tile`);
      const b = new Uint8Array(await res.arrayBuffer());
      const heights = readTile(b);
      await mkdir(this.dir, { recursive: true });
      const part = `${file}.${process.pid}.part`;
      await writeFile(part, b);
      await rename(part, file);
      return heights;
    })();
    this.tiles.set(id, made);
    if (this.tiles.size > KEEP) this.tiles.delete(this.tiles.keys().next().value!);
    // Not kept when it failed: the next one asks again.
    made.catch(() => this.tiles.delete(id));
    return made;
  }

  /** Metres above the sea, or null when it isn't known in time. */
  async at(lat: number, lon: number): Promise<number | null> {
    const n = 2 ** ZOOM * SIDE;
    const x = Math.floor(((lon + 180) / 360) * n);
    const y = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((r) => (timer = setTimeout(r, WAIT_MS, null)));
    const tile = await Promise.race([this.tile(`${ZOOM}/${Math.floor(x / SIDE)}/${Math.floor(y / SIDE)}`).catch(() => null), late]);
    clearTimeout(timer);
    // The tiles have the sea floor too.
    return tile && Math.max(-90, tile[(y % SIDE) * SIDE + (x % SIDE)]!);
  }
}
