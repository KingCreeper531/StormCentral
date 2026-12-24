/**
 * Loads our own radar map's list and pieces from the server (joined.ts). Browser only.
 *
 * Pieces are asked for in the order they're wanted, a few at a time, and kept as long as the loop needs them; then the
 * browser's own cache has them for a while. A list that comes from the internet has a clock of its own with it, so a
 * device whose clock is off doesn't take new scans for old ones.
 */
import { HttpError, withTimeout } from "../api/http";
import { gunzipIfNeeded } from "../pro/nexrad/gzip";
import { readPiece, type JoinedList } from "./joined";
import { loadedScan, type JoinedScan, type LoadedScan } from "./joined-view";

const LIST_URL = "/api/radar/joined";
/** A device's clock counts as right when it's this close to the server's. */
const CLOCK_OFF_MS = 60_000;

export interface FetchedList {
  list: JoinedList;
  /** What to add to this device's clock to get the server's. */
  clock: number;
}

/** The list, or null where the server has none. */
export async function fetchJoinedList(signal?: AbortSignal): Promise<FetchedList | null> {
  const res = await fetch(LIST_URL, { signal: withTimeout(signal, 15_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new HttpError(`HTTP ${res.status}`, res.status, LIST_URL);
  const list = (await res.json()) as JoinedList;
  if (typeof list?.time !== "number" || !list.radars) throw new Error("Not a list of scans");
  // An answer kept on the way here says how long ago it was given.
  const off = Date.parse(res.headers.get("date") ?? "") + Number(res.headers.get("age") ?? 0) * 1000 - Date.now();
  return { list, clock: Math.abs(off) > CLOCK_OFF_MS ? off : 0 };
}

async function fetchPiece(key: string, signal: AbortSignal, got: (bytes: number) => void): Promise<LoadedScan["piece"]> {
  const res = await fetch(`${LIST_URL}/${key}`, { signal: withTimeout(signal, 20_000) });
  if (!res.ok) throw new HttpError(`HTTP ${res.status}`, res.status, key);
  const bytes = new Uint8Array(await res.arrayBuffer());
  got(bytes.length);
  // 16 MB: more than any scan can have.
  return readPiece(await gunzipIfNeeded(bytes, 16 << 20));
}

const AT_ONCE = 4;
/** What didn't load is asked for again after this long, longer each time. After the last one it counts as missing. */
const AGAIN_MS = [1_500, 5_000, 15_000];
/** The scans of a whole loop are 2 to 4 MB. With less than this (bytes a millisecond, 2 Mbit a second) it would stand still for them. */
const SLOW = 250;
/** Settled by this many bytes, or this long after the first was asked for. */
const ENOUGH_BYTES = 150_000;
const ENOUGH_MS = 3_000;

interface Entry {
  scan: JoinedScan;
  loaded: LoadedScan | null;
  failures: number;
  /** Not before then (performance.now). */
  after: number;
  loading: AbortController | null;
}

export class JoinedPieces {
  private readonly entries = new Map<string, Entry>();
  private order: string[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** The files that came one after the other or together, from the first that was asked for on. */
  private row = { from: 0, bytes: 0 };
  /** They come too slowly for a whole loop. */
  slow = false;

  constructor(
    /** A piece came in, or won't. */
    private readonly onChange: () => void,
    private readonly load: (key: string, signal: AbortSignal, got: (bytes: number) => void) => Promise<LoadedScan["piece"]> = fetchPiece,
  ) {}

  /**
   * The scans to have, the most urgent first. Those of `later` load after `now`, or (`wait`) not yet: then only what is
   * already in stays. Everything else goes.
   */
  want(now: readonly JoinedScan[], later: readonly JoinedScan[] = [], wait = false) {
    const wanted = new Map(now.map((s) => [s.key, s]));
    for (const s of later) if (!wanted.has(s.key) && (!wait || this.entries.has(s.key))) wanted.set(s.key, s);
    for (const [key, e] of this.entries) {
      if (wanted.has(key)) continue;
      e.loading?.abort();
      this.entries.delete(key);
    }
    for (const [key, scan] of wanted) if (!this.entries.has(key)) this.entries.set(key, { scan, loaded: null, failures: 0, after: 0, loading: null });
    this.order = [...wanted.keys()];
    this.next();
  }

  get(key: string): LoadedScan | null {
    return this.entries.get(key)?.loaded ?? null;
  }

  /** In, or given up on: nothing to wait for. */
  settled(key: string): boolean {
    const e = this.entries.get(key);
    return !!e && (!!e.loaded || e.failures > 0);
  }

  /** How many bytes of scans it holds. */
  get bytes(): number {
    let n = 0;
    for (const e of this.entries.values()) n += e.loaded?.piece.data.length ?? 0;
    return n;
  }

  /** Drop everything, until something is wanted again. */
  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const e of this.entries.values()) e.loading?.abort();
    this.entries.clear();
    this.order = [];
  }

  private next() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    let busy = 0;
    for (const e of this.entries.values()) if (e.loading) busy++;
    const now = performance.now();
    let soonest = Infinity;
    for (const key of this.order) {
      if (busy >= AT_ONCE) return;
      const e = this.entries.get(key);
      if (!e || e.loaded || e.loading || e.failures > AGAIN_MS.length) continue;
      if (e.after > now) {
        soonest = Math.min(soonest, e.after);
        continue;
      }
      busy++;
      void this.start(key, e);
    }
    if (soonest < Infinity) this.timer = setTimeout(() => this.next(), soonest - now + 5);
  }

  private async start(key: string, e: Entry) {
    const control = new AbortController();
    if (![...this.entries.values()].some((other) => other.loading)) this.row = { from: performance.now(), bytes: 0 };
    e.loading = control;
    try {
      const piece = await this.load(key, control.signal, (bytes) => {
        const { row } = this;
        row.bytes += bytes;
        const ms = performance.now() - row.from;
        if (row.bytes >= ENOUGH_BYTES || ms >= ENOUGH_MS) this.slow = row.bytes < SLOW * ms;
      });
      if (control.signal.aborted) return;
      e.loaded = loadedScan(e.scan, piece);
    } catch {
      if (control.signal.aborted) return;
      // Not there, or not a piece: the next list may have another one in its place.
      e.after = performance.now() + (AGAIN_MS[e.failures] ?? 0);
      e.failures++;
    }
    e.loading = null;
    this.onChange();
    this.next();
  }
}

type Connection = EventTarget & { saveData?: boolean; type?: string; effectiveType?: string };
const connection = () => (typeof navigator === "undefined" ? undefined : (navigator as Navigator & { connection?: Connection }).connection);

/**
 * On a phone's mobile connection, a slow one, or with "save data" on, only the newest scans load; the older frames of the
 * loop stay NOAA's. Browsers that don't tell (Safari, Firefox) count as having enough.
 */
export function savesData(): boolean {
  const c = connection();
  return !!c && (c.saveData === true || c.type === "cellular" || /^(slow-)?2g$|^3g$/.test(c.effectiveType ?? ""));
}

/** Tells when that may have changed: a phone leaves the Wi-Fi with the map open. */
export function watchConnection(changed: () => void): () => void {
  const c = connection();
  c?.addEventListener?.("change", changed);
  return () => c?.removeEventListener?.("change", changed);
}
