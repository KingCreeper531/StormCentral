/**
 * The parts of the PMTiles format (version 3, public domain) our own map needs: one file that holds many tiles, with a
 * list at the start that says where each one is. The build (scripts/own-map) reads the world's file and writes small
 * ones; the app reads those by byte range. Works in browsers and Node.
 */

export interface Entry {
  /** Number of the first tile (tileId). */
  id: number;
  /** Where its data starts, from the start of the data part. */
  offset: number;
  length: number;
  /** How many tiles in a row share it; 0: it isn't a tile but a further list. */
  run: number;
}

export interface Header {
  rootOffset: number;
  rootLength: number;
  leafOffset: number;
  leafLength: number;
  dataOffset: number;
  dataLength: number;
  minZoom: number;
  maxZoom: number;
}

export const HEADER_BYTES = 127;
/** Readers get the header and the first list in one go: the two have to fit in this many bytes. */
export const START_BYTES = 16_384;

/** Tiles before zoom `z`: 1 + 4 + 16 + … */
const before = (z: number) => (4 ** z - 1) / 3;

/** A tile's number: all of a zoom after the one before it, neighbours near each other (a Hilbert curve). */
export function tileId(z: number, x: number, y: number): number {
  let d = 0;
  for (let s = 2 ** (z - 1); s >= 1; s /= 2) {
    const rx = x & s ? 1 : 0;
    const ry = y & s ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (!ry) {
      if (rx) {
        x = s - 1 - (x & (s - 1));
        y = s - 1 - (y & (s - 1));
      }
      [x, y] = [y, x];
    }
  }
  return before(z) + d;
}

export function tileOf(id: number): [z: number, x: number, y: number] {
  let z = 0;
  while (before(z + 1) <= id) z++;
  let t = id - before(z);
  let x = 0;
  let y = 0;
  for (let s = 1; s < 2 ** z; s *= 2) {
    const rx = Math.floor(t / 2) & 1;
    const ry = (t ^ rx) & 1;
    if (!ry) {
      if (rx) {
        x = s - 1 - x;
        y = s - 1 - y;
      }
      [x, y] = [y, x];
    }
    x += s * rx;
    y += s * ry;
    t = Math.floor(t / 4);
  }
  return [z, x, y];
}

/** The numbers, from and up to but without, of every tile of zoom `z` inside a tile farther out. They come in one row. */
export function idsUnder(z: number, [pz, px, py]: readonly [number, number, number]): [from: number, to: number] {
  const n = 4 ** (z - pz);
  const from = before(z) + (tileId(pz, px, py) - before(pz)) * n;
  return [from, from + n];
}

const MAGIC = [0x50, 0x4d, 0x54, 0x69, 0x6c, 0x65, 0x73, 3];

export function readHeader(bytes: Uint8Array): Header {
  if (bytes.length < HEADER_BYTES || MAGIC.some((b, i) => bytes[i] !== b)) throw new Error("Not a PMTiles 3 file");
  const v = new DataView(bytes.buffer, bytes.byteOffset, HEADER_BYTES);
  const at = (i: number) => Number(v.getBigUint64(i, true));
  return { rootOffset: at(8), rootLength: at(16), leafOffset: at(40), leafLength: at(48), dataOffset: at(56), dataLength: at(64), minZoom: bytes[100]!, maxZoom: bytes[101]! };
}

/** A list of tiles, unpacked. */
export function readEntries(bytes: Uint8Array): Entry[] {
  let at = 0;
  const next = () => {
    let n = 0;
    let k = 1;
    for (;;) {
      const b = bytes[at++];
      if (b === undefined) throw new Error("The list of tiles is cut off");
      n += (b & 127) * k;
      if (b < 128) return n;
      k *= 128;
    }
  };
  const count = next();
  const out: Entry[] = new Array(count);
  let id = 0;
  for (let i = 0; i < count; i++) out[i] = { id: (id += next()), offset: 0, length: 0, run: 0 };
  for (const e of out) e.run = next();
  for (const e of out) e.length = next();
  for (let i = 0; i < count; i++) {
    const n = next();
    out[i]!.offset = n === 0 && i > 0 ? out[i - 1]!.offset + out[i - 1]!.length : n - 1;
  }
  return out;
}

export function writeEntries(entries: readonly Entry[]): Uint8Array {
  const out: number[] = [];
  const put = (n: number) => {
    while (n > 127) {
      out.push((n % 128) | 128);
      n = Math.floor(n / 128);
    }
    out.push(n);
  };
  put(entries.length);
  entries.forEach((e, i) => put(e.id - (i ? entries[i - 1]!.id : 0)));
  for (const e of entries) put(e.run);
  for (const e of entries) put(e.length);
  entries.forEach((e, i) => {
    const last = entries[i - 1];
    put(last && e.offset === last.offset + last.length ? 0 : e.offset + 1);
  });
  return Uint8Array.from(out);
}

/** The entry that holds tile `id`, or that leads on to it. */
export function findEntry(entries: readonly Entry[], id: number): Entry | null {
  let lo = 0;
  let hi = entries.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (entries[mid]!.id <= id) lo = mid;
    else hi = mid - 1;
  }
  const e = entries[lo];
  if (!e || e.id > id) return null;
  return e.run === 0 || id < e.id + e.run ? e : null;
}

export interface FileInfo {
  minZoom: number;
  maxZoom: number;
  /** west, south, east, north */
  bounds: readonly [number, number, number, number];
  metadata: Record<string, unknown>;
}

/**
 * One file of packed vector tiles. `tiles` in the order of their numbers; equal ones next to each other or not are kept
 * one time. `gzip` packs the lists, `same` tells equal tiles by a short text (a checksum).
 */
export function writeFile(tiles: readonly { id: number; data: Uint8Array }[], info: FileInfo, gzip: (b: Uint8Array) => Uint8Array, same: (b: Uint8Array) => string): Uint8Array {
  const entries: Entry[] = [];
  const parts: Uint8Array[] = [];
  const seen = new Map<string, number>();
  let size = 0;
  for (const { id, data } of tiles) {
    const last = entries.at(-1);
    if (last && id <= last.id) throw new Error("Tiles out of order");
    const key = same(data);
    let offset = seen.get(key);
    if (offset === undefined) {
      seen.set(key, (offset = size));
      parts.push(data);
      size += data.length;
    }
    if (last && last.offset === offset && last.id + last.run === id) last.run++;
    else entries.push({ id, offset, length: data.length, run: 1 });
  }
  const root = gzip(writeEntries(entries));
  if (HEADER_BYTES + root.length > START_BYTES) throw new Error(`${entries.length} tiles are too many for one file`);
  const meta = gzip(new TextEncoder().encode(JSON.stringify(info.metadata)));
  const metaAt = HEADER_BYTES + root.length;
  const dataAt = metaAt + meta.length;
  const out = new Uint8Array(dataAt + size);
  const v = new DataView(out.buffer);
  out.set(MAGIC);
  const put = (i: number, n: number) => v.setBigUint64(i, BigInt(n), true);
  put(8, HEADER_BYTES);
  put(16, root.length);
  put(24, metaAt);
  put(32, meta.length);
  put(40, dataAt); // no further lists
  put(56, dataAt);
  put(64, size);
  put(72, tiles.length);
  put(80, entries.length);
  put(88, parts.length);
  out[96] = 1; // in the order of their numbers
  out[97] = 2; // lists gzipped
  out[98] = 2; // tiles gzipped
  out[99] = 1; // vector tiles
  out[100] = info.minZoom;
  out[101] = info.maxZoom;
  const [w, s, e, n] = info.bounds;
  [w, s, e, n].forEach((d, i) => v.setInt32(102 + i * 4, Math.round(d * 1e7), true));
  out[118] = info.minZoom;
  v.setInt32(119, Math.round(((w + e) / 2) * 1e7), true);
  v.setInt32(123, Math.round(((s + n) / 2) * 1e7), true);
  out.set(root, HEADER_BYTES);
  out.set(meta, metaAt);
  let at = dataAt;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
