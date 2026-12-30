import type { RadarLayerManager } from "./layer-manager";
import { viewOf, type View } from "./near-tiles";

/** What of MapLibre's tiles this needs. */
export interface TileLike {
  state: string;
  /** Counts up from one tile to the next: in this order they stand in MapLibre's queue. */
  uid: number;
  tileID: { key: string; overscaledZ: number; wrap: number; canonical: { z: number; x: number; y: number } };
  hasData(): boolean;
  abortController?: { abort(): void; readonly signal: { readonly aborted: boolean } };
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
/** There's a new list of scans, or the connection is back: within so long, each page at another moment. */
const SOON_MS = 2_000;
const AT_ONCE = 4;
/**
 * A tile asked for again has failed again without an answer by then: a server may take a question and say nothing. Each
 * time that happens the next one gets twice as long, or on a line that takes 20 seconds none would ever come.
 */
export const PATIENCE_MS = 15_000;
const MOST_PATIENCE_MS = 240_000;
/** Once it's known how long an answer takes, the next ones get this many times as long. */
const LEEWAY = 2;
/**
 * And one that was asked for the first time, in a frame where others failed: MapLibre itself waits for as long as the
 * browser does, some minutes, and the frame with it. Not sooner, and counted from when the last tile of the loop came:
 * until then it may wait in MapLibre's own queue. That one goes in order, so once a tile asked for later has come, this
 * one is on its way for certain, and new scans that come in don't change that. Twice as long the next time, as above.
 */
export const FIRST_MS = 45_000;
/** An empty square seen this long is told of: with the looks a second apart and the note's own file, some five seconds after the tile failed. */
export const TOLD_MS = 3_500;
const LOOK_MS = 1_000;
/** MapLibre has so many tiles on their way at most. With more than that waiting and nothing coming, one more that is late is given up on this often: a server that is back must get a new one to answer. */
const LANES = 16;
const PROBE_MS = 5_000;
/** A question from a silence that's over gets at least this long: newer ones were answered. */
const STALE_MS = 5_000;
/** The browser's word on when a tile was sent comes within so long of the tile. */
const NEWS_MS = 3_000;
/** Looks further apart than this: the page slept. */
const SLEPT_MS = 5_000;

const id = ({ tileID: { wrap, canonical: { z, x, y } } }: TileLike) => ({ wrap, z, x, y });
/** Whether `a` lies over all of `b`, as a coarser tile does. */
const over = (a: TileLike, b: TileLike) => {
  const [p, q] = [id(a), id(b)];
  const d = q.z - p.z;
  return d > 0 && p.wrap === q.wrap && q.x >> d === p.x && q.y >> d === p.y;
};
type Square = ReturnType<typeof id>;
const inView = ({ z, x, y, wrap }: Square, v: View | null) => {
  if (!v) return true;
  const n = 2 ** z;
  return y / n < v.south && (y + 1) / n > v.north && x / n + wrap < v.east && (x + 1) / n + wrap > v.west;
};
/** Whether any of a square that is in view has no picture: `drawn` are the finer tiles that have one. After zooming out, those from before lie over a part of it. */
function shows(q: Square, drawn: readonly Square[], v: View | null): boolean {
  if (!inView(q, v)) return false;
  const finer = drawn.filter((a) => a.wrap === q.wrap && a.z >= q.z && a.x >> (a.z - q.z) === q.x && a.y >> (a.z - q.z) === q.y);
  if (!finer.length) return true;
  if (finer.some((a) => a.z === q.z)) return false;
  return [0, 1].some((i) => [0, 1].some((j) => shows({ wrap: q.wrap, z: q.z + 1, x: 2 * q.x + i, y: 2 * q.y + j }, finer, v)));
}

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
  /** Those asked for again just now. They're as missing as the others until they're in. */
  private readonly coming = new Set<TileLike>();
  /** How often each failed again: the one that did least asks first, or one that never comes would hold up all the others. */
  private readonly tries = new WeakMap<TileLike, number>();
  private turn = 0;
  private last = -Infinity;
  private asking = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private looks: ReturnType<typeof setTimeout> | undefined;
  private readonly since = new Map<string, number>();
  private patience = PATIENCE_MS;
  /** The frames in trouble, until all of their tiles are in, and since when each tile in them has been on its way. */
  private readonly trouble = new Set<string>();
  private readonly asked = new WeakMap<TileLike, { at: number; patience: number }>();
  private readonly came = new WeakSet<TileLike>();
  private heard = 0;
  private first = FIRST_MS;
  /** The latest that any tile which has come was asked for, and since when it's known of others that they were sent. */
  private passed = 0;
  private readonly sent = new WeakMap<TileLike, number>();
  /** How long an answer took lately; and whether the browser says it, or it's judged by when the tiles came. */
  private took = 0;
  private exact = false;
  /** When the looks last began to come regularly, and the last of them. */
  private awake = 0;
  private looked = 0;
  /** When a tile that was late was given up on, to see whether another question is answered; and the others that were late then. */
  private probed: number | undefined;
  private overdue: TileLike[] = [];
  private probedLast = 0;
  /** When the last question was sent that has been answered since, or waited for in vain. */
  private tested = 0;
  /** When the server last answered anything, be it that it's busy. */
  private spoke = 0;
  private readonly watch: PerformanceObserver | undefined;

  constructor(private readonly loop: RadarLayerManager) {
    // The browser knows when each one was really sent, and MapLibre's queue isn't in it.
    try {
      this.watch = new PerformanceObserver((list) => this.answered(list.getEntries() as PerformanceResourceTiming[]));
      this.watch.observe({ type: "resource" });
    } catch {
      /* then it goes by the tiles alone */
    }
  }

  private answered(entries: readonly PerformanceResourceTiming[]) {
    const ours = new Set(this.loop.frameList.map((f) => f.tileUrl.split(/[?{]/)[0]!).filter(Boolean));
    for (const { name, startTime, duration, responseStatus } of entries) {
      // One that was given up on has no status, nor has any in an older browser.
      if (!responseStatus || ![...ours].some((url) => name.startsWith(url))) continue;
      this.tested = Math.max(this.tested, performance.timeOrigin + startTime);
      this.spoke = Date.now();
      if (responseStatus >= 400) continue;
      this.took = Math.max(duration, this.exact ? this.took * 0.8 : 0);
      this.exact = true;
    }
  }

  private collect(): boolean {
    for (const tiles of this.loop.failed.values()) for (const tile of tiles.splice(0) as (TileLike | undefined)[]) if (tile?.tileID?.key) this.failed.add(tile);
    return this.failed.size > 0;
  }

  /** Takes over what failed until now: also what did while this file couldn't be had. */
  take() {
    if (!this.collect()) return;
    this.plan();
    this.looks ??= setTimeout(this.look, LOOK_MS);
  }

  able = () => this.loop.frameList.some((f) => this.tiles(f.id));

  private tiles(frame: string): TilesLike | undefined {
    const t = (this.loop.map as { style?: { tileManagers?: Record<string, Partial<TilesLike>> } }).style?.tileManagers?.[SOURCE_PREFIX + frame];
    return typeof t?._loadTile === "function" && typeof t._inViewTiles?.getAllTiles === "function" ? (t as TilesLike) : undefined;
  }

  /**
   * What failed and isn't in yet, by frame, the one on screen first. `wanted`: without the coarser tiles that only stand
   * in for finer ones, which MapLibre asks for where one of those has no picture.
   */
  private missing(): { frame: string; tiles: TilesLike; missing: TileLike[]; wanted: TileLike[]; all: TileLike[] }[] {
    // First: a frame with a failed tile nobody here has heard of would pass for a whole one.
    this.collect();
    const { frameList, visibleId } = this.loop;
    const ids = frameList.filter((f) => !f.image && !f.sweep).map((f) => f.id);
    const held = new Set<TileLike>();
    const found = ids.sort((a, b) => +(b === visibleId) - +(a === visibleId)).flatMap((frame) => {
      const tiles = this.tiles(frame);
      if (!tiles) return [];
      const all = tiles._inViewTiles.getAllTiles();
      for (const t of all) {
        held.add(t);
        // Given up on while it waited in MapLibre's queue, which drops it without a word: it would be "loading" for good.
        if (t.state === "loading" && t.abortController?.signal.aborted) {
          t.state = "errored";
          this.failed.add(t);
          // It had no lane to give back: the next one, then.
          this.probedLast = 0;
        }
      }
      const missing = all.filter((t) => t.state === "errored" && (this.failed.has(t) || this.coming.has(t)));
      return [{ frame, tiles, missing, wanted: missing.filter((t) => !all.some((b) => !b.hasData() && over(t, b))), all }];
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

  readonly now = () => {
    if (this.loop.destroyed) {
      // Or they'd keep the whole map until they're over.
      clearTimeout(this.timer);
      clearTimeout(this.looks);
      for (const tile of this.coming) tile.abortController?.abort();
      this.watch?.disconnect();
      return;
    }
    if (this.asking || !this.failed.size) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.plan(SOON_MS * (0.25 + 0.75 * Math.random()));
  };

  private async ask() {
    this.timer = undefined;
    if (this.loop.destroyed) return;
    const tried = (t: TileLike) => this.tries.get(t) ?? 0;
    const jobs = this.missing().flatMap(({ tiles, wanted }) => wanted.map((tile) => ({ tiles, tile }))).sort((a, b) => tried(a.tile) - tried(b.tile));
    if (!jobs.length) return;
    // Nobody looks, or the map goes elsewhere.
    if (globalThis.document?.hidden || (this.loop.map as { isMoving?(): boolean }).isMoving?.()) return this.plan(MOVES_MS);
    this.asking = true;
    this.last = Date.now();
    this.turn++;
    const [first, ...rest] = jobs;
    if (await this.load(first!)) {
      this.turn = 1;
      // Two misses in a row, and it's in trouble again: the others wait for the next turn.
      await Promise.all(Array.from({ length: AT_ONCE }, async () => {
        for (let job, missed = 0; missed < 2 && (job = rest.shift()) && !this.loop.destroyed; ) missed = (await this.load(job)) ? 0 : missed + 1;
      }));
    }
    this.asking = false;
    if (this.loop.destroyed) return;
    this.look();
    if (this.failed.size) this.plan();
    else {
      this.turn = 0;
      this.patience = PATIENCE_MS;
      this.first = FIRST_MS;
    }
  }

  /** Whether the server answered for this tile, be it that it has none. */
  private async load({ tiles, tile }: { tiles: TilesLike; tile: TileLike }): Promise<boolean> {
    if (tile.state !== "errored" || tiles._inViewTiles.getTileById(tile.tileID.key) !== tile) return true;
    this.failed.delete(tile);
    this.coming.add(tile);
    const { patience } = this;
    const began = Date.now();
    /** Asked while nothing came: once a later one is answered, there's no need to wait this one out. */
    const silent = began - Math.max(this.heard, this.spoke) > PATIENCE_MS;
    this.asked.set(tile, { at: began, patience });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const answer = tiles._loadTile(tile, tile.tileID.key, "errored", false);
    const { signal } = tile.abortController ?? {};
    let left = false;
    const late = new Promise<void>((r) => {
      const check = () => {
        // It went with its scan or out of view: from MapLibre's queue no word of that comes, and the others wait.
        if (signal?.aborted) return void ((left = true), r());
        // Others that came meanwhile may have shown how slow the line is.
        const usual = this.usual();
        const over = silent && this.tested > began;
        const more = began + Math.max(over ? STALE_MS : patience, usual) - Date.now();
        if (more > 0) return void (timer = setTimeout(check, Math.min(more, LOOK_MS)));
        // And the next question comes soon.
        if (over) this.turn = 0;
        this.failed.add(tile);
        // Of several at once, all from the same: they're one trouble.
        this.patience = Math.max(this.patience, Math.min(MOST_PATIENCE_MS, patience * 2));
        tile.abortController?.abort();
        r();
      };
      timer = setTimeout(check, LOOK_MS);
    });
    await Promise.race([answer, late]);
    clearTimeout(timer);
    // An error comes back by way of the loop (`take`).
    await told();
    this.coming.delete(tile);
    if (left) return true;
    this.tested = Math.max(this.tested, began);
    if (!this.failed.has(tile)) {
      if (!this.exact) this.took = Date.now() - began;
      return true;
    }
    this.tries.set(tile, (this.tries.get(tile) ?? 0) + 1);
    return false;
  }

  /** How long an answer may take, by those that came. */
  private usual() {
    return Math.min(MOST_PATIENCE_MS, this.took * LEEWAY);
  }

  /** Notes what was asked for and what has come since the last look. */
  private listen(all: TileLike[], now: number) {
    if (now - this.looked > SLEPT_MS) this.awake = now;
    this.looked = now;
    for (const t of all) if (!this.asked.has(t)) this.asked.set(t, { at: now, patience: this.first });
    const before = this.heard;
    for (const t of all) {
      if (!t.hasData() || this.came.has(t)) continue;
      this.came.add(t);
      this.heard = now;
      const { at } = this.asked.get(t)!;
      this.passed = Math.max(this.passed, at);
      this.tested = Math.max(this.tested, at);
      // Where nothing came in between, or it was known to be on its way, it wasn't MapLibre's queue that took so long.
      const since = this.sent.get(t) ?? (before <= at ? at : now);
      if (!this.exact) this.took = Math.max(this.took, now - Math.max(since, this.awake));
    }
    for (const t of all) if (t.state === "loading" && !this.sent.has(t) && this.asked.get(t)!.at < this.passed) this.sent.set(t, now);
  }

  /**
   * Gives up on those that are late: they come back as errors, by way of the loop. When nothing comes the line may be
   * dead, or only very slow: so they go one by one, and the others, which may still come, once a new question has shown it.
   */
  private giveUp(waiting: TileLike[], queued: boolean, now: number) {
    if (this.probed !== undefined && this.tested >= this.probed) {
      for (const t of this.overdue) if (t.state === "loading") t.abortController?.abort();
      // The server answers: no long wait before those are asked for again.
      if (Math.max(this.heard, this.spoke) >= this.probed) {
        this.turn = 0;
        clearTimeout(this.timer);
        this.timer = undefined;
      }
      this.probed = undefined;
      this.overdue = [];
      return;
    }
    const allowed = (t: TileLike) => Math.max(this.asked.get(t)!.patience, this.usual());
    const at = (t: TileLike) => this.asked.get(t)!.at;
    const late = waiting.filter((t) => now - (this.sent.get(t) ?? Math.max(this.heard, at(t))) >= allowed(t)).sort((a, b) => a.uid - b.uid);
    // One has come, and in a moment it's known whether it was asked for after the probe: until then those that were late stay in mind.
    if (!late.length && this.overdue.length && now - this.heard < NEWS_MS) return;
    this.overdue = late;
    const [one] = late;
    if (!one) this.probed = undefined;
    else if (this.probed === undefined || (queued && now - this.probedLast >= PROBE_MS)) {
      this.probed ??= now;
      this.probedLast = now;
      this.first = Math.max(this.first, Math.min(MOST_PATIENCE_MS, allowed(one) * 2));
      // Not a word since it was asked for: the next question isn't answered in a quarter of a minute either.
      if (this.heard < at(one)) this.patience = Math.max(this.patience, allowed(one));
      one.abortController?.abort();
    }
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
    let some = false;
    const found = this.missing();
    const every = found.flatMap((f) => f.all);
    this.listen(every, now);
    const waiting: TileLike[] = [];
    for (const frame of this.trouble) if (!found.some((f) => f.frame === frame)) this.trouble.delete(frame);
    for (const { frame, missing, wanted, all } of found) {
      const coming = all.filter((t) => t.state === "loading");
      if (missing.length) this.trouble.add(frame);
      else if (!coming.length) {
        this.trouble.delete(frame);
        mended.push(frame);
      }
      if (this.trouble.has(frame)) waiting.push(...coming);
      some ||= wanted.length > 0;
      const drawn = all.filter((t) => t.hasData());
      const squares = drawn.map(id);
      if (!wanted.some((t) => !drawn.some((a) => over(a, t)) && shows(id(t), squares, view))) {
        this.since.delete(frame);
        continue;
      }
      if (!this.since.has(frame)) this.since.set(frame, now);
      // While one is told of, the next scan of the same trouble is at once.
      if (this.loop.bare.size || now - this.since.get(frame)! >= TOLD_MS) bare.add(frame);
    }
    const loading = every.filter((t) => t.state === "loading");
    const queued = loading.length > LANES;
    // Where they wait for a lane, those that hold one may be of frames in which none has failed: then it's about all of them.
    this.giveUp(queued && this.trouble.size ? loading : waiting, queued, now);
    this.loop.mended(mended, bare);
    // Also for one that only stood in for others when it failed, and is wanted itself now.
    if (some) this.plan();
    if (this.failed.size || this.coming.size || this.trouble.size) this.looks = setTimeout(this.look, LOOK_MS);
    else this.since.clear();
  };
}

const menders = new WeakMap<RadarLayerManager, Mender>();
/** Tiles of this loop came back as errors (`failed`). What it returns asks again soon, and ends this once the loop is destroyed; nothing for a map whose tiles aren't to be had. */
export function mend(loop: RadarLayerManager): (() => void) | undefined {
  if (loop.destroyed) return;
  let m = menders.get(loop);
  if (!m) menders.set(loop, (m = new Mender(loop)));
  if (!m.able()) return;
  m.take();
  return m.now;
}
