/**
 * Something of the ground at once, and the fine heights when they come. MapLibre draws a tile when it's there and
 * nothing before: mountains stood in the map as cliffs beside flat squares until the last tile had come. So a tile that
 * takes its time is first answered with its part of a tile some zooms farther out (coarseZoom), one of which lies under dozens, and
 * is asked for again (`again`) once its own heights are here. When they never come, the coarse ones stay.
 * Pure; components/map/own-ground-code.ts gives it to MapLibre.
 */
import type { ElevationTiles, Pixels } from "./elevation-tiles";

/** The coarse zoom for each: near and far tiles of a tilted map share theirs, so a view needs only a handful. */
export const coarseZoom = (z: number) => (z >= 12 ? 9 : z >= 10 ? 7 : z - 3);
/** The farthest zoom that is answered this way: before it, the coarse one would be as big as a continent. */
const FROM_ZOOM = 7;
/** On a thin line all share it, so what stands for the whole view goes first: the fine ones wait until all of that is here, but not longer than this (ms). */
const HEAD_START_MS = 4000;
/** One whose own coarse tile is here waits only this long for the others (ms): one that hangs holds back what lies in it, and nothing else. */
const OTHERS_MS = 2000;
/** A tile this close behind the coarse one isn't worth drawing twice (ms): on a fast line most are. */
const GRACE_MS = 200;
/** Fine ones that come together are asked for together (ms). */
const TOGETHER_MS = 120;

const height = (px: Uint8ClampedArray, i: number) => (px[i]! << 16) | (px[i + 1]! << 8) | px[i + 2]!;

/** The part of a tile that is tile `x`, `y` of so many zooms closer in, as large as the whole: smooth between its heights. */
export function part(px: Uint8ClampedArray, size: number, zooms: number, x: number, y: number): Pixels {
  const n = 2 ** zooms;
  const out = new Uint8ClampedArray(px.length) as Pixels;
  const last = size - 1;
  const at = (o: number, i: number) => Math.min(last, Math.max(0, ((o % n) * size + i + 0.5) / n - 0.5));
  for (let j = 0, p = 0; j < size; j++) {
    const v = at(y, j);
    const y0 = Math.floor(v);
    const a = y0 * size;
    const b = Math.min(last, y0 + 1) * size;
    const f = v - y0;
    for (let i = 0; i < size; i++, p += 4) {
      const u = at(x, i);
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

interface Setup {
  tiles: { get: ElevationTiles["get"]; kept: Pick<ReadonlyMap<string, Pixels>, "has"> };
  /** Asks for these tiles ("z/x/y") of a source once more; what is drawn of them stays until then. While the map moves it may do nothing: `rest` asks again. */
  again: (source: string, keys: string[]) => void;
  wait?: (ms: number) => Promise<void>;
}

/** A tile shown coarsely: its fine one is on the way, here, or didn't come. */
interface Owed {
  state: "coming" | "here" | "gone";
  stop: AbortController;
}
/** So many are remembered for each source. */
const MOST = 400;

export class GroundFirst {
  private readonly owed = new Map<string, Map<string, Owed>>();
  private readonly telling = new Set<string>();
  /** What the whole view is waiting for: coarse tiles on their way, and those of a tilted map's horizon, by how many ask. */
  private readonly heads = new Map<string, number>();
  private waiting: (() => void)[] = [];
  private readonly wait: (ms: number) => Promise<void>;
  constructor(private readonly setup: Setup) {
    this.wait = setup.wait ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  /** Asks for a tile the fine ones wait for. */
  private async head(key: string, signal: AbortSignal): Promise<Pixels> {
    this.heads.set(key, (this.heads.get(key) ?? 0) + 1);
    let over = false;
    const end = () => {
      if (over) return;
      over = true;
      const left = this.heads.get(key)! - 1;
      if (left) this.heads.set(key, left);
      else this.heads.delete(key);
      this.next();
    };
    void this.wait(HEAD_START_MS).then(end);
    try {
      return await this.setup.tiles.get(key, signal);
    } finally {
      end();
    }
  }
  /** Lets the fine ones go when nothing for the whole view is missing. */
  private next() {
    if (!this.heads.size) for (const go of this.waiting.splice(0)) go();
  }
  /** A fine tile, when it's its turn. Each waits no longer than that itself: on a map that keeps moving there is always a new coarse one on its way. */
  private async close(key: string, signal: AbortSignal, coarse: Promise<unknown>): Promise<Pixels> {
    const others = coarse.then(
      () => this.wait(OTHERS_MS),
      () => {},
    );
    if (this.heads.size) await Promise.race([new Promise<void>((go) => this.waiting.push(go)), others, this.wait(HEAD_START_MS)]);
    signal.throwIfAborted();
    return this.setup.tiles.get(key, signal);
  }

  /** How many zooms farther out the tile lies that stands in for one: the closest of those that are here, else one that is on its way, and only then one more. */
  private standIn(z: number, x: number, y: number): number {
    const at = (by: number) => `${z - by}/${x >> by}/${y >> by}`;
    const usual = z - coarseZoom(z);
    for (let by = 1; by <= usual; by++) if (this.setup.tiles.kept.has(at(by))) return by;
    for (let by = 1; by <= usual; by++) if (this.heads.has(at(by))) return by;
    return usual;
  }

  /** The heights of a tile for a source, the best there are soon. `signal`: it isn't wanted any more. */
  async get(source: string, key: string, signal: AbortSignal): Promise<Pixels> {
    const [z, x, y] = key.split("/").map(Number) as [number, number, number];
    const { tiles } = this.setup;
    if (z < FROM_ZOOM || tiles.kept.has(key) || this.heads.has(key)) {
      this.owed.get(source)?.delete(key);
      return this.head(key, signal);
    }
    const by = this.standIn(z, x, y);
    const [fine, coarse] = [new AbortController(), new AbortController()];
    const leave = () => [fine, coarse].forEach((c) => c.abort());
    if (signal.aborted) leave();
    signal.addEventListener("abort", leave, { once: true });
    const far = this.head(`${z - by}/${x >> by}/${y >> by}`, coarse.signal);
    const mine = this.close(key, fine.signal, far);
    const soon = far.then(async (px) => {
      await this.wait(GRACE_MS);
      return px;
    });
    soon.catch(() => {});
    try {
      const first = await Promise.any([mine.then((px) => ({ px, fine: true })), soon.then((px) => ({ px, fine: false }))]).catch((err: AggregateError) => {
        throw err.errors[0];
      });
      if (first.fine) {
        coarse.abort();
        this.owed.get(source)?.delete(key);
        return first.px;
      }
    } finally {
      // From here on the fine one is wanted for itself.
      signal.removeEventListener("abort", leave);
    }
    const owed = this.owed.get(source) ?? new Map<string, Owed>();
    this.owed.set(source, owed);
    const one: Owed = { state: "coming", stop: fine };
    owed.delete(key);
    owed.set(key, one);
    if (owed.size > MOST) owed.delete(owed.keys().next().value!);
    mine.then(
      () => {
        one.state = "here";
        void this.tell(source);
      },
      () => void (one.state = "gone"),
    );
    const px = await soon;
    return part(px, Math.sqrt(px.length / 4), by, x, y);
  }

  /** Asks again for what has come. A tile that wasn't drawn yet doesn't listen, so a few times, and when the map has moved (`rest`). */
  private async tell(source: string) {
    if (this.telling.has(source)) return;
    this.telling.add(source);
    for (let k = 0; k < 6; k++) {
      await this.wait(TOGETHER_MS * 2 ** k);
      const keys = this.keys(source, (o) => o.state === "here");
      if (!keys.length) break;
      this.setup.again(source, keys);
    }
    this.telling.delete(source);
  }
  private keys = (source: string, which: (o: Owed, key: string) => boolean) => [...(this.owed.get(source) ?? [])].filter(([key, o]) => which(o, key)).map(([key]) => key);

  /** Nothing is left to draw. On a slow phone a tile may be drawn only after the last time it was asked for: what is here goes on the map now. */
  idle(source: string) {
    const keys = this.keys(source, (o) => o.state === "here");
    if (keys.length) this.setup.again(source, keys);
  }

  /** The map has come to rest. Tiles back in view with their coarse heights get the fine ones, and those that left it aren't waited for. */
  rest(source: string, inView: (key: string) => boolean) {
    for (const [key, o] of this.owed.get(source) ?? []) if (o.state === "coming" && !inView(key)) o.stop.abort();
    const keys = this.keys(source, (o, key) => o.state !== "coming" && inView(key));
    if (keys.length) this.setup.again(source, keys);
  }
  /** The source is gone, and what was still coming for it isn't wanted. */
  drop(source: string) {
    for (const o of this.owed.get(source)?.values() ?? []) if (o.state === "coming") o.stop.abort();
    this.owed.delete(source);
  }
}
