import type { RadarLayerManager } from "./layer-manager";
import { viewOf, type View } from "./near-tiles";

/** What of MapLibre's tiles this needs. */
export interface TileLike {
  state: string;
  tileID: { key: string; overscaledZ: number; wrap: number; canonical: { z: number; x: number; y: number } };
  hasData(): boolean;
}
interface TilesLike {
  _inViewTiles: { getAllTiles(): TileLike[]; getTileById(key: string): TileLike | undefined };
  _loadTile(tile: TileLike, key: string, state: string, hadData: boolean): Promise<void>;
}

/** As the loop names its sources (see ./lighter). */
const SOURCE_PREFIX = "radar-src-";
/** After so long what failed is asked for again; the last wait stays. Each page waits a little more or less, so that they don't all come at once. */
export const WAITS_MS = [3_000, 10_000, 30_000, 60_000];
/** With a failure so long after the last try it's another trouble, which begins with the short waits. */
const ANEW_MS = 150_000;
/** The map is moving: a moment later, then. */
const MOVES_MS = 1_000;
const AT_ONCE = 4;
/** An empty square seen this long is told of: with the looks a second apart and the note's own file, some five seconds after the tile failed. */
export const TOLD_MS = 3_500;
const LOOK_MS = 1_000;

const id = ({ tileID: { wrap, canonical: { z, x, y } } }: TileLike) => ({ wrap, z, x, y });
/** Whether `a` lies over all of `b`, as a coarser tile does. */
const over = (a: TileLike, b: TileLike) => {
  const [p, q] = [id(a), id(b)];
  const d = q.z - p.z;
  return d > 0 && p.wrap === q.wrap && q.x >> d === p.x && q.y >> d === p.y;
};
const inView = (tile: TileLike, v: View | null) => {
  if (!v) return true;
  const { z, x, y, wrap } = id(tile);
  const n = 2 ** z;
  return y / n < v.south && (y + 1) / n > v.north && x / n + wrap < v.east && (x + 1) / n + wrap > v.west;
};

/** An error of a moment ago has come here by way of the loop by then. */
const told = () => new Promise<void>((r) => setTimeout(r));

/**
 * Tiles of the radar that failed (a weak line, a server that is busy on a day of storms) leave a square of the map
 * empty, which looks dry. MapLibre puts a coarser tile there if it can have one, and never asks again for the one that
 * failed. This does, one first and the others once that has come, so that pages in their thousands don't fall upon a
 * server that is just starting again; and it tells the loop which frames have an empty square in view.
 *
 * A tile stays "failed" while it's asked for again. MapLibre's own ways (`refreshTiles`) call it "expired" meanwhile,
 * which counts as a picture: the coarser one under it would go, and the frame wouldn't be ready.
 */
class Mender {
  /** Only those with an error: a tile the server doesn't have (404) is a dry one. */
  private readonly failed = new Set<TileLike>();
  private turn = 0;
  private last = -Infinity;
  private asking = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private looks: ReturnType<typeof setTimeout> | undefined;
  private readonly since = new Map<string, number>();

  constructor(private readonly loop: RadarLayerManager) {}

  fail(tile: TileLike) {
    this.failed.add(tile);
    this.plan();
    this.looks ??= setTimeout(this.look, LOOK_MS);
  }

  private tiles(frame: string): TilesLike | undefined {
    const t = (this.loop.map as { style?: { tileManagers?: Record<string, Partial<TilesLike>> } }).style?.tileManagers?.[SOURCE_PREFIX + frame];
    return typeof t?._loadTile === "function" && typeof t._inViewTiles?.getAllTiles === "function" ? (t as TilesLike) : undefined;
  }

  /** What failed and is still wanted, by frame, the one on screen first. Coarser tiles only stand in for others: they aren't. */
  private wanted(): { frame: string; tiles: TilesLike; missing: TileLike[]; all: TileLike[] }[] {
    const { frameList, visibleId } = this.loop;
    const ids = frameList.filter((f) => !f.image && !f.sweep).map((f) => f.id);
    const held = new Set<TileLike>();
    const found = ids.sort((a, b) => +(b === visibleId) - +(a === visibleId)).flatMap((frame) => {
      const tiles = this.tiles(frame);
      if (!tiles) return [];
      const all = tiles._inViewTiles.getAllTiles();
      for (const t of all) held.add(t);
      const missing = all.filter((t) => t.state === "errored" && this.failed.has(t) && !all.some((b) => over(t, b)));
      return [{ frame, tiles, missing, all }];
    });
    // Those that came, or left with their frame or the view.
    for (const t of this.failed) if (t.state !== "errored" || !held.has(t)) this.failed.delete(t);
    return found;
  }

  private plan(wait?: number) {
    if (this.timer || this.asking) return;
    if (Date.now() - this.last > ANEW_MS) this.turn = 0;
    this.timer = setTimeout(() => void this.ask(), wait ?? WAITS_MS[Math.min(this.turn, WAITS_MS.length - 1)]! * (0.8 + Math.random() * 0.4));
  }

  private async ask() {
    this.timer = undefined;
    if (this.loop.destroyed) return;
    const jobs = this.wanted().flatMap(({ tiles, missing }) => missing.map((tile) => ({ tiles, tile })));
    if (!jobs.length) return;
    // Nobody looks, or the map goes elsewhere.
    if (globalThis.document?.hidden || (this.loop.map as { isMoving?(): boolean }).isMoving?.()) return this.plan(MOVES_MS);
    this.asking = true;
    this.last = Date.now();
    this.turn++;
    const load = async ({ tiles, tile }: (typeof jobs)[number]) => {
      if (tile.state !== "errored" || tiles._inViewTiles.getTileById(tile.tileID.key) !== tile) return;
      this.failed.delete(tile);
      // An error comes back by way of the loop (`fail`).
      await tiles._loadTile(tile, tile.tileID.key, "errored", false);
    };
    const [first, ...rest] = jobs;
    await load(first!);
    await told();
    if (!this.failed.has(first!.tile)) {
      await Promise.all(Array.from({ length: AT_ONCE }, async () => {
        for (let job; (job = rest.shift()) && !this.loop.destroyed; ) await load(job);
      }));
    }
    await told();
    this.asking = false;
    if (this.loop.destroyed) return;
    this.look();
    if (this.failed.size) this.plan();
    else this.turn = 0;
  }

  /** Which frames have lost nothing any more, and which have an empty square in view, and for how long. */
  private readonly look = () => {
    clearTimeout(this.looks);
    this.looks = undefined;
    if (this.loop.destroyed) return;
    const view = viewOf(this.loop.map);
    const now = Date.now();
    const bare = new Set<string>();
    const mended: string[] = [];
    for (const { frame, missing, all } of this.wanted()) {
      if (!missing.length) mended.push(frame);
      const drawn = all.filter((t) => t.hasData());
      if (!missing.some((t) => inView(t, view) && !drawn.some((a) => over(a, t)))) {
        this.since.delete(frame);
        continue;
      }
      if (!this.since.has(frame)) this.since.set(frame, now);
      // While one is told of, the next scan of the same trouble is at once.
      if (this.loop.bare.size || now - this.since.get(frame)! >= TOLD_MS) bare.add(frame);
    }
    this.loop.mended(mended, bare);
    if (this.failed.size) this.looks = setTimeout(this.look, LOOK_MS);
    else this.since.clear();
  };
}

const menders = new WeakMap<RadarLayerManager, Mender>();
/** A tile of this loop came back as an error. */
export function mend(loop: RadarLayerManager, tile: unknown): void {
  if (loop.destroyed || !(tile as TileLike | undefined)?.tileID?.key) return;
  let m = menders.get(loop);
  if (!m) menders.set(loop, (m = new Mender(loop)));
  m.fail(tile as TileLike);
}
