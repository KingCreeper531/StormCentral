/**
 * Our own heights of the ground in the United States: the free elevation tiles (./style TERRAIN_SOURCE) cleaned
 * (./elevation), rounded to what can be seen and packed as WebP, a third of their size, and a zoom finer. Built once by
 * scripts/own-map/ground.ts, because mountains don't move. How they lie in storage:
 *
 *   ground.json                 which folder is in use, and the squares of zoom 10 there are
 *   ground-1/top.bin            zoom 4 to 6
 *   ground-1/i/{x}-{y}.bin      the lists of all files (f and c) in one square of zoom 7 (listsFile)
 *   ground-1/f/{x}-{y}.bin      zoom 7 to 10 of one square of zoom 7
 *   ground-1/c/{x}-{y}.bin      zoom 11 to 13 of one square of zoom 10
 *
 * The files are PMTiles, read as those of our own map (../own-map/tiles). A tile of zoom 13 that isn't there is flat: the
 * one before it says the same within a metre, and is drawn larger. Everything else that isn't there or doesn't come is
 * the free source's. Pure; components/map/elevation-protocol.ts gives the heights to MapLibre.
 */
import { cellOf, covers, type Cover } from "../own-map/cells";
import { findEntry, readEntries, readHeader, START_BYTES, tileId, type Entry } from "../own-map/pmtiles";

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

/** So long without a byte from our storage, and the free source is asked instead. A tile that only waits its turn on a thin line isn't slow. */
export const SILENT_MS = 3000;
/** Waited in so many pieces: while the page opens the browser is busy for seconds, and answers that are there already can't be read. One long wait would be over first, and everything asked for twice. */
const PIECES = 6;
/** So many failures one after another, and ours isn't asked any more until the page is opened again. */
const FAILURES = 3;
const LISTS = 60;
/** A file that fails isn't asked for again this long (ms): its tiles come from the free source meanwhile. */
const REST_MS = 60_000;
/** Tiles asked for within this time (ms) and lying this close in a file come as one piece, up to so many bytes. */
const TOGETHER_MS = 8;
const GAP = 24 * 1024;
const PIECE = 512 * 1024;

interface File {
  entries: Entry[];
  dataOffset: number;
}
/** By the path in the folder: "c/212-388.bin". */
export type Lists = ReadonlyMap<string, File>;

/** Where the lists of all files in a square of zoom 7 are, so that a view needs one request for them and not one for each file. */
export const listsFile = (z: number, x: number, y: number) => (z < 7 ? null : `i/${x >> (z - 7)}-${y >> (z - 7)}.bin`);
/** How they lie there, unpacked: a line of JSON, [path, where its tiles begin, how long its list is] for each file, and then the lists. */
export function readLists(all: Uint8Array): Lists {
  const end = all.indexOf(10);
  if (end < 0) throw new Error("Not a file of lists");
  const out = new Map<string, File>();
  let at = end + 1;
  for (const [path, dataOffset, length] of JSON.parse(new TextDecoder().decode(all.subarray(0, end))) as [string, number, number][]) {
    out.set(path, { dataOffset, entries: readEntries(all.subarray(at, at + length)) });
    at += length;
  }
  return out;
}

interface Asked {
  from: number;
  length: number;
  signal: AbortSignal;
  done: (data: Uint8Array) => void;
  failed: (err: unknown) => void;
}

/** What lies together in one request, in the order of the file. */
export function together<T extends { from: number; length: number }>(asked: readonly T[]): T[][] {
  const out: T[][] = [];
  let [begin, end] = [0, -Infinity];
  for (const a of [...asked].sort((a, b) => a.from - b.from)) {
    if (a.from - end > GAP || Math.max(end, a.from + a.length) - begin > PIECE) {
      out.push([]);
      begin = a.from;
      end = -Infinity;
    }
    out.at(-1)!.push(a);
    end = Math.max(end, a.from + a.length);
  }
  return out;
}

export class OwnGround {
  private note: Promise<GroundNote | null> | null = null;
  private readonly files = new Map<string, Promise<File>>();
  private readonly lists = new Map<string, Promise<Lists | null>>();
  private readonly waiting = new Map<string, Asked[]>();
  /** Files that failed, and when. */
  private readonly broken = new Map<string, number>();
  private failures = 0;
  private failedAt = -Infinity;
  /** Counts what comes in from our storage. */
  private heard = 0;

  constructor(
    private readonly setup: {
      base: string;
      fetch: (url: string, init?: RequestInit) => Promise<Response>;
      unzip: (data: Uint8Array) => Promise<Uint8Array>;
      wait?: (ms: number) => Promise<void>;
      now?: () => number;
      /** Keeps ground.json for the next visit: it only changes when the whole country is built anew. */
      kept?: { read: () => string | null; write: (text: string) => void };
    },
  ) {}

  private now = () => (this.setup.now ?? Date.now)();
  private wait = (ms: number) => (this.setup.wait ?? ((n: number) => new Promise<void>((r) => setTimeout(r, n))))(ms);

  private async silence(): Promise<"slow"> {
    let last = this.heard;
    for (let i = 0; i < PIECES; i++) {
      await this.wait(SILENT_MS / PIECES);
      if (this.heard !== last) [last, i] = [this.heard, -1];
    }
    return "slow";
  }

  /** The WebP of a tile; "flat" where the one a zoom before says it all; null where the free source has to be asked. */
  async tile(z: number, x: number, y: number, signal: AbortSignal): Promise<Uint8Array | "flat" | null> {
    if (z < GROUND_ZOOMS.top[0] || z > GROUND_MAX_ZOOM || this.failures >= FAILURES) return null;
    try {
      const got = await Promise.race([this.look(z, x, y, signal), this.silence()]);
      if (got === "slow") throw new Error("Too slow");
      this.failures = 0;
      return got;
    } catch (err) {
      if (signal.aborted) throw err;
      // A map asks for a dozen at once: a busy moment that holds them all up is one failure, not a dozen.
      const now = this.now();
      if (now - this.failedAt >= SILENT_MS) {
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
    const name = groundFile(z, x, y);
    if (this.now() - (this.broken.get(name) ?? -Infinity) < REST_MS) return null;
    try {
      const file = await this.file(note.folder, name, listsFile(z, x, y));
      if (signal.aborted) throw new DOMException("Not needed anymore", "AbortError");
      const e = findEntry(file.entries, tileId(z, x, y));
      if (!e) return z === GROUND_MAX_ZOOM ? "flat" : null;
      return await this.piece(`${note.folder}/${name}`, file.dataOffset + e.offset, e.length, signal);
    } catch (err) {
      if (!signal.aborted) this.broken.set(name, this.now());
      throw err;
    }
  }

  /** The note of the last visit does at once, and today's is fetched beside it for the next. */
  private async ask(): Promise<GroundNote | null> {
    let kept: GroundNote | null = null;
    try {
      kept = readGround(JSON.parse(this.setup.kept?.read() ?? "null"));
    } catch {
      // Not whole.
    }
    const fresh = this.setup.fetch(`${this.setup.base}/ground.json`).then(async (res) => {
      this.heard++;
      const note = res.ok ? readGround(await res.json()) : null;
      if (note) this.setup.kept?.write(JSON.stringify(note));
      return note;
    });
    if (!kept) return fresh;
    void fresh.then(
      (note) => {
        if (note && note.folder !== kept.folder) this.note = Promise.resolve(note);
      },
      () => {},
    );
    return kept;
  }

  /** Tiles of a file share its list, so nobody's leaving stops it. */
  private file(folder: string, name: string, lists: string | null): Promise<File> {
    const path = `${folder}/${name}`;
    const kept = this.files.get(path);
    if (kept) return kept;
    const read = async (): Promise<File> => {
      const all = lists && (await this.listsOf(`${folder}/${lists}`));
      const there = all && all.get(name);
      if (there) return there;
      const start = await this.get(path, 0, START_BYTES);
      const h = readHeader(start);
      return { entries: readEntries(await this.setup.unzip(start.slice(h.rootOffset, h.rootOffset + h.rootLength))), dataOffset: h.dataOffset };
    };
    return this.keep(this.files, path, read());
  }
  /** Null where there are none or they can't be read: then each file is asked for its own, until the page is opened again. */
  private listsOf(path: string): Promise<Lists | null> {
    const read = async () => {
      const res = await this.setup.fetch(`${this.setup.base}/${path}`);
      this.heard++;
      if (!res.ok) return null;
      const data = await this.body(res);
      return readLists(data[0] === 0x1f && data[1] === 0x8b ? await this.setup.unzip(data) : data);
    };
    return this.lists.get(path) ?? this.keep(this.lists, path, read().catch(() => null));
  }
  private keep<T>(all: Map<string, Promise<T>>, path: string, asked: Promise<T>): Promise<T> {
    all.set(path, asked);
    asked.catch(() => all.delete(path));
    if (all.size > LISTS) all.delete(all.keys().next().value!);
    return asked;
  }

  /** A tile's bytes, in one request with its neighbors in the file that are asked for now. */
  private piece(path: string, from: number, length: number, signal: AbortSignal): Promise<Uint8Array> {
    return new Promise((done, failed) => {
      const all = this.waiting.get(path) ?? [];
      all.push({ from, length, signal, done, failed });
      if (all.length > 1) return;
      this.waiting.set(path, all);
      setTimeout(() => {
        this.waiting.delete(path);
        for (const a of all) if (a.signal.aborted) a.failed(a.signal.reason);
        for (const some of together(all.filter((a) => !a.signal.aborted))) void this.bring(path, some);
      }, TOGETHER_MS);
    });
  }
  private async bring(path: string, asked: readonly Asked[]) {
    const from = asked[0]!.from;
    const length = Math.max(...asked.map((a) => a.from + a.length)) - from;
    // Given up when nobody in it is wanted any more.
    const stop = new AbortController();
    const look = () => asked.every((a) => a.signal.aborted) && stop.abort();
    for (const a of asked) a.signal.addEventListener("abort", look, { once: true });
    try {
      const data = await this.get(path, from, length, stop.signal);
      for (const a of asked) a.done(data.subarray(a.from - from, a.from - from + a.length));
    } catch (err) {
      for (const a of asked) a.failed(err);
    } finally {
      for (const a of asked) a.signal.removeEventListener("abort", look);
    }
  }

  private async get(path: string, from: number, length: number, signal?: AbortSignal): Promise<Uint8Array> {
    const res = await this.setup.fetch(`${this.setup.base}/${path}`, { headers: { Range: `bytes=${from}-${from + length - 1}` }, ...(signal && { signal }) });
    this.heard++;
    if (res.status !== 206 && res.status !== 200) throw new Error(`${res.status} for ${path}`);
    const all = await this.body(res);
    const data = res.status === 200 ? all.subarray(from, from + length) : all;
    if (from > 0 && data.length !== length) throw new Error(`${path} is cut off`);
    return data;
  }
  /** What an answer holds, noting that it's coming in. */
  private async body(res: Response): Promise<Uint8Array> {
    const parts: Uint8Array[] = [];
    let size = 0;
    if (!res.body) return new Uint8Array(await res.arrayBuffer());
    for (const reader = res.body.getReader(); ; ) {
      const { done, value } = await reader.read();
      this.heard++;
      if (done) break;
      parts.push(value);
      size += value.length;
    }
    if (parts.length === 1) return parts[0]!;
    const out = new Uint8Array(size);
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }
}
