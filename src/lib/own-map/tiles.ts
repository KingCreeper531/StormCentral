/**
 * Gets the tiles of our own map (./cells says how they are stored), and CARTO's in the place of any that doesn't come:
 * both are in the same schema, so the map looks the same. A slow storage is no worse than none: when nothing at all has
 * come from it for HEDGE_MS, CARTO is asked too and whichever comes first is used, and after a few failures in a row ours
 * is left alone for a minute. A tile that only waits its turn, on a busy phone or a thin line, isn't one of them.
 * The browser's side is passed in, so all of it can be tested; components/map/own-map-protocol.ts gives it to MapLibre.
 */
import { CELL_ZOOM, cellOf, cellPath, covers, coversTile, readCurrent, tilePath, type Current } from "./cells";
import { findEntry, readEntries, readHeader, START_BYTES, tileId, type Entry } from "./pmtiles";

export type What = "map" | "houses";
/** Where a tile came from: "none" is a place that has no such tile. */
export type From = "own" | "carto" | "none";
export interface Tile {
  data: ArrayBuffer;
  from: From;
}

export const HEDGE_MS = 1500;
/** No tile waits longer than this for ours alone, however many others come meanwhile. */
export const LONGEST_MS = 6000;
/** On a page that was busy the timer goes off before the answers that have come meanwhile are looked at. */
const GRACE_MS = 50;
/** So many failures in a row, and ours isn't asked for REST_MS. */
const FAILURES = 3;
const REST_MS = 60_000;
/** How old the note of which month is in use may get in an open app. */
const CURRENT_MS = 6 * 3_600_000;
/** Squares whose lists are kept in memory. */
const LISTS = 60;

/** Something small that lasts longer than the page: localStorage. */
export interface Note {
  read: () => string | null;
  write: (text: string) => void;
}
/** Pieces of files, kept on the device: browsers don't keep answers to byte ranges reliably themselves. */
export interface Shelf {
  get: (key: string) => Promise<ArrayBuffer | null>;
  put: (key: string, data: ArrayBuffer) => void;
}

export interface Setup {
  /** Where our storage is, without a slash at the end. */
  base: string;
  /** The address of CARTO's tiles, with {z}, {x} and {y}. It changes with their versions, so it's asked for when it's needed. */
  carto: () => Promise<string>;
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  now?: () => number;
  note?: Note;
  shelf?: Shelf;
}

interface Square {
  entries: Entry[];
  dataOffset: number;
  /** The first bytes of the file: small squares are in them whole. */
  start: ArrayBuffer;
}

class Gone extends Error {}

const aborted = (signal?: AbortSignal) => signal?.aborted === true;
const later = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** A tile starts with a layer (0x1a) or is empty. A Wi-Fi's login page or an error page that says 200 does neither. */
function whole(data: ArrayBuffer, what: string): ArrayBuffer {
  if (data.byteLength && new Uint8Array(data, 0, 1)[0] !== 0x1a) throw new Error(`${what} isn't a tile`);
  return data;
}

async function unpack(data: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(data, 0, Math.min(2, data.byteLength));
  if (b[0] !== 0x1f || b[1] !== 0x8b) return data;
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}

export class OwnTiles {
  private readonly now: () => number;
  private current: { at: number; value: Promise<Current | null> } | null = null;
  private squares = new Map<string, Promise<Square>>();
  private failures = 0;
  /** When something last came from our storage. */
  private lastCame = 0;
  private restUntil = 0;
  private cartoTiles: Promise<string> | null = null;

  constructor(private readonly setup: Setup) {
    this.now = setup.now ?? Date.now;
  }

  /** Which month is in use. The one of the last visit does at once, and today's is fetched for after it. */
  month(): Promise<Current | null> {
    if (this.current && this.now() - this.current.at < CURRENT_MS) return this.current.value;
    const fresh = this.askMonth();
    let kept: Current | null = null;
    try {
      kept = readCurrent(JSON.parse(this.setup.note?.read() ?? "null"));
    } catch {
      // Not ours, or not whole.
    }
    this.current = { at: this.now(), value: kept ? Promise.resolve(kept) : fresh };
    if (kept) void fresh.then((c) => c && this.current && (this.current.value = Promise.resolve(c)));
    else
      void fresh.then((c) => {
        // Asked for again in a minute.
        if (!c) this.current = { at: this.now() - CURRENT_MS + REST_MS, value: fresh };
      });
    return this.current.value;
  }

  private async askMonth(): Promise<Current | null> {
    try {
      const res = await this.setup.fetch(`${this.setup.base}/current.json`);
      const current = res.ok ? readCurrent(await res.json()) : null;
      if (current) this.setup.note?.write(JSON.stringify(current));
      return current;
    } catch {
      return null;
    }
  }

  async get(what: What, z: number, x: number, y: number, signal?: AbortSignal): Promise<Tile> {
    if (this.now() < this.restUntil) return this.carto(z, x, y, signal);
    const stop = new AbortController();
    const pass = () => stop.abort();
    signal?.addEventListener("abort", pass);
    try {
      const own = this.own(what, z, x, y, stop.signal).then(
        (data) => {
          if (data) this.failures = 0;
          return data;
        },
        (err: unknown) => {
          if (!stop.signal.aborted) this.failed();
          throw err;
        },
      );
      const first = await Promise.race([own.catch(() => undefined), this.silence().then(() => "slow" as const)]);
      if (first && first !== "slow") return first;
      if (aborted(signal)) throw new DOMException("Not needed anymore", "AbortError");
      if (first !== "slow") return await this.carto(z, x, y, signal);
      const ours = own.then((tile) => tile ?? Promise.reject(new Error("Not ours")));
      const tile = await Promise.any([ours, this.carto(z, x, y, stop.signal)]).catch((err: AggregateError) => {
        throw err.errors.at(-1);
      });
      if (tile.from === "carto") this.failed();
      return tile;
    } finally {
      signal?.removeEventListener("abort", pass);
      stop.abort();
    }
  }

  /** Ends when our storage has been silent for HEDGE_MS, or after LONGEST_MS. */
  private async silence(): Promise<void> {
    const begun = this.now();
    for (;;) {
      const due = () => Math.min(Math.max(begun, this.lastCame) + HEDGE_MS, begun + LONGEST_MS) - this.now();
      if (due() > 0) await later(due());
      if (due() > 0) continue;
      await later(GRACE_MS);
      if (due() <= 0) return;
    }
  }

  private failed() {
    if (++this.failures < FAILURES) return;
    this.failures = 0;
    this.restUntil = this.now() + REST_MS;
  }

  /** Null: it's outside of what we have. */
  private async own(what: What, z: number, x: number, y: number, signal: AbortSignal): Promise<Tile | null> {
    const current = await this.month();
    if (!current) throw new Error("No map of our own to be had");
    if (!coversTile(current.cover, z, x, y)) return null;
    try {
      if (z <= CELL_ZOOM) return { data: await this.single(tilePath(current.month, z, x, y), signal), from: "own" };
      const cell = cellOf(z, x, y);
      if (what === "houses" && !covers(current.houses, cell)) return { data: new ArrayBuffer(0), from: "none" };
      const data = await this.piece(cellPath(current.month, what === "map" ? "m" : "h", cell), tileId(z, x, y), signal);
      return data ? { data, from: "own" } : { data: new ArrayBuffer(0), from: "none" };
    } catch (err) {
      // A month that was in use when the app was opened, some days ago: see which one is now.
      if (err instanceof Gone) {
        const asked = { at: this.now(), value: this.askMonth() };
        this.current = asked;
        // No answer: again in a minute, not in six hours.
        void asked.value.then((c) => !c && (asked.at = this.now() - CURRENT_MS + REST_MS));
      }
      throw err;
    }
  }

  private async single(path: string, signal: AbortSignal): Promise<ArrayBuffer> {
    const ask = async (init: RequestInit) => {
      const res = await this.setup.fetch(`${this.setup.base}/${path}`, { signal, ...init });
      if (res.status === 404) throw new Gone(path);
      if (!res.ok) throw new Error(`${res.status} for ${path}`);
      const data = await res.arrayBuffer();
      this.lastCame = this.now();
      return unpack(data);
    };
    const data = await ask({});
    try {
      return whole(data, path);
    } catch {
      // The browser may have kept something else under this address: past its copy, once.
      return whole(await ask({ cache: "reload" }), path);
    }
  }

  /** A piece of a file, read by `read`. Only what it could read is kept on the device: anything else would stay broken for the whole month. */
  private async range<T>(path: string, from: number, length: number, read: (data: ArrayBuffer) => Promise<T>, signal?: AbortSignal): Promise<T> {
    const key = `${path}?${from}-${length}`;
    const kept = await this.setup.shelf?.get(key).catch(() => null);
    if (kept) {
      const good = await read(kept).catch(() => null);
      if (good) return good;
    }
    // Browsers make requests for pieces of the same file wait for each other if they are to keep them.
    const res = await this.setup.fetch(`${this.setup.base}/${path}`, { headers: { Range: `bytes=${from}-${from + length - 1}` }, cache: "no-store", ...(signal && { signal }) });
    if (res.status === 404) throw new Gone(path);
    if (res.status !== 206 && res.status !== 200) throw new Error(`${res.status} for ${path}`);
    // Another piece than asked for could still look like a tile.
    const sent = /^bytes (\d+)-(\d+)\//.exec(res.headers.get("content-range") ?? "");
    if (res.status === 206 && sent && (Number(sent[1]) !== from || Number(sent[2]) >= from + length)) throw new Error(`Another piece of ${path} than asked for`);
    let data = await res.arrayBuffer();
    this.lastCame = this.now();
    if (res.status === 200) data = data.slice(from, from + length);
    if (from > 0 && data.byteLength !== length) throw new Error(`${path} is cut off`);
    const good = await read(data);
    this.setup.shelf?.put(key, data);
    return good;
  }

  /** Tiles of a square share its list, so nobody's leaving stops it. */
  private square(path: string): Promise<Square> {
    const kept = this.squares.get(path);
    if (kept) {
      this.squares.delete(path);
      this.squares.set(path, kept);
      return kept;
    }
    const asked = this.range(path, 0, START_BYTES, async (start): Promise<Square> => {
      const h = readHeader(new Uint8Array(start));
      const list = await unpack(start.slice(h.rootOffset, h.rootOffset + h.rootLength));
      return { entries: readEntries(new Uint8Array(list)), dataOffset: h.dataOffset, start };
    });
    this.squares.set(path, asked);
    asked.catch(() => this.squares.delete(path));
    if (this.squares.size > LISTS) this.squares.delete(this.squares.keys().next().value!);
    return asked;
  }

  private async piece(path: string, id: number, signal: AbortSignal): Promise<ArrayBuffer | null> {
    const { entries, dataOffset, start } = await this.square(path);
    if (signal.aborted) throw new DOMException("Not needed anymore", "AbortError");
    const e = findEntry(entries, id);
    if (!e) return null;
    const from = dataOffset + e.offset;
    const read = async (data: ArrayBuffer) => whole(await unpack(data), path);
    return from + e.length <= start.byteLength ? read(start.slice(from, from + e.length)) : this.range(path, from, e.length, read, signal);
  }

  private async carto(z: number, x: number, y: number, signal?: AbortSignal): Promise<Tile> {
    this.cartoTiles ??= this.setup.carto().catch((err: unknown) => {
      this.cartoTiles = null;
      throw err;
    });
    const url = (await this.cartoTiles).replace("{z}", `${z}`).replace("{x}", `${x}`).replace("{y}", `${y}`);
    const res = await this.setup.fetch(url, { ...(signal && { signal }) });
    if (res.status === 404 || res.status === 204) return { data: new ArrayBuffer(0), from: "none" };
    if (!res.ok) throw new Error(`${res.status} for CARTO's tile ${z}/${x}/${y}`);
    return { data: whole(await unpack(await res.arrayBuffer()), "What CARTO sent"), from: "carto" };
  }
}
