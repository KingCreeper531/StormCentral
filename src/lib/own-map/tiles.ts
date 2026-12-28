/**
 * Gets the tiles of our own map (./cells says how they are stored), and CARTO's in the place of any that doesn't come:
 * both are in the same schema, so the map looks the same. A slow storage is no worse than none: when nothing at all has
 * come from it for HEDGE_MS, CARTO is asked too and whichever comes first is used, and after a few failures in a row ours
 * is left alone for a minute, unless CARTO doesn't answer either. A tile that only waits its turn, on a busy phone or a
 * thin line, isn't one of them. A line that hangs never says so: after GIVE_UP_MS without a single byte it has failed.
 * The browser's side is passed in, so all of it can be tested; components/map/own-map-protocol.ts gives it to MapLibre.
 */
import { CELL_ZOOM, cellOf, cellPath, covers, coversTile, FAR_ZOOM, FAR_ZOOMS, NEAR_ZOOMS, numbersId, packPath, readCurrent, readWorld, SINGLE_ZOOM, tilePath, type Current, type WorldNote } from "./cells";
import { gunzipSmall } from "./inflate";
import { closer } from "./mvt";
import { findEntry, readEntries, readHeader, START_BYTES, tileId, type Entry } from "./pmtiles";

export type What = "map" | "houses" | "numbers";
/** Where a tile came from: "none" is a place that has no such tile. */
export type From = "own" | "carto" | "none";
export interface Tile {
  data: ArrayBuffer;
  from: From;
}

export const HEDGE_MS = 1500;
/** No tile waits longer than this for ours alone, however many others come meanwhile. */
export const LONGEST_MS = 6000;
/** The same two on a weak line. Its tiles come, only slowly, and CARTO's list and tiles beside them would take the line from the radar. */
const WEAK_HEDGE_MS = 5000;
const WEAK_LONGEST_MS = 11_000;
/** So long without a byte from anybody, and what was asked for won't come. */
export const GIVE_UP_MS = 12_000;
/** On a page that was busy the timer goes off before the answers that have come meanwhile are looked at. */
const GRACE_MS = 50;
/** So many failures in a row, and ours isn't asked for REST_MS. */
const FAILURES = 3;
const REST_MS = 60_000;
/** How old the note of which month is in use may get in an open app. */
const CURRENT_MS = 6 * 3_600_000;
/** And that of which world, which is looked at more seldom and costs who looks at the US nothing. */
const WORLD_MS = 30 * 60_000;
/** Where the shelf has the world's note. */
const WORLD_NOTE = "world.json";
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
  carto: (signal: AbortSignal) => Promise<string>;
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  /** A file that was asked for before this was there, by its path: each is handed over once. Null: it didn't come. */
  early?: (path: string) => Promise<ArrayBuffer | null> | undefined;
  now?: () => number;
  note?: Note;
  shelf?: Shelf;
  /** Whether ours is wanted outside the US too: from far away it's slower than CARTO's. Left out: yes. */
  abroad?: () => boolean;
  /** Whether the line is weak now (lib/weak-line). Left out: no. */
  weak?: () => boolean;
}

interface Square {
  entries: Entry[];
  dataOffset: number;
  /** The first bytes of the file: small squares are in them whole. */
  start: ArrayBuffer;
}

class Gone extends Error {}

const NOTHING: Tile = { data: new ArrayBuffer(0), from: "none" };

const aborted = (signal?: AbortSignal) => signal?.aborted === true;
const later = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** A tile starts with a layer (0x1a) or is empty. A Wi-Fi's login page or an error page that says 200 does neither. */
function whole(data: ArrayBuffer, what: string): ArrayBuffer {
  if (data.byteLength && new Uint8Array(data, 0, 1)[0] !== 0x1a) throw new Error(`${what} isn't a tile`);
  return data;
}

/** Up to so many bytes, packed, a tile is taken in one piece and unpacked at once (./inflate): a few thousandths of a second. */
const SMALL = 48_000;
/** A tile that small holds no more than this. */
const SMALL_HOLDS = 600_000;

async function unpack(data: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(data, 0, Math.min(2, data.byteLength));
  if (b[0] !== 0x1f || b[1] !== 0x8b) return data;
  if (data.byteLength <= SMALL)
    try {
      return gunzipSmall(new Uint8Array(data), SMALL_HOLDS).buffer;
    } catch {
      // The browser has the last word on it.
    }
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}

export class OwnTiles {
  private readonly now: () => number;
  private current: { at: number; value: Promise<Current | null> } | null = null;
  private world: { at: number; value: Promise<WorldNote | null> } | null = null;
  /** A file of the kept note was gone: that note isn't looked at again. */
  private worldGone = false;
  private squares = new Map<string, Promise<Square>>();
  private failures = 0;
  /** When something last came from our storage. */
  private lastCame = 0;
  private restUntil = 0;
  /** When a byte last came from anybody. */
  private lastHeard = 0;
  /** The question which month is in use now, for all the tiles that were gone at once. */
  private looking: Promise<Current | null> | null = null;
  private lookedAt = -Infinity;
  private cartoTiles: Promise<string> | null = null;

  constructor(private readonly setup: Setup) {
    this.now = setup.now ?? Date.now;
  }

  /** Whether any tile abroad was left to CARTO, because ours weren't wanted then. */
  leftToCarto = false;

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
      const current = await this.whileHeard(async (signal) => {
        const res = await this.setup.fetch(`${this.setup.base}/current.json`, { signal });
        return res.ok ? readCurrent(JSON.parse(new TextDecoder().decode(await this.body(res)))) : null;
      });
      if (current) this.setup.note?.write(JSON.stringify(current));
      return current;
    } catch {
      return null;
    }
  }

  /** Runs `run` for as long as something comes in from anywhere, and fails after GIVE_UP_MS without. */
  private async whileHeard<T>(run: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> {
    const stop = new AbortController();
    const pass = () => stop.abort();
    if (aborted(signal)) pass();
    signal?.addEventListener("abort", pass);
    const begun = this.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const hung = new Promise<never>((_, no) => {
      const look = () => {
        const left = Math.max(begun, this.lastHeard) + GIVE_UP_MS - this.now();
        if (left > 0) timer = setTimeout(look, left);
        else no(new Error("Nothing comes in"));
      };
      look();
    });
    try {
      return await Promise.race([run(stop.signal), hung]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", pass);
      stop.abort();
    }
  }

  /** What an answer holds, noting that it's coming in: a large tile on a thin line may take long. */
  private async body(res: Response): Promise<ArrayBuffer> {
    this.lastHeard = this.now();
    const length = Number(res.headers.get("content-length"));
    if (!res.body || (length > 0 && length <= SMALL)) return res.arrayBuffer();
    const parts: Uint8Array<ArrayBuffer>[] = [];
    for (const reader = res.body.getReader(); ; ) {
      const { done, value } = await reader.read();
      this.lastHeard = this.now();
      if (done) break;
      parts.push(value);
    }
    return new Blob(parts).arrayBuffer();
  }

  get(what: What, z: number, x: number, y: number, signal?: AbortSignal): Promise<Tile> {
    // Nobody else has the numbers, and a house without one is no hole in the map.
    if (what === "numbers")
      return this.whileHeard((s) => this.own(what, z, x, y, s), signal).then(
        (tile) => tile ?? NOTHING,
        (err: unknown) => (aborted(signal) ? Promise.reject(err) : NOTHING),
      );
    return this.whileHeard((s) => (this.now() < this.restUntil ? this.cartoFirst(what, z, x, y, s) : this.ownFirst(what, z, x, y, s)), signal);
  }

  /** While ours rests. When CARTO's doesn't come or takes long, ours is asked all the same: a rest never leaves a hole. */
  private async cartoFirst(what: What, z: number, x: number, y: number, signal: AbortSignal): Promise<Tile> {
    const theirs = this.carto(z, x, y, signal);
    const first = await Promise.race([theirs.catch(() => undefined), later(HEDGE_MS).then(() => "slow" as const)]);
    if (first && first !== "slow") return first;
    if (aborted(signal)) throw new DOMException("Not needed anymore", "AbortError");
    const ours = this.own(what, z, x, y, signal).then((tile) => {
      if (!tile) throw new Error("Not ours");
      this.failures = 0;
      this.restUntil = 0;
      return tile;
    });
    return Promise.any([theirs, ours]).catch((err: AggregateError) => {
      throw err.errors[0];
    });
  }

  private async ownFirst(what: What, z: number, x: number, y: number, signal: AbortSignal): Promise<Tile> {
    const own = this.own(what, z, x, y, signal).then(
      (data) => {
        if (data) this.failures = 0;
        return data;
      },
      (err: unknown) => {
        if (!aborted(signal)) this.failed();
        throw err;
      },
    );
    const first = await Promise.race([own.catch(() => undefined), this.silence().then(() => "slow" as const)]);
    if (first && first !== "slow") return first;
    if (aborted(signal)) throw new DOMException("Not needed anymore", "AbortError");
    if (first !== "slow") return this.carto(z, x, y, signal);
    const ours = own.then((tile) => tile ?? Promise.reject(new Error("Not ours")));
    const tile = await Promise.any([ours, this.carto(z, x, y, signal)]).catch((err: AggregateError) => {
      throw err.errors.at(-1);
    });
    if (tile.from === "carto") this.failed();
    return tile;
  }

  /** Ends when our storage has been silent for HEDGE_MS, or after LONGEST_MS. */
  private async silence(): Promise<void> {
    const begun = this.now();
    await later(HEDGE_MS);
    const [hedge, longest] = this.setup.weak?.() ? [WEAK_HEDGE_MS, WEAK_LONGEST_MS] : [HEDGE_MS, LONGEST_MS];
    for (;;) {
      const due = () => Math.min(Math.max(begun, this.lastCame) + hedge, begun + longest) - this.now();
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
  private async own(what: What, z: number, x: number, y: number, signal: AbortSignal, newer?: Current): Promise<Tile | null> {
    const current = newer ?? (await this.month());
    if (!current) throw new Error("No map of our own to be had");
    if (!coversTile(current.cover, z, x, y)) return what === "numbers" ? null : this.abroad(what, z, x, y, signal);
    try {
      if (current.packs && z > SINGLE_ZOOM && z <= CELL_ZOOM) {
        const data = await this.piece(packPath(current.month, z, x, y), tileId(z, x, y), signal);
        return data ? { data, from: "own" } : { data: new ArrayBuffer(0), from: "none" };
      }
      if (z <= CELL_ZOOM) return { data: await this.single(tilePath(current.month, z, x, y), signal), from: "own" };
      const cell = cellOf(z, x, y);
      if (what !== "map" && !covers(current.houses, cell)) return { data: new ArrayBuffer(0), from: "none" };
      const [path, id] = [cellPath(current.month, what === "map" ? "m" : "h", cell), tileId(z, x, y)];
      // The files from before 2027-02 have them in the houses' own tile, which is on the device by then.
      const data = (what === "numbers" ? await this.piece(path, numbersId(id), signal) : null) ?? (await this.piece(path, id, signal));
      return data ? { data, from: "own" } : { data: new ArrayBuffer(0), from: "none" };
    } catch (err) {
      // A month that was in use at the last visit, or when the app was opened some days ago: with the one that is now.
      if (err instanceof Gone && !newer && !signal.aborted) {
        const now = await this.look(current);
        if (now && now.month !== current.month) return this.own(what, z, x, y, signal, now);
      }
      throw err;
    }
  }

  /** Outside the US. Null: neither there nor here, so it's CARTO's. */
  private async abroad(what: What, z: number, x: number, y: number, signal: AbortSignal): Promise<Tile | null> {
    if (this.setup.abroad?.() === false) {
      this.leftToCarto = true;
      return null;
    }
    if (!this.world || this.now() - this.world.at >= WORLD_MS) {
      const asked = { at: this.now(), value: this.keptWorld() };
      this.world = asked;
      // Without an answer it's asked for again in a minute.
      void asked.value.then((w) => w ?? (asked.at -= WORLD_MS - REST_MS));
    }
    const world = await this.world.value;
    if (!world) return null;
    const far = z <= FAR_ZOOMS.at(-1)!;
    const square = far ? ([x >> (z - FAR_ZOOM), y >> (z - FAR_ZOOM)] as const) : cellOf(z, x, y);
    if (!covers(far ? world.far : world.near, square)) return null;
    try {
      const path = cellPath(world.folder, far ? "f" : what === "map" ? "m" : "h", square);
      let data = await this.piece(path, tileId(z, x, y), signal);
      // The closest zoom is only there where many people live: elsewhere the one before it is drawn larger.
      if (!data && z === NEAR_ZOOMS.at(-1) && what === "map") {
        const wide = await this.piece(path, tileId(z - 1, x >> 1, y >> 1), signal);
        if (wide) data = closer(new Uint8Array(wide), (x & 1) as 0 | 1, (y & 1) as 0 | 1).slice().buffer as ArrayBuffer;
      }
      return data ? { data, from: "own" } : { data: new ArrayBuffer(0), from: "none" };
    } catch (err) {
      // Renewed since: with the next tile it's looked up again.
      if (err instanceof Gone) {
        this.world = null;
        this.worldGone = true;
      }
      throw err;
    }
  }

  /** The world's note as it was at the last visit, at once, and today's as soon as it's there. */
  private async keptWorld(): Promise<WorldNote | null> {
    const fresh = this.askWorld();
    if (this.worldGone) return fresh;
    let kept: WorldNote | null = null;
    try {
      const data = await this.setup.shelf?.get(WORLD_NOTE);
      kept = data ? readWorld(JSON.parse(new TextDecoder().decode(data))) : null;
    } catch {
      // Not whole.
    }
    if (!kept) return fresh;
    const mine = this.world;
    void fresh.then((w) => w && mine && (mine.value = Promise.resolve(w)));
    return kept;
  }

  private async askWorld(): Promise<WorldNote | null> {
    try {
      return await this.whileHeard(async (signal) => {
        const res = await this.setup.fetch(`${this.setup.base}/world.json`, { signal });
        if (!res.ok) return null;
        const data = await this.body(res);
        const world = readWorld(JSON.parse(new TextDecoder().decode(data)));
        if (world) this.setup.shelf?.put(WORLD_NOTE, data);
        return world;
      });
    } catch {
      return null;
    }
  }

  /** Which month is in use now that a file of `known` is gone. Asked for once a minute at most: the file may just be missing. */
  private async look(known: Current): Promise<Current | null> {
    const value = await this.current?.value;
    if (value && value.month !== known.month) return value;
    if (!this.looking && this.now() - this.lookedAt < REST_MS) return null;
    this.lookedAt = this.now();
    this.looking ??= this.askMonth().finally(() => (this.looking = null));
    const now = await this.looking;
    if (now) this.current = { at: this.now(), value: Promise.resolve(now) };
    return now;
  }

  private async single(path: string, signal: AbortSignal): Promise<ArrayBuffer> {
    const ask = async (init: RequestInit) => {
      const res = await this.setup.fetch(`${this.setup.base}/${path}`, { signal, ...init });
      if (res.status === 404) throw new Gone(path);
      if (!res.ok) throw new Error(`${res.status} for ${path}`);
      const data = await this.body(res);
      this.lastCame = this.now();
      return unpack(data);
    };
    const early = await this.setup.early?.(path);
    if (early) this.lastHeard = this.lastCame = this.now();
    const data = early ? await unpack(early) : await ask({});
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
    let data = await this.body(res);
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
    const read = async (start: ArrayBuffer): Promise<Square> => {
      const h = readHeader(new Uint8Array(start));
      const list = await unpack(start.slice(h.rootOffset, h.rootOffset + h.rootLength));
      return { entries: readEntries(new Uint8Array(list)), dataOffset: h.dataOffset, start };
    };
    const asked = this.whileHeard((signal) => this.range(path, 0, START_BYTES, read, signal));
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
    this.cartoTiles ??= this.whileHeard((s) => this.setup.carto(s)).catch((err: unknown) => {
      this.cartoTiles = null;
      throw err;
    });
    const url = (await this.cartoTiles).replace("{z}", `${z}`).replace("{x}", `${x}`).replace("{y}", `${y}`);
    const res = await this.setup.fetch(url, { ...(signal && { signal }) });
    if (res.status === 404 || res.status === 204) return { data: new ArrayBuffer(0), from: "none" };
    if (!res.ok) throw new Error(`${res.status} for CARTO's tile ${z}/${x}/${y}`);
    return { data: whole(await unpack(await this.body(res)), "What CARTO sent"), from: "carto" };
  }
}
