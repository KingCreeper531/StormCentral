/**
 * Our own heights of the ground in the United States: the free elevation tiles (./style TERRAIN_SOURCE) cleaned
 * (./elevation), rounded to what can be seen and packed as WebP, a third of their size, and a zoom finer. Built once by
 * scripts/own-map/ground.ts, because mountains don't move. How they lie in storage:
 *
 *   ground.json                 which folder is in use, and the squares of zoom 10 there are
 *   ground-1/top.bin            zoom 4 to 6
 *   ground-1/f/{x}-{y}.bin      zoom 7 to 10 of one square of zoom 7
 *   ground-1/c/{x}-{y}.bin      zoom 11 to 13 of one square of zoom 10
 *
 * The files are PMTiles, read as those of our own map (../own-map/tiles). A tile of zoom 13 that isn't there is flat: the
 * one before it says the same within a metre, and is drawn larger. Everything else that isn't there or doesn't come is
 * the free source's. Pure; components/map/elevation-protocol.ts gives the heights to MapLibre.
 */
import { cellOf, covers, type Cover } from "../own-map/cells";
import { findEntry, readEntries, readHeader, START_BYTES, tileId, type Entry } from "../own-map/pmtiles";
import type { Pixels } from "./elevation-tiles";

export const GROUND_ZOOMS = { top: [4, 5, 6], far: [7, 8, 9, 10], close: [11, 12, 13] } as const;
/** The finest there is, one more than the free tiles are asked for. */
export const GROUND_MAX_ZOOM = 13;
export const GROUND_FOLDER = /^ground-\d+$/;

export interface GroundNote {
  version: 1;
  folder: string;
  cover: Cover;
}
export function readGround(raw: unknown): GroundNote | null {
  const n = raw as Partial<GroundNote> | null;
  if (!n || n.version !== 1 || typeof n.folder !== "string" || !GROUND_FOLDER.test(n.folder) || !n.cover || typeof n.cover !== "object") return null;
  return { version: 1, folder: n.folder, cover: n.cover };
}

/** Whether any of our squares is in a tile. */
export function hasGround(cover: Cover, z: number, x: number, y: number): boolean {
  if (z >= 10) return covers(cover, cellOf(z, x, y));
  // The cover is kept by squares of zoom 6.
  if (z <= 6) return Object.keys(cover).some((k) => k.split("-").every((v, i) => Number(v) >> (6 - z) === [x, y][i]));
  const n = 2 ** (10 - z);
  for (let dx = 0; dx < n; dx++) for (let dy = 0; dy < n; dy++) if (covers(cover, [x * n + dx, y * n + dy])) return true;
  return false;
}

/** The file a tile is in. */
export function groundFile(z: number, x: number, y: number): string {
  if (z <= 6) return "top.bin";
  if (z <= 10) return `f/${x >> (z - 7)}-${y >> (z - 7)}.bin`;
  return `c/${cellOf(z, x, y).join("-")}.bin`;
}

/** So long without an answer, and the free source is asked instead. */
export const TOO_LONG_MS = 2500;
/** Waited in so many pieces: while the page opens the browser is busy for seconds, and answers that are there already can't be read. One long wait would be over first, and everything asked for twice. */
const PIECES = 5;
/** So many failures one after another, and ours isn't asked any more until the page is opened again. */
const FAILURES = 3;
const LISTS = 40;

interface File {
  entries: Entry[];
  dataOffset: number;
  start: Uint8Array;
}

export class OwnGround {
  private note: Promise<GroundNote | null> | null = null;
  private readonly files = new Map<string, Promise<File>>();
  private failures = 0;
  private failedAt = -Infinity;

  constructor(
    private readonly setup: {
      base: string;
      fetch: (url: string, init?: RequestInit) => Promise<Response>;
      unzip: (data: Uint8Array) => Promise<Uint8Array>;
      wait?: (ms: number) => Promise<void>;
      now?: () => number;
    },
  ) {}

  /** The WebP of a tile; "flat" where the one a zoom before says it all; null where the free source has to be asked. */
  async tile(z: number, x: number, y: number, signal: AbortSignal): Promise<Uint8Array | "flat" | null> {
    if (z < GROUND_ZOOMS.top[0] || z > GROUND_MAX_ZOOM || this.failures >= FAILURES) return null;
    const wait = this.setup.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    const slow = async () => {
      for (let i = 0; i < PIECES; i++) await wait(TOO_LONG_MS / PIECES);
      return "slow" as const;
    };
    try {
      const got = await Promise.race([this.look(z, x, y, signal), slow()]);
      if (got === "slow") throw new Error("Too slow");
      this.failures = 0;
      return got;
    } catch (err) {
      if (signal.aborted) throw err;
      // A map asks for a dozen at once: a busy moment that holds them all up is one failure, not a dozen.
      const now = (this.setup.now ?? Date.now)();
      if (now - this.failedAt >= TOO_LONG_MS) {
        this.failures++;
        this.failedAt = now;
      }
      return null;
    }
  }

  private async look(z: number, x: number, y: number, signal: AbortSignal): Promise<Uint8Array | "flat" | null> {
    this.note ??= this.ask().catch((err) => {
      this.note = null; // Asked again with the next tile.
      throw err;
    });
    const note = await this.note;
    if (!note) {
      this.failures = FAILURES;
      return null;
    }
    if (!hasGround(note.cover, z, x, y)) return null;
    const path = `${note.folder}/${groundFile(z, x, y)}`;
    const file = await this.file(path);
    const e = findEntry(file.entries, tileId(z, x, y));
    if (!e) return z === GROUND_MAX_ZOOM ? "flat" : null;
    const from = file.dataOffset + e.offset;
    return from + e.length <= file.start.length ? file.start.subarray(from, from + e.length) : this.piece(path, from, e.length, signal);
  }

  private async ask(): Promise<GroundNote | null> {
    const res = await this.setup.fetch(`${this.setup.base}/ground.json`);
    return res.ok ? readGround(await res.json()) : null;
  }

  /** Tiles of a file share its list, so nobody's leaving stops it. */
  private file(path: string): Promise<File> {
    const kept = this.files.get(path);
    if (kept) return kept;
    const read = async (): Promise<File> => {
      const start = await this.piece(path, 0, START_BYTES);
      const h = readHeader(start);
      return { entries: readEntries(await this.setup.unzip(start.slice(h.rootOffset, h.rootOffset + h.rootLength))), dataOffset: h.dataOffset, start };
    };
    const asked = read();
    this.files.set(path, asked);
    asked.catch(() => this.files.delete(path));
    if (this.files.size > LISTS) this.files.delete(this.files.keys().next().value!);
    return asked;
  }

  private async piece(path: string, from: number, length: number, signal?: AbortSignal): Promise<Uint8Array> {
    const res = await this.setup.fetch(`${this.setup.base}/${path}`, { headers: { Range: `bytes=${from}-${from + length - 1}` }, ...(signal && { signal }) });
    if (res.status !== 206 && res.status !== 200) throw new Error(`${res.status} for ${path}`);
    const all = new Uint8Array(await res.arrayBuffer());
    const data = res.status === 200 ? all.subarray(from, from + length) : all;
    if (from > 0 && data.length !== length) throw new Error(`${path} is cut off`);
    return data;
  }
}

const height = (px: Uint8ClampedArray, i: number) => (px[i]! << 16) | (px[i + 1]! << 8) | px[i + 2]!;

/** A quarter of a tile, `ox` and `oy` 0 or 1, drawn as large as the whole: smooth between its heights. */
export function quarter(px: Uint8ClampedArray, size: number, ox: number, oy: number): Pixels {
  const out = new Uint8ClampedArray(px.length) as Pixels;
  const half = size / 2;
  const last = size - 1;
  const place = (o: number, i: number) => Math.min(last, Math.max(0, o * half + (i + 0.5) / 2 - 0.5));
  for (let y = 0, p = 0; y < size; y++) {
    const v = place(oy, y);
    const y0 = Math.floor(v);
    const a = y0 * size;
    const b = Math.min(last, y0 + 1) * size;
    const f = v - y0;
    for (let x = 0; x < size; x++, p += 4) {
      const u = place(ox, x);
      const x0 = Math.floor(u);
      const x1 = Math.min(last, x0 + 1);
      const g = u - x0;
      const h = Math.round((height(px, (a + x0) * 4) * (1 - g) + height(px, (a + x1) * 4) * g) * (1 - f) + (height(px, (b + x0) * 4) * (1 - g) + height(px, (b + x1) * 4) * g) * f);
      out[p] = h >> 16;
      out[p + 1] = (h >> 8) & 255;
      out[p + 2] = h & 255;
      out[p + 3] = 255;
    }
  }
  return out;
}
