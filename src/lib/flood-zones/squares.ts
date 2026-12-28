import { MASK_ZOOM } from "./mask";
import { cellsOf, femaMaps, packZones, unmapped } from "./mask-pack";

/**
 * The squares of FEMA's map that the map on screen needs: each asked for once, dropped when nothing on screen wants it
 * any more, and asked for again, less and less often, when it didn't come.
 */
export interface Square {
  state: "loading" | "ready" | "failed";
  /** Which zones are where (mask-pack.ts `cellsOf`), once it's here. */
  cells: Uint8Array | null;
  /** The map tiles drawn empty because it didn't come: they're drawn again when it does. */
  blank: Map<string, { z: number; x: number; y: number }>;
}
interface Held extends Square {
  wanted: number;
  stop: AbortController;
  done: Promise<void>;
  failures: number;
  retryAt: number;
}

export interface SquareSource {
  /** The square as it's kept (packed, maybe gzipped). */
  fetch: (x: number, y: number, signal: AbortSignal) => Promise<Uint8Array>;
  /** Hands it to the drawer, which answers with its cells. */
  add: (key: string, bytes: Uint8Array) => Promise<Uint8Array>;
  /** Something about the squares changed. */
  changed: () => void;
  /** These map tiles can be drawn now. */
  redraw: (tiles: { z: number; x: number; y: number }[]) => void;
}

/** The server has tried a few times itself before it gives up, so these are long. */
const RETRY_MS = [8_000, 20_000, 60_000, 180_000];

export class Squares {
  private readonly held = new Map<string, Held>();
  private emptyCells: Uint8Array | null = null;
  private emptyBytes: Uint8Array | null = null;

  constructor(private readonly src: SquareSource) {}

  get(key: string): Square | undefined {
    return this.held.get(key);
  }

  /** Resolves when the square is here or has failed; rejects only when `signal` does. */
  async want(key: string, signal: AbortSignal): Promise<Square> {
    signal.throwIfAborted();
    const h = this.held.get(key) ?? this.start(key);
    if (h.state !== "loading") return h;
    h.wanted++;
    let leave = () => {};
    try {
      await Promise.race([
        h.done,
        new Promise((_, reject) => {
          leave = () => reject(signal.reason);
          signal.addEventListener("abort", leave, { once: true });
        }),
      ]);
      return h;
    } finally {
      signal.removeEventListener("abort", leave);
      h.wanted--;
      // Nobody is waiting any more: off screen before it came.
      if (signal.aborted && h.wanted === 0 && h.state === "loading" && this.held.get(key) === h && !h.blank.size) {
        h.stop.abort();
        this.held.delete(key);
        this.src.changed();
      }
    }
  }

  private start(key: string): Held {
    const h: Held = { state: "loading", cells: null, blank: new Map(), wanted: 0, stop: new AbortController(), done: Promise.resolve(), failures: 0, retryAt: 0 };
    this.held.set(key, h);
    h.done = this.load(key, h);
    this.src.changed();
    return h;
  }

  private async load(key: string, h: Held) {
    const [x, y] = key.split("/").map(Number) as [number, number];
    const { signal } = h.stop;
    try {
      if (femaMaps(x, y)) h.cells = await this.src.add(key, await this.src.fetch(x, y, signal));
      else {
        // Abroad and far out at sea there's nothing to ask for.
        const none = this.emptyBytes ? null : unmapped().zones;
        if (none) {
          this.emptyBytes = packZones(none);
          this.emptyCells = cellsOf(none);
        }
        await this.src.add(key, this.emptyBytes!);
        h.cells = this.emptyCells;
      }
      h.state = "ready";
      h.failures = 0;
    } catch {
      if (signal.aborted) return;
      h.state = "failed";
      h.retryAt = Date.now() + RETRY_MS[Math.min(h.failures, RETRY_MS.length - 1)]!;
      h.failures++;
    }
    if (h.state === "ready" && h.blank.size) {
      const tiles = [...h.blank.values()];
      h.blank.clear();
      this.src.redraw(tiles);
    }
    this.src.changed();
  }

  /** Asks again for the squares in view that failed, once their wait is over (`now` left out: at once). */
  retry(keys: Iterable<string>, now = Infinity) {
    let any = false;
    for (const key of keys) {
      const h = this.held.get(key);
      if (h?.state !== "failed" || h.retryAt > now) continue;
      h.state = "loading";
      h.done = this.load(key, h);
      any = true;
    }
    if (any) this.src.changed();
  }

  /** The drawer doesn't have it any more: load it again (the browser's own copy, mostly). */
  forget(key: string) {
    this.held.delete(key);
  }

  /** Nothing is on screen any more: what's under way stops, what's here stays. */
  stop() {
    for (const [key, h] of this.held) {
      h.blank.clear();
      if (h.state !== "loading") continue;
      h.stop.abort();
      this.held.delete(key);
    }
  }
}

export const squareAddress = (x: number, y: number) => `/api/flood-zones/${MASK_ZOOM}/${x}/${y}`;
