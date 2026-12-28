/**
 * RadarLayerManager — the frame pool behind fluid NEXRAD loops.
 *
 * Strategy (the "pre-buffered layer stack" used by most pro radar viewers):
 *  1. Every frame in the loop gets its own raster source + layer, added with
 *     `raster-opacity: 0`. MapLibre still requests and uploads tiles for
 *     zero-opacity layers but skips drawing them, so the whole loop is
 *     prefetched into GPU textures while costing nothing per render.
 *  2. Animation is then a pure paint-property flip (old → 0, new → α), with
 *     an optional short opacity transition for a cross-dissolve. No network
 *     and no texture upload happens on the hot path → no stutter.
 *  3. Frames are diffed by immutable id, so a new volume scan adds exactly one
 *     source and evicts the oldest; GPU textures for evicted frames are freed
 *     immediately (bounded memory regardless of session length).
 *  4. Per-frame readiness is tracked from `sourcedata`/`idle` events so the
 *     player can wait on (never display) a frame whose tiles aren't in yet.
 *  5. Below MapLibre, a service worker keeps timestamped tile responses in a
 *     bounded cache-first store (see /public/sw.js), so re-buffering after a
 *     pan/zoom is served from disk instead of the network.
 *  6. While the map moves (pan, pinch, zoom out), only the frame on screen
 *     loads: the others are hidden (hidden layers request no tiles) and
 *     reported not ready, so the loop holds still and all the bandwidth goes
 *     to the visible frame. Buffering resumes shortly after the map settles, or
 *     right away after a jump or a new size, which are over at once. A smaller
 *     size shows nothing new: there every frame goes on.
 *     A frame of future radar is one picture of the view it was made for. With
 *     one of those on screen the newest scan loads along the way as well, for
 *     the loop to go to where the picture ends (use-radar-loop), and one that
 *     doesn't reach all sides of the map isn't ready.
 *  7. Otherwise a few frames load at a time: the one on screen, which has a
 *     short head start, then the second one, which is what the loop needs to
 *     play, then the other observed scans newest first, then the
 *     forecast. All at once, every frame would wait for the others and there'd
 *     be nothing to play until the whole loop was in; this way it starts
 *     within a second or two. On a weak line the one on screen keeps the line to
 *     itself until it's in, and the others come one by one.
 *  8. Pictures that failed (a connection that was gone for a moment, a busy
 *     server) are asked for again when the list of frames changes, so with the
 *     next scan. A frame stays in the loop for an hour or two, and MapLibre
 *     alone would leave it empty for as long.
 *  9. Decoded radar (`RadarFrame.sweep`) skips all of that: one GPU layer
 *     (lib/pro/nexrad/sweep-layer) holds every sweep of the loop as textures
 *     and draws the one on screen, so those frames are always ready.
 */
import type { CustomLayerInterface } from "maplibre-gl";
import { SweepLayer, type SweepImageData } from "../pro/nexrad/sweep-layer";
import type { RadarFrame } from "./frames";
import { keepTiles } from "./keep-tiles";
import { motionPair, pictureCovers, type PictureCorners } from "./nowcast-view";
import { viewPicture } from "./view-picture";

interface PictureSource {
  updateImage(o: { url: string; coordinates: PictureCorners }): unknown;
}

export interface MapBounds {
  getWest(): number;
  getSouth(): number;
  getEast(): number;
  getNorth(): number;
}

/** The subset of maplibregl.Map we depend on (keeps this unit-testable). */
export interface RadarMap {
  addSource(
    id: string,
    source:
      | {
          type: "raster";
          tiles: string[];
          tileSize: number;
          maxzoom: number;
          minzoom?: number;
          bounds?: [number, number, number, number];
          attribution?: string;
        }
      | { type: "image"; url: string; coordinates: PictureCorners },
  ): unknown;
  removeSource(id: string): unknown;
  getSource(id: string): unknown;
  addLayer(
    layer:
      | {
          id: string;
          type: "raster";
          source: string;
          layout?: { visibility: "visible" | "none" };
          paint: Record<string, unknown>;
        }
      | CustomLayerInterface,
    beforeId?: string,
  ): unknown;
  removeLayer(id: string): unknown;
  getLayer(id: string): unknown;
  setPaintProperty(layerId: string, name: string, value: unknown): unknown;
  setLayoutProperty?(layerId: string, name: string, value: unknown): unknown;
  isSourceLoaded(id: string): boolean;
  getBounds?(): MapBounds;
  getZoom?(): number;
  on(type: string, listener: (e: unknown) => void): unknown;
  off(type: string, listener: (e: unknown) => void): unknown;
}

export interface BufferStatus {
  /** Per frame, aligned with those passed to `sync`: whether its pictures are in. */
  ready: boolean[];
  /** Per frame: only errors came back. It's empty until its pictures are asked for again. */
  failed: boolean[];
  loaded: number;
  total: number;
  /** Whether any scan's picture is in: false once those that finished only failed, null while there's no telling (or nothing to load here). */
  pictures: boolean | null;
}

export interface LayerManagerOptions {
  /** Insert radar layers beneath this layer (e.g. warnings or labels). */
  beforeId?: () => string | undefined;
  opacity?: number;
  crossfadeMs?: number;
  /** Nearest-neighbour resampling for crisp gates (velocity, CC, ZDR). */
  crisp?: boolean;
  attribution?: string;
  /** The frame on screen fades its tiles in over this long as the map moves; 0 (the default) for people who want less motion. */
  tileFadeMs?: number;
  /** The older scans as one picture of the map each, until somebody moves it or stops the loop. */
  views?: boolean;
  onStatus?: (status: BufferStatus) => void;
  /** Whether the line is weak now (lib/weak-line): then one frame loads at a time, and none beside the one on screen. */
  weak?: () => boolean;
  /** Injected for tests; defaults to requestAnimationFrame. */
  schedule?: (fn: () => void) => void;
}

const SOURCE_PREFIX = "radar-src-";
const LAYER_PREFIX = "radar-lyr-";
const VIEW_SOURCE = "radar-src-view-";
const VIEW_LAYER = "radar-lyr-view-";
const idOf = (sourceId: string) => sourceId.slice((sourceId.startsWith(VIEW_SOURCE) ? VIEW_SOURCE : SOURCE_PREFIX).length);
let sweepLayers = 0;
/** Wait this long after the map stops before buffering the rest of the loop again: the next stroke of a hand may follow. */
const RESUME_MS = 200;
/** Jumps closer together than this follow a gesture on another map. */
const JUMP_ROW_MS = 500;
/** How many frames load their tiles at once. */
const BUFFER_AT_ONCE = 3;
/**
 * The frame on screen loads alone at first, until it's in or for this long:
 * about what NOAA needs to draw a new scan. With less, the older scans, which
 * NOAA often has already drawn for somebody else, take a slow line away from it.
 */
const HEAD_START_MS = 700;
/** On a weak line it has it for this long: at 50 KB/s its pictures take three seconds and more. */
const WEAK_HEAD_START_MS = 10_000;
/** The loop's second frame loads by itself for this long: with others beside it, a slow line has it in much later, and the loop starts only then. */
const ALONE_MS = 2_000;
/** The loop's other frames leave the line to the country's warnings for this long at most (`setWaiting`). */
const WAITING_MS = 5_000;
/** A frame still loading after this long doesn't hold up the next ones. */
const SLOW_FRAME_MS = 6_000;

/** The maps whose radar is too old for its colors (lib/radar/last-loop: oldLook), and who draws on each map: other countries' and areas' radar go gray with the loop. */
const grayMaps = new WeakSet<object>();
const drawnBy = new WeakMap<object, Set<RadarLayerManager>>();
const saturation = (map: object) => (grayMaps.has(map) ? -1 : 0);
export function grayRadar(map: RadarMap, on: boolean) {
  if (on === grayMaps.has(map)) return;
  if (on) grayMaps.add(map);
  else grayMaps.delete(map);
  for (const m of drawnBy.get(map) ?? []) m.paintGray();
}

export class RadarLayerManager {
  private frames: RadarFrame[] = [];
  private visibleId: string | null = null;
  private opacity: number;
  private crossfadeMs: number;
  private crisp: boolean;
  private scheduled = false;
  private lastStatusKey = "";
  private destroyed = false;
  private moving = false;
  private resumeTimer: ReturnType<typeof setTimeout> | null = null;
  /** The move began in this very task: one that ends in it as well was a jump or a new size, not a gesture. */
  private atOnce = false;
  private jumpedAt = -Infinity;
  /** What the map showed when it last stood still. */
  private stood: { box: [number, number, number, number]; zoom: number } | null = null;
  /** The frame whose tiles fade in. */
  private fading: string | null = null;
  /** The frames that may load tiles, and since when. The others are hidden: hidden layers request none. */
  private readonly buffering = new Map<string, number>();
  /** Those let load since the map last drew: only then does it ask for their tiles, and until then it calls them loaded. */
  private readonly undrawn = new Set<string>();
  private slowTimer: ReturnType<typeof setTimeout> | null = null;
  /** The frames with at least one tile in, and those with one that failed (MapLibre calls both loaded). */
  private readonly pictured = new Set<string>();
  private readonly failed = new Set<string>();
  /** The frame that was on screen when it left the loop. It goes once the next one has faded in over it. */
  private leaving: { id: string; timer: ReturnType<typeof setTimeout> } | null = null;
  /** Decoded frames (`RadarFrame.sweep`) all draw through one GPU layer; it shows one at a time. */
  private sweeps: SweepLayer | null = null;

  constructor(
    private readonly map: RadarMap,
    private readonly opts: LayerManagerOptions = {},
  ) {
    this.opacity = opts.opacity ?? 0.85;
    this.crossfadeMs = opts.crossfadeMs ?? 0;
    this.crisp = opts.crisp ?? false;
    map.on("sourcedata", this.onData);
    map.on("idle", this.onIdle);
    map.on("error", this.onError);
    map.on("movestart", this.onMoveStart);
    map.on("moveend", this.onMoveEnd);
    map.on("render", this.onRender);
    drawnBy.set(map, (drawnBy.get(map) ?? new Set()).add(this));
    this.look();
  }

  get frameList(): readonly RadarFrame[] {
    return this.frames;
  }

  private newestOnly = false;
  private going: string | undefined;
  /** Data is saved: of the scans only the newest loads, the one on screen and the one the loop is `going` to. What our estimate has made here costs nothing and stays. */
  setNewestOnly(on: boolean, going?: string) {
    if (on === this.newestOnly && going === this.going) return;
    // Somebody has stepped on past a scan that wasn't in yet: the next one has the line to itself.
    const past = on && this.going !== going ? this.frames.findLast((f) => f.id === this.going) : undefined;
    if (past && past.id !== this.visibleId && !this.settled(past)) this.hold(past.id);
    this.newestOnly = on;
    this.going = going;
    this.scheduleStatus();
  }

  /** The scans that are one picture of the map now, and those whose squares are on their way over it. */
  private readonly views = new Map<string, NonNullable<RadarFrame["image"]>>();
  private readonly under = new Set<string>();
  private whole = false;
  private readonly sourceOf = (id: string) => (this.views.has(id) ? VIEW_SOURCE : SOURCE_PREFIX) + id;
  private readonly layerOf = (id: string) => (this.views.has(id) ? VIEW_LAYER : LAYER_PREFIX) + id;

  /** Whole squares from here on: the map moves, or the loop stands still on a scan. */
  setWhole() {
    if (this.whole || !this.opts.views) return;
    this.whole = true;
    for (const f of this.frames) {
      if (!this.views.has(f.id)) continue;
      const shown = f.id === this.visibleId;
      if (shown) this.under.add(f.id);
      else this.removeFrame(f.id);
      this.views.delete(f.id);
      this.buffering.delete(f.id);
      this.pictured.delete(f.id);
      this.addFrame(f);
      if (shown) {
        this.setLayerOpacity(f.id, this.opacity);
        this.allow(f.id);
      }
    }
    this.scheduleStatus();
  }

  /** The scans whose squares were asked for: one that comes back into the loop has them in the browser's cache. */
  private readonly had = new Set<string>();
  /** Not for the newest scan, nor for those from the one our estimate is made with on: it moves on to the next of them, and needs their squares whole. */
  private asView(f: RadarFrame) {
    const b = this.opts.views && !this.whole && !f.forecast && !f.sweep ? this.map.getBounds?.() : undefined;
    if (!b) return null;
    const scans = this.frames.filter((x) => !x.forecast);
    const from = motionPair(scans)?.[0].time ?? scans.at(-1)?.time ?? Infinity;
    if (f.time >= from || f.id === scans.at(-1)?.id || this.had.has(f.id)) return null;
    return viewPicture(f, [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], this.map.getZoom?.() ?? 0);
  }

  private waitsUntil: number | null = null;
  /** Something more urgent is on its way: only the frame on screen loads meanwhile, and the one the loop starts with once that's in. */
  setWaiting(on: boolean) {
    if (on === (this.waitsUntil != null)) return;
    this.waitsUntil = on ? Date.now() + WAITING_MS : null;
    this.buffer();
  }

  /** Reconcile the layer stack with `next` (ordered oldest → newest). */
  sync(next: readonly RadarFrame[]) {
    if (this.destroyed) return;
    const nextIds = new Set(next.map((f) => f.id));
    const changed = next.length !== this.frames.length || this.frames.some((f) => !nextIds.has(f.id));
    if (!next.length || (this.leaving && nextIds.has(this.leaving.id))) this.dropLeaving();
    for (const f of this.frames) {
      if (nextIds.has(f.id)) continue;
      if (f.id === this.visibleId && !f.sweep && next.length && this.crossfadeMs) this.leave(f.id);
      else this.removeFrame(f.id);
    }
    // Not every time: this runs with every step of the loop as well.
    if (changed) this.retryFailed();

    const sweeps = new Map<string, SweepImageData>();
    for (const f of next) if (f.sweep) sweeps.set(f.id, f.sweep);
    if (sweeps.size || this.sweeps) this.sweepLayer().setFrames(sweeps);

    // The same frame with another picture (future radar made anew for the view): it takes the place of the one there is, which stays until it's in.
    const pictures = new Map(this.frames.map((f) => [f.id, f.image?.url]));
    for (const { id, image } of next) {
      if (image && pictures.get(id) && pictures.get(id) !== image.url) (this.map.getSource(this.sourceOf(id)) as PictureSource | undefined)?.updateImage(image);
    }

    this.frames = [...next];
    if (this.visibleId && !nextIds.has(this.visibleId)) this.visibleId = null;
    for (const f of this.inOrder()) if (!f.sweep && !this.views.has(f.id) && !this.map.getSource(this.sourceOf(f.id))) this.addFrame(f);
    // Starts them too (buffer), once it's known which one is on screen.
    this.scheduleStatus();
  }

  /** Make frame `index` the only visible frame; a negative index hides them all. */
  show(index: number) {
    if (this.destroyed) return;
    if (index < 0) {
      this.sweeps?.show(null);
      this.dropLeaving();
      if (this.visibleId) this.setLayerOpacity(this.visibleId, 0);
      this.visibleId = null;
      return;
    }
    const frame = this.frames[index];
    if (!frame || frame.id === this.visibleId) return;
    const prev = this.visibleId;
    this.sweeps?.show(frame.sweep ? frame.id : null);
    if (!frame.sweep) this.allow(frame.id);
    this.fadeTiles(this.moving || !this.frameLoaded(frame) ? frame : undefined);
    if (this.moving && prev) this.holdLater(prev);
    this.setLayerOpacity(frame.id, this.opacity);
    // Under a frame whose pictures are still to come it would pass for that one.
    if (this.leaving && this.frameLoaded(frame)) this.setLayerOpacity(this.leaving.id, 0);
    else this.dropLeaving();
    if (prev) this.setLayerOpacity(prev, 0);
    this.visibleId = frame.id;
  }

  isReady(index: number): boolean {
    const f = this.frames[index];
    return !!f && this.frameLoaded(f);
  }

  setOpacity(opacity: number) {
    this.opacity = opacity;
    this.sweeps?.setOpacity(opacity);
    if (this.visibleId) this.setLayerOpacity(this.visibleId, opacity);
  }

  /** Cross-dissolve duration; the player shortens it at high speeds. */
  setCrossfade(ms: number) {
    if (ms === this.crossfadeMs) return;
    this.crossfadeMs = ms;
    for (const f of this.frames) {
      this.safePaint(this.layerOf(f.id), "raster-opacity-transition", { duration: ms, delay: 0 });
    }
  }

  /** After `grayRadar`. */
  paintGray() {
    for (const f of this.frames) this.safePaint(LAYER_PREFIX + f.id, "raster-saturation", saturation(this.map));
  }

  setCrisp(crisp: boolean) {
    if (crisp === this.crisp) return;
    this.crisp = crisp;
    for (const f of this.frames) this.safePaint(this.layerOf(f.id), "raster-resampling", crisp ? "nearest" : "linear");
  }

  /** Remove every radar layer/source and detach listeners. */
  destroy() {
    if (this.destroyed) return;
    drawnBy.get(this.map)?.delete(this);
    this.dropLeaving();
    for (const f of this.frames) this.removeFrame(f.id);
    if (this.sweeps && this.map.getLayer(this.sweeps.id)) this.map.removeLayer(this.sweeps.id);
    this.sweeps = null;
    this.frames = [];
    this.visibleId = null;
    this.map.off("sourcedata", this.onData);
    this.map.off("idle", this.onIdle);
    this.map.off("error", this.onError);
    this.map.off("movestart", this.onMoveStart);
    this.map.off("moveend", this.onMoveEnd);
    this.map.off("render", this.onRender);
    if (this.resumeTimer) clearTimeout(this.resumeTimer);
    if (this.slowTimer) clearTimeout(this.slowTimer);
    this.destroyed = true;
  }

  private addFrame(f: RadarFrame, turn = false) {
    const view = f.image || !turn ? null : this.views.get(f.id);
    if (!f.image && !view) {
      const picture = this.asView(f);
      if (picture) {
        // A picture is fetched as soon as it's on the map, seen or not: it goes there when it's this frame's turn (allow).
        this.views.set(f.id, picture);
        return;
      }
    }
    const image = f.image ?? view;
    if (!image) this.had.add(f.id);
    const sourceId = this.sourceOf(f.id);
    this.map.addSource(
      sourceId,
      image
        ? { type: "image", url: image.url, coordinates: image.coordinates }
        : {
            type: "raster",
            tiles: [f.tileUrl],
            tileSize: f.tileSize ?? 256,
            maxzoom: f.maxzoom,
            ...(f.minzoom != null && { minzoom: f.minzoom }),
            // No tile requests outside the source's coverage.
            ...(f.bounds && { bounds: f.bounds }),
            attribution: f.attribution ?? this.opts.attribution,
          },
    );
    if (f.fixedFrom != null && !image) keepTiles(this.map.getSource(sourceId), f.fixedFrom);
    const beforeId = this.opts.beforeId?.();
    this.map.addLayer(
      {
        id: this.layerOf(f.id),
        type: "raster",
        source: sourceId,
        // Until it's this frame's turn (buffer).
        layout: { visibility: "none" },
        paint: {
          "raster-opacity": 0,
          "raster-opacity-transition": { duration: this.crossfadeMs, delay: 0 },
          // Tiles must appear instantly when a frame becomes visible.
          "raster-fade-duration": 0,
          "raster-resampling": this.crisp ? "nearest" : "linear",
          ...(grayMaps.has(this.map) && { "raster-saturation": -1 }),
        },
      },
      beforeId && this.map.getLayer(beforeId) ? beforeId : undefined,
    );
  }

  /** The connection is back: what failed without one is asked for again now, not with the next scan. */
  retry() {
    if (this.destroyed || !this.failed.size) return;
    const shown = this.frames.findIndex((f) => f.id === this.visibleId);
    this.retryFailed();
    this.sync(this.frames);
    // A paused loop has no next step to bring back the one on screen.
    if (shown >= 0) this.show(shown);
  }

  /** Take out the frames with pictures that failed: they're added anew and wait their turn. The one on screen only if it's empty, or it would go away. */
  private retryFailed() {
    for (const id of [...this.failed]) {
      if (id === this.visibleId && !this.onlyFailed(id)) continue;
      this.removeFrame(id);
      if (id === this.visibleId) this.visibleId = null;
    }
  }

  /** The order frames load in: the one on screen, the observed scans newest first, then the forecast soonest first. */
  private inOrder(): RadarFrame[] {
    const observed = this.frames.filter((f) => !f.forecast).reverse();
    const all = [...observed, ...this.frames.filter((f) => f.forecast)];
    const shown = all.find((f) => f.id === this.visibleId);
    return shown ? [shown, ...all.filter((f) => f !== shown)] : all;
  }

  /** Let a frame load its tiles. */
  private allow(id: string) {
    if (this.buffering.has(id)) return;
    const f = this.views.has(id) && !this.map.getSource(VIEW_SOURCE + id) && this.frames.find((x) => x.id === id);
    if (f) this.addFrame(f, true);
    this.buffering.set(id, Date.now());
    this.undrawn.add(id);
    this.setVisible(id, true);
  }

  /** Stop a frame loading (and let its tiles go). */
  private hold(id: string) {
    if (this.buffering.delete(id)) this.setVisible(id, false);
  }

  /** The same for one that is just leaving the screen: not before the next one has faded in over it, or there'd be no radar for a moment. */
  private holdLater(id: string) {
    if (!this.crossfadeMs) return this.hold(id);
    setTimeout(() => {
      if (!this.destroyed && this.moving && id !== this.visibleId) this.hold(id);
    }, this.crossfadeMs);
  }

  /** While the map moves (`moving`) or its first tiles come, those of the frame on screen come in softly. The others load unseen, and the loop flips between whole frames. */
  private fadeTiles(frame: RadarFrame | undefined) {
    const id = frame && !frame.sweep && !frame.image && this.opts.tileFadeMs ? frame.id : null;
    if (id === this.fading) return;
    if (this.fading) this.safePaint(LAYER_PREFIX + this.fading, "raster-fade-duration", 0);
    if (id) this.safePaint(LAYER_PREFIX + id, "raster-fade-duration", this.opts.tileFadeMs);
    this.fading = id;
  }

  /** Start the next frames as the ones before them finish. */
  private buffer() {
    if (this.moving || this.destroyed) return;
    const now = Date.now();
    let busy = 0;
    const isIn = (id: string) => !this.undrawn.has(id) && this.sourceLoaded(id);
    for (const [id, since] of this.buffering) if (now - since < SLOW_FRAME_MS && !isIn(id)) busy++;
    const since = this.visibleId ? this.buffering.get(this.visibleId) : undefined;
    const shown = since !== undefined && isIn(this.visibleId!);
    const weak = !!this.opts.weak?.();
    const headStart = since === undefined || shown ? 0 : since + (weak ? WEAK_HEAD_START_MS : HEAD_START_MS) - now;
    const newest = this.newestOnly ? this.frames.findLast((f) => !f.forecast) : undefined;
    const wanted = (f: RadarFrame) => !this.newestOnly || !!f.image || f === newest || f.id === this.visibleId || f.id === this.going;
    const waiting = this.inOrder().filter((f) => !f.sweep && !this.buffering.has(f.id) && wanted(f));
    const asked = waiting.findIndex((f) => f.id === this.going);
    if (asked > 0) waiting.unshift(...waiting.splice(asked, 1));
    // Two frames make a loop: until they're in, the second one has the line to itself.
    const starting = this.frames.filter((f) => this.settled(f)).length < 2;
    let wait = headStart;
    // NOAA takes a while to draw the second one, and the line is free meanwhile.
    if (this.waitsUntil != null && !(shown && this.buffering.size === 1)) wait = Math.max(wait, this.waitsUntil - now);
    if (starting) for (const [id, began] of this.buffering) if (id !== this.visibleId && !isIn(id)) wait = Math.max(wait, began + ALONE_MS - now);
    const most = weak ? 1 : BUFFER_AT_ONCE;
    const next = wait > 0 ? [] : waiting.slice(0, Math.max(0, Math.min(starting ? 1 : most, most - busy)));
    for (const f of next) this.allow(f.id);
    if (this.slowTimer) clearTimeout(this.slowTimer);
    this.slowTimer = waiting.length > next.length ? setTimeout(() => this.buffer(), wait > 0 ? wait : starting ? ALONE_MS : SLOW_FRAME_MS) : null;
  }

  private sweepLayer(): SweepLayer {
    if (!this.sweeps) {
      this.sweeps = new SweepLayer(`radar-sweeps-${++sweepLayers}`);
      this.sweeps.setOpacity(this.opacity);
      const beforeId = this.opts.beforeId?.();
      this.map.addLayer(this.sweeps, beforeId && this.map.getLayer(beforeId) ? beforeId : undefined);
    }
    return this.sweeps;
  }

  /**
   * After the GPU drops everything (a driver reset, too many maps open),
   * MapLibre brings its own layers back but not a custom one: put a fresh one in.
   */
  private restoreSweeps() {
    if (!this.sweeps || this.map.getLayer(this.sweeps.id)) return;
    this.sweeps = null;
    const layer = this.sweepLayer();
    layer.setFrames(new Map(this.frames.flatMap((f) => (f.sweep ? [[f.id, f.sweep] as const] : []))));
    layer.show(this.frames.find((f) => f.id === this.visibleId)?.sweep ? this.visibleId : null);
  }

  /** Decoded frames are on the GPU as soon as they're in the loop (uploaded on the next draw). */
  private frameLoaded(f: RadarFrame) {
    // One that isn't loading yet has no tiles for this view (MapLibre calls a hidden layer's source loaded).
    return f.sweep ? true : this.buffering.has(f.id) && this.sourceLoaded(f.id) && (!f.image || this.reaches(f.image.coordinates)) && (!this.views.has(f.id) || this.reaches(this.views.get(f.id)!.coordinates));
  }

  /** The same, and the map has had the time to say otherwise. */
  private settled(f: RadarFrame) {
    return !this.undrawn.has(f.id) && this.frameLoaded(f);
  }

  /** Whether a picture reaches all sides of the map. */
  private reaches(corners: PictureCorners): boolean {
    const b = this.map.getBounds?.();
    return !b || pictureCovers(corners, [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
  }

  /** What the map shows now; and whether that's all within what it showed when it last stood still, just as close. */
  private look(): boolean {
    const b = this.map.getBounds?.();
    if (!b) return false;
    const was = this.stood;
    const box: [number, number, number, number] = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    this.stood = { box, zoom: this.map.getZoom?.() ?? 0 };
    return !!was && was.zoom === this.stood.zoom && box[0] >= was.box[0] && box[1] >= was.box[1] && box[2] <= was.box[2] && box[3] <= was.box[3];
  }

  private leave(id: string) {
    this.dropLeaving();
    this.forget(id);
    const timer = setTimeout(() => {
      try {
        this.dropLeaving();
      } catch {
        /* the map itself has gone */
      }
    }, this.crossfadeMs);
    this.leaving = { id, timer };
  }

  private dropLeaving() {
    if (!this.leaving) return;
    clearTimeout(this.leaving.timer);
    const { id } = this.leaving;
    this.leaving = null;
    this.removeFrame(id);
  }

  private forget(id: string) {
    this.buffering.delete(id);
    this.pictured.delete(id);
    this.failed.delete(id);
    if (this.fading === id) this.fading = null;
  }

  private removeFrame(id: string) {
    this.forget(id);
    this.views.delete(id);
    this.under.delete(id);
    for (const [layerId, sourceId] of [[LAYER_PREFIX + id, SOURCE_PREFIX + id], [VIEW_LAYER + id, VIEW_SOURCE + id]] as const) {
      if (this.map.getLayer(layerId)) this.map.removeLayer(layerId);
      if (this.map.getSource(sourceId)) this.map.removeSource(sourceId);
    }
  }

  private setLayerOpacity(id: string, value: number) {
    this.safePaint(this.layerOf(id), "raster-opacity", value);
    if (this.under.has(id)) this.safePaint(VIEW_LAYER + id, "raster-opacity", value);
  }

  private safePaint(layerId: string, prop: string, value: unknown) {
    if (this.map.getLayer(layerId)) this.map.setPaintProperty(layerId, prop, value);
  }

  private sourceLoaded(id: string) {
    const sourceId = this.sourceOf(id);
    if (!this.map.getSource(sourceId)) return false;
    try {
      return this.map.isSourceLoaded(sourceId);
    } catch {
      return false;
    }
  }

  private setVisible(id: string, visible: boolean) {
    const layerId = this.layerOf(id);
    if (this.map.getLayer(layerId)) this.map.setLayoutProperty?.(layerId, "visibility", visible ? "visible" : "none");
  }

  private readonly onMoveStart = (e?: unknown) => {
    // A hand. Where the app itself or a button moves the map, the scans get a new picture each (onMoveEnd).
    if ((e as { originalEvent?: unknown } | undefined)?.originalEvent) this.setWhole();
    if (this.resumeTimer) {
      clearTimeout(this.resumeTimer);
      this.resumeTimer = null;
    }
    if (this.moving || this.destroyed) return;
    this.moving = true;
    this.atOnce = true;
    queueMicrotask(() => {
      const goesOn = this.atOnce && this.moving && !this.destroyed;
      this.atOnce = false;
      if (!goesOn) return;
      this.loadShownOnly();
      // Not with the next frame drawn: the loop's clock may tick before that, onto one that has just been let go.
      this.report();
    });
  };

  /** Let go of every frame but the one on screen, which loads anew where the map goes. */
  private loadShownOnly() {
    const shown = this.frames.find((f) => f.id === this.visibleId);
    if (shown && this.buffering.has(shown.id)) this.buffering.set(shown.id, Date.now());
    // Beside a picture of the future, the scan that takes over from it.
    const next = shown?.image ? this.frames.findLast((f) => !f.forecast && !f.sweep) : undefined;
    for (const f of this.frames) if (f !== shown && f !== next) this.hold(f.id);
    if (next) this.allow(next.id);
    this.fadeTiles(shown);
  }

  private readonly onMoveEnd = () => {
    if (this.destroyed) return;
    if (this.resumeTimer) clearTimeout(this.resumeTimer);
    const less = this.look();
    for (const f of this.frames) {
      const view = this.views.get(f.id);
      if (!view || this.reaches(view.coordinates)) continue;
      this.removeFrame(f.id);
      this.addFrame(f);
      if (f.id === this.visibleId) {
        this.setLayerOpacity(f.id, this.opacity);
        this.allow(f.id);
      }
    }
    if (this.atOnce) {
      // Several in a row follow a gesture on another map (Pro's linked panels): wait for its end.
      const alone = Date.now() - this.jumpedAt > JUMP_ROW_MS;
      this.jumpedAt = Date.now();
      if (!less) this.loadShownOnly();
      if (alone || less) {
        this.moving = false;
        this.scheduleStatus();
        return;
      }
    }
    this.resumeTimer = setTimeout(() => {
      this.resumeTimer = null;
      if (this.destroyed) return;
      this.moving = false;
      this.buffer();
      this.scheduleStatus();
    }, RESUME_MS);
  };

  private readonly onRender = () => this.undrawn.clear();

  private readonly onData = (e: unknown) => {
    const { sourceId, tile } = (e ?? {}) as { sourceId?: string; tile?: unknown };
    if ((tile || sourceId?.startsWith(VIEW_SOURCE)) && sourceId?.startsWith(SOURCE_PREFIX)) this.pictured.add(idOf(sourceId));
    this.scheduleStatus();
  };

  private readonly onIdle = () => {
    if (this.destroyed) return;
    this.restoreSweeps();
    this.scheduleStatus();
  };

  /** Tiles that can't be fetched are expected (offline, a busy server); don't spam the console. (404s, outside coverage, don't come here.) */
  private readonly onError = (e: unknown) => {
    const sourceId = (e as { sourceId?: string } | undefined)?.sourceId;
    if (sourceId?.startsWith(SOURCE_PREFIX)) {
      this.failed.add(idOf(sourceId));
      this.scheduleStatus();
    } else console.error((e as { error?: unknown })?.error ?? e);
  };

  /** Whether nothing but errors came back for a frame. */
  private onlyFailed(id: string) {
    return this.failed.has(id) && !this.pictured.has(id);
  }

  private hasPictures(loaded: readonly boolean[]): boolean | null {
    const scans = this.frames.filter((f) => !f.forecast);
    if (scans.some((f) => f.sweep || this.pictured.has(f.id))) return true;
    const done = scans.filter((f) => loaded[this.frames.indexOf(f)]);
    return done.length > 0 && done.every((f) => this.failed.has(f.id)) ? false : null;
  }

  private scheduleStatus() {
    if (this.scheduled || this.destroyed) return;
    this.scheduled = true;
    (this.opts.schedule ?? ((fn) => requestAnimationFrame(fn)))(() => {
      this.scheduled = false;
      this.report();
    });
  }

  private report() {
    if (this.destroyed) return;
    const loaded = this.frames.map((f) => this.settled(f));
    const failed = this.frames.map((f, i) => loaded[i]! && this.onlyFailed(f.id));
    const ready = loaded.map((l, i) => l && !failed[i]);
    for (const id of this.under) {
      if (!loaded[this.frames.findIndex((f) => f.id === id)]) continue;
      this.under.delete(id);
      if (this.map.getLayer(VIEW_LAYER + id)) this.map.removeLayer(VIEW_LAYER + id);
      if (this.map.getSource(VIEW_SOURCE + id)) this.map.removeSource(VIEW_SOURCE + id);
    }
    this.buffer();
    const pictures = this.hasPictures(loaded);
    const key = `${pictures}${ready.map((r, i) => (r ? 1 : failed[i] ? "x" : 0)).join("")}${this.frames.map((f) => f.id).join("|")}`;
    if (key === this.lastStatusKey) return;
    this.lastStatusKey = key;
    this.opts.onStatus?.({ ready, failed, loaded: ready.filter(Boolean).length, total: ready.length, pictures });
  }
}
