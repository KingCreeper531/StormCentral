import { VectorTile, type VectorTileFeature } from "@mapbox/vector-tile";
import type { FeatureCollection, Position } from "geojson";
import type { Map as MlMap } from "maplibre-gl";
import { PbfReader } from "pbf";
import { measure } from "@/lib/geo-box";
import { withBasemapKey } from "@/lib/map/basemap-key";
import type { RadarFrame } from "@/lib/radar/frames";
import { scaleOf } from "@/lib/radar/picture-colors";
import type { DressedStyle } from "@/lib/map/dress";
import { FlatCamera } from "@/lib/map/flat-camera";
import { isNextScan, landZoom, partGoes, pictureLayers, scanTiles, shift, tilesOn, TILE_FADE_MS as FADE_MS, SETTLE_MS, type FlatView, type Tile } from "@/lib/map/opening-picture";
import { paintLayer, type Shape } from "@/lib/map/paint2d";
import type { BaseLayer } from "@/lib/map/style";
import type { MarkColors } from "@/lib/map-mark-colors";
import { paintTvsMark } from "./layers/mark-images";
import { tvsLook, tvsOnMap } from "./layers/tvs-on-map";
import { TVS_LAYER } from "./layers/tvs-style";
import { WARNINGS_SRC, warningLayers } from "./layers/warnings-style";
import { loadOwnMap } from "./own-map-code";

/** The land's and the scan's tiles show once they're all in, or after this long those that are there. */
const TOGETHER_MS = 900;
/** Before there's a map nobody else asks for what couldn't be had: this long after, then half as often each time, up to the second. */
const AGAIN_MS = [4_000, 30_000] as const;
/** Rain without its warnings would say there are none: the scan waits this long for them. */
const WARNINGS_FIRST_MS = 1_200;

/** The land leaves the line to the list of storms for this long at most. */
const STORMS_FIRST_MS = 1_500;

declare global {
  interface Window {
    /** The newest scan's first tiles, by their addresses. */
    __scan?: Record<string, HTMLImageElement>;
    /** The land's, by their paths (own-map-protocol). */
    __land?: Record<string, Promise<ArrayBuffer | null>>;
  }
}

type LayerOf = "land" | "scan" | "warnings";
interface Loaded<T> {
  asked: number;
  data: Map<string, T | null>;
  /** The ones that couldn't be had. */
  failed: Set<string>;
  /** The ones on their way. */
  coming: Map<string, AbortController>;
}
const nothing = <T>(): Loaded<T> => ({ asked: 0, data: new Map(), failed: new Set(), coming: new Map() });
/** The storms with rotation, as the map's own layer draws them (layers/tvs-control). */
type Rotations = Parameters<typeof tvsOnMap>[1] & { colors: MarkColors };
/** A shape of the warnings, with the box it lies in (in parts of the world, as its points). */
interface Area extends Omit<Shape, "trace"> {
  /** Its points, worked out when it's first in view: for the whole country they take a phone a third of a second. */
  lines: () => { points: Float64Array; ring: boolean }[];
  box: [number, number, number, number];
}

const mercator = ([lon, lat]: Position): [number, number] => [(lon! + 180) / 360, (1 - Math.asinh(Math.tan((Math.max(-85.0511, Math.min(85.0511, lat!)) * Math.PI) / 180)) / Math.PI) / 2];

function areasOf(data: FeatureCollection): Area[] {
  return data.features.flatMap((f) => {
    const g = f.geometry;
    const lines = g?.type === "Polygon" ? g.coordinates : g?.type === "MultiPolygon" ? g.coordinates.flat() : g?.type === "MultiLineString" ? g.coordinates : g?.type === "LineString" ? [g.coordinates] : [];
    if (!lines.length) return [];
    const ring = g!.type.endsWith("Polygon");
    const [w, s, e, n] = measure(g!).box;
    const [x0, y0] = mercator([w, n]);
    const [x1, y1] = mercator([e, s]);
    let done: ReturnType<Area["lines"]> | null = null;
    return [
      {
        type: ring ? "Polygon" : "LineString",
        props: f.properties ?? {},
        lines: () =>
          (done ??= lines.map((l) => {
            const points = new Float64Array(l.length * 2);
            l.forEach((p, i) => points.set(mercator(p), i * 2));
            return { points, ring };
          })),
        box: [x0, y0, x1, y1],
      } satisfies Area,
    ];
  });
}

/**
 * Stands in for a radar map that's still being set up (lib/map/opening-picture): land on a canvas under the map's own,
 * which is clear until it has land itself (lib/map/dress: `clear`), the scan and the warnings on two over it, under its
 * markers. They follow the camera, take no touches, and each goes when the map has drawn the same.
 *
 * On the page's first map it's there before the map: it hangs on a camera of its own (lib/map/flat-camera) in an
 * element of the page, and the map takes it over as it is (`takeOver`), at the same place to the pixel.
 */
export class OpeningPicture {
  private readonly canvas = {} as Record<LayerOf, HTMLCanvasElement>;
  private readonly started = performance.now();
  private readonly stop = new AbortController();
  private tiles: { land: Loaded<() => Map<string, Shape[]>>; scan: Loaded<HTMLImageElement | HTMLCanvasElement> } = { land: nothing(), scan: nothing() };
  private readonly gone = new Set<LayerOf>();
  /** The view each part was last drawn for. */
  private readonly at: Partial<Record<LayerOf, FlatView>> = {};
  private background: DressedStyle["background"] = null;
  private dark = false;
  private style: { layers: BaseLayer[]; source: string; url: string; maxzoom: number; ground: string } | null = null;
  private frame: RadarFrame | null = null;
  private crisp = false;
  /** Null: not known yet. */
  private areas: Area[] | null = null;
  /** The map draws warnings. */
  private outlined = true;
  private rotations: Rotations | null = null;
  private readonly so: Record<"styled" | LayerOf, number | null> = { styled: null, land: null, scan: null, warnings: null };

  /**
   * `onScan` once the scan is on screen here, or won't be: until then the map keeps its own back, or its tiles would come
   * one by one all the same. `onWait` when some of it is missing on the map, and when it no longer is. `onGone` once the scan is the map's: the loop may run. `onEnd` once everything is.
   */
  constructor(
    on: MlMap | FlatCamera,
    private readonly o: { reduced: boolean; /** The land is seen, and the warnings with it. */ onLand?: () => void; onScan: () => void; onWait: (missing: boolean) => void; onGone: () => void; onEnd: () => void },
  ) {
    for (const part of ["land", "scan", "warnings"] as const) {
      const c = (this.canvas[part] = document.createElement("canvas"));
      c.dataset.openingPicture = part;
      c.style.cssText = `position:absolute;left:0;top:0;width:100%;height:100%;transform-origin:0 0;pointer-events:none;opacity:0;${o.reduced ? "" : `transition:opacity ${FADE_MS}ms ease-out`}`;
    }
    // As long as there's no map, only what a flat camera has too is asked of it (`look` waits for its style).
    this.camera = on instanceof FlatCamera ? on : null;
    this.map = on as MlMap;
    this.hang();
    const id = setInterval(() => this.look(false), 250);
    this.stop.signal.addEventListener("abort", () => clearInterval(id));
    this.turned();
    this.wait();
  }

  private map: MlMap;
  /** As long as there's no map: `map` is this then. */
  private camera: FlatCamera | null;
  private box = (): HTMLElement => this.camera?.getContainer() ?? this.map.getCanvas();

  /** On the map, or what stands in for it: in its element, and along with its camera. */
  private hang() {
    const { map } = this;
    const { land, scan, warnings } = this.canvas;
    if (this.camera) this.box().append(land, scan, warnings);
    else {
      map.getCanvas().before(land);
      map.getCanvas().after(scan, warnings);
    }
    map.on("move", this.follow);
    map.on("moveend", this.load);
    map.on("resize", this.resized);
    map.on("render", this.painted);
  }
  private letGo() {
    this.map.off("move", this.follow);
    this.map.off("moveend", this.load);
    this.map.off("resize", this.resized);
    this.map.off("render", this.painted);
  }

  /** The map is made, where the camera stood: from here on the picture is on it, with everything it has. */
  takeOver(map: MlMap) {
    if (this.stop.signal.aborted || map === this.map) return;
    this.letGo();
    this.camera = null;
    this.gaps = false;
    this.map = map;
    this.hang();
    this.follow();
    this.load();
  }

  private landFrom = 0;
  /** Their list is still on its way (`coming`): it's small, and a rotation on the map matters more than the land under it. (Not when the head's script has got the land already.) */
  setStorms(coming: boolean) {
    this.landFrom = coming ? performance.now() + STORMS_FIRST_MS : 0;
    if (coming) this.later(STORMS_FIRST_MS, this.load);
    else this.load();
  }

  /** The land's look. The map's own, once that is here: only then is there anything to hand over to. */
  setStyle({ style, baseLayers, background, dark }: DressedStyle) {
    const early = !!this.camera;
    if (!early) this.background = background;
    this.dark = dark;
    const all = style.layers as unknown as BaseLayer[];
    const layers = pictureLayers(all).filter((l) => l.source);
    const source = layers[0]?.source;
    const from = source ? (style.sources[source] as { tiles?: string[]; maxzoom?: number }) : undefined;
    const ground = all.find((l) => l.type === "background" && baseLayers.some((b) => b.id === l.id))?.paint?.["background-color"];
    const next = source && from?.tiles?.[0] ? { layers, source, url: from.tiles[0], maxzoom: from.maxzoom ?? 15, ground: typeof ground === "string" ? ground : "transparent" } : null;
    // The same as before the map: what's drawn stays as it is.
    if (next && JSON.stringify(next) !== JSON.stringify(this.style)) this.style = next;
    // None of our land is on this map, so nothing waits for it: until it had, the map would stay without a ground.
    else if (!next && !early && this.style) {
      this.dropOthers(this.tiles.land, new Set());
      this.style = null;
      this.begin("land", this.view());
    }
    // Only its address, or no land at all (the plain map): the map draws that by itself in no time.
    if (!early) this.so.styled = performance.now();
    this.load();
  }

  /**
   * The scan the time bar names. When somebody moves on to another one, the last goes at once. When a new one came out, the
   * last stays until that is in (`onWait` says so): a warning over a map without rain would read as dry weather.
   */
  setScan(frame: RadarFrame | null, look: { opacity: number; crisp: boolean; /** Too old for the colors of now (radar-layer). */ gray?: boolean; /** The map's own name for it, and whether that is in the colour-blind safe colours (hooks/use-safe-loop). */ on: { id: string; safe: boolean } | null }) {
    if (this.gone.has("scan")) return;
    if (this.frame && (frame?.id !== this.frame.id || look.on?.id !== this.asMap?.id)) {
      this.dropOthers(this.tiles.scan, new Set());
      this.tiles.scan = nothing();
      this.since.clear();
      this.on.clear();
      this.changed = null;
      if (!frame || !isNextScan(this.frame, frame)) {
        this.shown.delete("scan");
        this.canvas.scan.style.opacity = "0";
        this.begin("scan", this.view());
      }
      this.so.scan = null;
    }
    this.frame = frame;
    this.asMap = look.on;
    this.crisp = look.crisp;
    this.opacity = look.opacity;
    this.canvas.scan.style.filter = look.gray ? "grayscale(1)" : "";
    this.load();
    this.wait();
  }
  private opacity = 1;
  private asMap: { id: string; safe: boolean } | null = null;

  /** Null: they aren't known yet. "none": the map draws no warnings. */
  setWarnings(data: FeatureCollection | "none" | null) {
    if (this.gone.has("warnings")) return;
    this.outlined = data !== "none";
    this.areas = data === "none" ? [] : data && areasOf(data);
    this.so.warnings = null;
    if (this.areas) this.show("warnings");
    this.drawWarnings();
    // They may have waited for them.
    if (this.areas) this.drawLand();
    this.drawScan();
  }

  /** The triangles of rotating storms. The map has them under this scan: without them here they'd be gone while it stands. Null: the map shows none. */
  setRotations(r: Rotations | null) {
    if (this.gone.has("warnings")) return;
    this.rotations = r?.detections.length ? r : null;
    if (this.rotations) this.so.warnings = null;
    this.drawWarnings();
  }

  remove() {
    if (this.stop.signal.aborted) return;
    this.stop.abort();
    for (const tiles of Object.values(this.tiles)) this.dropOthers(tiles, new Set());
    for (const t of this.timers.values()) clearTimeout(t);
    clearTimeout(this.retry);
    this.letGo();
    for (const c of Object.values(this.canvas)) c.remove();
    this.wait();
    this.fill();
    // Taken away before the map had its style: it gets its ground with it.
    if (this.background) this.map.once("style.load", () => this.fill());
  }

  // ── What's in it ──────────────────────────────────────────────────────────

  private view(): FlatView {
    const m = this.map;
    const scale = 512 * 2 ** m.getZoom();
    const c = m.getCenter();
    const p = m.project(c);
    const [x, y] = mercator([c.lng, c.lat]);
    const el = this.box();
    return { zoom: m.getZoom(), scale, x: p.x - x * scale, y: p.y - y * scale, width: el.clientWidth, height: el.clientHeight };
  }

  /** Asks for the tiles of the view that aren't here yet. */
  private readonly load = () => {
    if (this.turned() || this.map.isMoving()) return;
    const v = this.view();
    // The map opens wide and goes to the warning a moment later: what was asked for the view it has left would only keep a slow line busy.
    if (this.frame) this.dropOthers(this.tiles.scan, new Set((scanTiles(this.frame, v) ?? []).map((t) => t.url)));
    if (this.style) this.dropOthers(this.tiles.land, new Set(tilesOn(v, landZoom(v.zoom, this.style.maxzoom)).map((t) => `${t.z}/${t.x}/${t.y}`)));
    if (this.style && !this.gone.has("land") && (performance.now() >= this.landFrom || window.__land)) for (const t of tilesOn(v, landZoom(v.zoom, this.style.maxzoom))) void this.get(this.tiles.land, `${t.z}/${t.x}/${t.y}`, (stop) => this.fetch(stop, withBasemapKey(fill(this.style!.url, t), process.env.NEXT_PUBLIC_CARTO_KEY)).then((r) => r && this.land(r)), this.drawLand);
    // Those the scan can't show without first (`needed`): a slow line brings one after the other.
    if (this.frame && !this.gone.has("scan")) for (const t of (scanTiles(this.frame, v) ?? []).sort((a, b) => Number(this.needed(b, v)) - Number(this.needed(a, v)))) void this.get(this.tiles.scan, t.url, (stop) => this.scanTile(t.url, stop, this.asMap?.safe), this.drawScan);
    this.drawLand();
    this.drawScan();
    this.drawWarnings();
  };

  /** Those still on their way that this view has no use for. */
  private dropOthers(from: Loaded<unknown>, wanted: ReadonlySet<string>) {
    for (const [key, stop] of from.coming)
      if (!wanted.has(key)) {
        stop.abort();
        from.coming.delete(key);
        from.data.delete(key);
      }
  }

  /** Our own map's tiles have an address only the map knows how to read. */
  private readonly fetch = async (stop: AbortSignal, url: string) => {
    if (url.startsWith("own-map:")) return (await loadOwnMap()).ownTile(url, stop);
    const r = await fetch(url, { signal: stop });
    return r.ok ? r.arrayBuffer() : null;
  };

  private async get<T>(into: Loaded<T>, key: string, ask: (stop: AbortSignal) => Promise<T | null>, draw: () => void) {
    if (into.data.has(key)) return;
    into.asked ||= performance.now();
    into.data.set(key, null);
    into.failed.delete(key);
    const stop = new AbortController();
    into.coming.set(key, stop);
    const got = await ask(stop.signal).catch(() => null);
    if (stop.signal.aborted) return;
    into.coming.delete(key);
    if (got) into.data.set(key, got);
    else {
      into.data.delete(key); // The map asks for it too, and has its own ways when it fails. Before there's one:
      into.failed.add(key);
      this.askAgain();
    }
    draw();
  }

  private retry: ReturnType<typeof setTimeout> | undefined;
  private pause: number = AGAIN_MS[0];
  private askAgain() {
    if (!this.camera) return;
    this.retry ??= setTimeout(() => {
      this.retry = undefined;
      this.pause = Math.min(AGAIN_MS[1], this.pause * 2);
      if (this.camera) this.load();
    }, this.pause);
  }

  private async scanTile(url: string, stop: AbortSignal, safe?: boolean) {
    const tile = await picture(url, stop);
    return safe ? repaint(tile, url) : tile;
  }

  /** Taken apart when it's drawn, which can be a while after it came. */
  private land(data: ArrayBuffer): () => Map<string, Shape[]> {
    let out: Map<string, Shape[]> | null = null;
    return () => {
      if (out) return out;
      const tile = new VectorTile(new PbfReader(data));
      out = new Map<string, Shape[]>();
      for (const name of new Set(this.style!.layers.map((l) => l["source-layer"]!))) {
        const from = tile.layers[name];
        if (from) out.set(name, Array.from({ length: from.length }, (_, i) => shapeOf(from.feature(i))));
      }
      return out;
    };
  }

  /** How long the rest still waits for the warnings, ms. */
  private firstWarnings = () => (this.areas ? 0 : this.started + WARNINGS_FIRST_MS - performance.now());

  // ── Drawing ───────────────────────────────────────────────────────────────

  // Each part by itself, and at once: the page is busy with the map, and the next frame may be a while off.

  /** Along with the map, in the very frame it moves in: stretched as it is, and drawn anew when that comes to rest (`load`). */
  private readonly follow = () => {
    const v = this.view();
    for (const part of ["land", "scan", "warnings"] as const) {
      const from = this.at[part];
      if (!from) continue;
      const { x, y, scale } = shift(from, v);
      this.canvas[part].style.transform = `translate(${x}px,${y}px) scale(${scale})`;
    }
  };

  /** The map has another size, mostly while it's on its way somewhere: the picture goes along with it at once, as with any move. */
  private readonly resized = () => {
    this.follow();
    this.load();
  };

  /** The land's tiles that are in the picture, and for which view. */
  private laid: { view: FlatView; style: object; dpr: number; tiles: Set<string> } | null = null;
  private readonly drawLand = () => {
    // Drawing it takes a slow phone a quarter of a second, and nothing keeps the warnings waiting.
    const wait = this.firstWarnings();
    if (wait > 0) return this.later(wait, this.drawLand);
    const v = this.view();
    // The map has its own by now.
    if (!this.gone.has("land") && this.style && (this.shown.has("land") || this.so.land == null)) {
      const tiles = tilesOn(v, landZoom(v.zoom, this.style.maxzoom)).map((t) => ({ t, got: this.tiles.land.data.get(`${t.z}/${t.x}/${t.y}`) }));
      if (this.ready(tiles, this.tiles.land.asked, this.drawLand)) {
        // On a large window with a slow processor all of it takes half a second: with each tile that comes, only that one is added.
        let ctx = this.canvas.land.getContext("2d")!;
        if (!this.laid || this.laid.style !== this.style || this.laid.dpr !== window.devicePixelRatio || !sameView(this.laid.view, v)) {
          ctx = this.begin("land", v);
          ctx.fillStyle = this.style.ground;
          ctx.fillRect(0, 0, v.width, v.height);
          this.laid = { view: v, style: this.style, dpr: window.devicePixelRatio, tiles: new Set() };
        }
        for (const { t, got } of tiles) {
          // Zoomed far out on a large window the same tile stands in several places.
          const key = `${t.z}/${t.x}/${t.y}/${Math.round(t.left)}`;
          if (!got || this.laid.tiles.has(key)) continue;
          this.laid.tiles.add(key);
          // Nothing of a tile reaches past its square: the others stay as they are.
          ctx.save();
          clip(ctx, t);
          for (const layer of this.style.layers) {
            const shapes = got().get(layer["source-layer"]!);
            if (!shapes) continue;
            ctx.save();
            // A tile's shapes are in its own units: their points are laid out here, widths stay in px.
            paintLayer(ctx, layer, shapes.map((s) => ({ ...s, trace: (c) => s.trace(moved(c, t)) })), v.zoom);
            ctx.restore();
          }
          ctx.restore();
        }
        this.show("land");
        this.drawScan();
      }
    }
  };

  private readonly drawScan = () => {
    const v = this.view();
    if (this.gone.has("scan") || !this.frame) return;
    const { data, failed } = this.tiles.scan;
    const made = scanTiles(this.frame, v);
    const tiles = (made ?? []).map((t) => ({ t, got: data.get(t.url), over: failed.has(t.url) }));
    this.gaps = !!this.camera && tiles.some((x) => x.over);
    if (!this.shown.has("scan")) {
      // Not made of tiles, none here, or none to be had: that's between the map and its server. Without a map it's missing
      // (`onWait`), and asked for again: land and a warning with no rain would read as dry weather.
      if (tiles.every((x) => x.over)) {
        if (this.camera) {
          this.none = !!made && !made.length;
          return this.wait();
        }
        this.none = true;
        this.wait();
        return this.leave("scan");
      }
      const wait = this.firstWarnings();
      if (wait > 0) return this.later(wait, this.drawScan);
      // In one piece, and over land. On a slow line that takes many seconds: then what's there shows as it comes, and
      // the map says that some is missing (`onWait`), or a gap under a warning would read as dry weather.
      const some = tiles.some((x) => x.got);
      const late = some && performance.now() - this.tiles.scan.asked >= TOGETHER_MS;
      if (!late && ((!this.shown.has("land") && this.so.land == null) || !tiles.every((x) => x.got || x.over))) {
        if (some) this.later(this.tiles.scan.asked + TOGETHER_MS - performance.now(), this.drawScan);
        return;
      }
    }
    // The view has come to rest somewhere else, at another zoom mostly: the rain stays, stretched, until its new tiles are in. It mustn't go out in between.
    const other = !tiles.some((x) => this.on.has(x.t.url));
    if (this.shown.has("scan") && other) {
      const out = tiles.filter((x) => !x.got && !x.over);
      this.changed ??= performance.now();
      const left = this.changed + TOGETHER_MS - performance.now();
      if (out.length && left > 0) return this.later(left, this.drawScan);
      if (!tiles.some((x) => x.got) || out.some((x) => this.needed(x.t, v))) return this.wait();
    }
    this.changed = null;
    this.none = false;
    this.on = new Set(tiles.filter((x) => x.got).map((x) => x.t.url));
    const ctx = this.begin("scan", v);
    ctx.imageSmoothingEnabled = !this.crisp;
    const now = performance.now();
    let coming = false;
    for (const { t, got } of tiles) {
      if (!got) continue;
      // The first ones come in with the whole picture, those after them softly by themselves.
      if (!this.since.has(t.url)) this.since.set(t.url, this.shown.has("scan") && !other && !this.o.reduced ? now : -Infinity);
      ctx.globalAlpha = Math.min(1, (now - this.since.get(t.url)!) / FADE_MS);
      coming ||= ctx.globalAlpha < 1;
      ctx.drawImage(got, ...rect(t));
    }
    ctx.globalAlpha = 1;
    if (coming) this.later(16, this.drawScan);
    this.show("scan", this.opacity);
    this.wait();
  };
  /** Tells whether some of the scan is missing on the map (`onWait`). */
  private wait() {
    const has = this.stop.signal.aborted || this.so.scan != null || (this.shown.has("scan") && !this.gone.has("scan") && !this.tiles.scan.coming.size && !this.gaps) || this.none;
    if (has !== this.waiting) return;
    this.waiting = !has;
    this.o.onWait(this.waiting);
  }
  private waiting = false;
  /** Some of it couldn't be had, and there's no map yet to do better. */
  private gaps = false;
  /** There's no scan to be had here. */
  private none = false;
  /** The tiles that are drawn, and since when others are waited for. */
  private on = new Set<string>();
  private changed: number | null = null;
  /** Since when each of the scan's tiles is in the picture. */
  private readonly since = new Map<string, number>();

  /** The scan mustn't show without this tile: the map's middle lies on it, or a warning that's in view. */
  private needed(t: Tile, v: FlatView): boolean {
    const { x, y } = this.map.project(this.map.getCenter());
    const seen = [Math.max(0, t.left), Math.max(0, t.top), Math.min(v.width, t.left + t.size), Math.min(v.height, t.top + t.size)] as const;
    const on = ([x0, y0, x1, y1]: readonly number[]) => x0! <= seen[2] && x1! >= seen[0] && y0! <= seen[3] && y1! >= seen[1];
    return on([x, y, x, y]) || !!this.areas?.some(({ box: b }) => on([v.x + b[0] * v.scale, v.y + b[1] * v.scale, v.x + b[2] * v.scale, v.y + b[3] * v.scale]));
  }

  private readonly drawWarnings = () => {
    const v = this.view();
    if (!this.gone.has("warnings") && this.areas) {
      const ctx = this.begin("warnings", v);
      const [x0, y0, x1, y1] = [-v.x / v.scale, -v.y / v.scale, (v.width - v.x) / v.scale, (v.height - v.y) / v.scale];
      const near = this.areas.filter(({ box: b }) => b[0] < x1 && b[2] > x0 && b[1] < y1 && b[3] > y0).map((a): Shape => ({ ...a, trace: (c) => traceArea(c, a, v) }));
      for (const layer of warningLayers([], this.dark) as unknown as BaseLayer[]) paintLayer(ctx, layer, near, v.zoom);
      // The first ones on top.
      for (const s of this.triangles().reverse()) {
        ctx.save();
        ctx.translate(s.at.x + s.off.x, s.at.y + s.off.y);
        paintTvsMark(ctx, tvsLook(s), this.rotations!.colors);
        ctx.restore();
      }
    }
  };
  /** The rotations' triangles on the view. */
  private triangles() {
    const el = this.box();
    return this.rotations ? tvsOnMap(this.map, this.rotations).filter(({ at }) => at.x > 0 && at.y > 0 && at.x < el.clientWidth && at.y < el.clientHeight) : [];
  }

  /** All tiles are in, or enough time has passed with some of them (`draw` has another look then). */
  private ready(tiles: { got: unknown }[], asked: number, draw: () => void): boolean {
    if (tiles.every((t) => t.got)) return true;
    const left = asked + TOGETHER_MS - performance.now();
    if (left > 0) this.later(left, draw);
    return left <= 0 && tiles.some((t) => t.got);
  }

  private readonly timers = new Map<() => void, ReturnType<typeof setTimeout>>();
  private later(ms: number, what: () => void) {
    if (this.stop.signal.aborted) return;
    clearTimeout(this.timers.get(what));
    this.timers.set(what, setTimeout(what, ms + 5));
  }

  private begin(part: LayerOf, v: FlatView): CanvasRenderingContext2D {
    const c = this.canvas[part];
    this.at[part] = v;
    c.style.transform = "";
    // In px: as wide and high as the map it would be squeezed when that gets another size.
    Object.assign(c.style, { width: `${v.width}px`, height: `${v.height}px` });
    const dpr = window.devicePixelRatio || 1;
    const [w, h] = [Math.round(v.width * dpr), Math.round(v.height * dpr)];
    if (c.width !== w || c.height !== h) Object.assign(c, { width: w, height: h });
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, v.width, v.height);
    return ctx;
  }

  private readonly shown = new Set<LayerOf>();
  private show(part: LayerOf, opacity = 1) {
    if (this.shown.has(part) || this.gone.has(part)) return;
    this.shown.add(part);
    const c = this.canvas[part];
    // Warnings are there at once.
    if (part === "warnings") c.style.transition = "none";
    c.style.opacity = String(opacity);
    if (part === "scan") this.o.onScan();
    if (part === "land") this.o.onLand?.();
  }

  // ── Handing over ──────────────────────────────────────────────────────────

  private readonly painted = () => this.look(true);

  /** Tilted or turned: not a view this can draw, and nothing of it may show. */
  private turned(): boolean {
    const is = this.map.getPitch() !== 0 || this.map.getBearing() !== 0;
    if (is) this.leave("land", "scan", "warnings");
    return is;
  }

  /** What the map has drawn by now. `painted`: it has just drawn, so what it has loaded is on it. */
  private look(painted: boolean) {
    const m = this.map;
    const { so } = this;
    this.turned();
    if (!m.style) return;
    const now = performance.now();
    const drawn = (id: string) => !!m.getSource(id) && m.isSourceLoaded(id);
    const f = this.frame;
    if (painted && so.styled != null) {
      so.land = !this.style || drawn(this.style.source) ? (so.land ?? now) : null;
      // Decoded radar and pictures of the future are no tiles: the map has them at once.
      const id = this.asMap?.id ?? f?.id;
      const has = !!f && (!!f.image || !!f.sweep || drawn(`radar-src-${id}`));
      // It keeps a scan back until there's one here (`onScan`).
      so.scan = has && (f.image || f.sweep || m.getPaintProperty(`radar-lyr-${id}`, "raster-opacity") !== 0) ? (so.scan ?? now) : this.gone.has("scan") ? so.scan : null; // the loop has moved on from it
      // But not for long: what holds this one up may be the land.
      this.ahead = has && !this.shown.has("scan") ? (this.ahead ?? now) : null;
      if (this.ahead != null && now - this.ahead >= TOGETHER_MS) this.leave("scan");
      // Those in view go to the map first; the rest of the country keeps its source busy for a while (use-geojson-source).
      if (so.warnings == null && this.areas && (!this.outlined || drawn(WARNINGS_SRC)) && this.hasTriangles()) so.warnings = now;
    }
    this.wait();
    // A warning's outline never goes by the clock while the map hasn't got it: on a weak line its worker may not come at all.
    const held = !!this.areas?.length && !drawn(WARNINGS_SRC);
    const goes = (part: LayerOf) => partGoes(part, now, part === "warnings" && held ? null : so.styled, so[part], painted);
    if (goes("land")) this.leave("land");
    if (goes("scan")) this.leave("scan");
    // What the scan waits for is a picture of the map: one that stands still paints none by itself.
    else if (!painted && so.scan != null && !this.gone.has("scan") && now - so.scan >= SETTLE_MS) m.triggerRepaint();
    // The map's own warnings can't be seen as long as the picture's scan is over them, also while that fades.
    if (this.gone.has("scan") && !this.fading && goes("warnings")) this.leave("warnings");
    if (this.gone.has("land")) this.fill();
    // The land lies under the map's own: it's seen until that has filled in (MapLibre's own 300 ms).
    if (this.gone.size === 3 && !this.fading && so.styled != null && !this.background && !this.timers.has(this.end)) this.later(400, this.end);
  }
  /** Since when the map has had the scan, and this picture hasn't. */
  private ahead: number | null = null;
  private hasTriangles(): boolean {
    const m = this.map;
    return !this.triangles().length || (!!m.getLayer(TVS_LAYER) && m.queryRenderedFeatures({ layers: [TVS_LAYER] }).length > 0);
  }

  private leave(...parts: LayerOf[]) {
    const going = parts.filter((p) => !this.gone.has(p));
    if (!going.length) return;
    for (const p of going) {
      this.gone.add(p);
      if (p !== "land") this.canvas[p].style.opacity = "0";
    }
    if (!going.includes("scan")) return;
    if (this.shown.has("scan") && !this.o.reduced) {
      this.fading = true;
      this.canvas.scan.addEventListener("transitionend", this.faded, { once: true });
      this.later(FADE_MS * 4, this.faded); // it never comes for a page out of sight
    }
    this.o.onScan();
    this.o.onGone();
  }
  /** The picture's scan is on its way out, and still over the map. */
  private fading = false;
  private readonly faded = () => {
    this.fading = false;
    this.look(false);
  };
  private readonly end = () => {
    this.remove();
    this.o.onEnd();
  };

  /** The map has the land's colour itself from here on. */
  private fill() {
    const { map, background: b } = this;
    if (!b || !map.style || !map.getLayer(b.id)) return;
    this.background = null;
    map.setPaintProperty(b.id, "background-opacity", b.opacity, { validate: false });
  }
}

const fill = (url: string, t: Tile) => url.replace("{z}", String(t.z)).replace("{x}", String(t.x)).replace("{y}", String(t.y));

const sameView = (a: FlatView, b: FlatView) => a.zoom === b.zoom && a.scale === b.scale && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/** A tile's square on whole pixels, so that two next to each other leave no line between them. */
function rect(t: Tile): [number, number, number, number] {
  const dpr = window.devicePixelRatio || 1;
  const at = (n: number) => Math.round(n * dpr) / dpr;
  const [x, y] = [at(t.left), at(t.top)];
  return [x, y, at(t.left + t.size) - x, at(t.top + t.size) - y];
}
function clip(ctx: CanvasRenderingContext2D, t: Tile) {
  ctx.beginPath();
  ctx.rect(...rect(t));
  ctx.clip();
}

type Pen = Parameters<Shape["trace"]>[0];
/** A pen that takes points in parts of a tile. */
const moved = (c: Pen, t: Tile): Pen => ({
  moveTo: (x, y) => c.moveTo(t.left + x * t.size, t.top + y * t.size),
  lineTo: (x, y) => c.lineTo(t.left + x * t.size, t.top + y * t.size),
  closePath: () => c.closePath(),
});

/**
 * A scan's tile. The page is busy setting the map up, and everything that comes back to it waits for its turn: an element
 * comes back once, with the tile. An answer, its blob and an `ImageBitmap` were three turns, and took up to 1 s longer.
 * As urgent as what the map asks for: a slow line keeps ordinary pictures back until nothing else is on its way.
 */
/** A scan's tiles stay for the next opening, by addresses that name the scan's time: the browser keeps every copy it has unpacked, 6 MB each time the same ones came anew. */
const MOST_KEPT = 48;
const picture = (url: string, stop: AbortSignal) =>
  new Promise<HTMLImageElement>((ok, no) => {
    // Kept from before, or asked for by the head's script (lib/opening-boot): one that's in needs no turn at all.
    const early = window.__scan?.[url];
    if (early?.complete && early.naturalWidth) return ok(early);
    const img = new Image();
    img.crossOrigin = "anonymous"; // the map finds it in the browser's cache, and asks like that
    img.fetchPriority = "high";
    img.onload = () => {
      const kept = (window.__scan ??= {});
      if (/time=\d|\d{12}/.test(url)) kept[url] = img;
      for (const old of Object.keys(kept).slice(0, -MOST_KEPT)) delete kept[old];
      ok(img);
    };
    img.onerror = no;
    img.src = url;
    stop.addEventListener("abort", () => img.complete || (img.src = ""), { once: true });
  });

/** One in the colour-blind safe colours, as the map gets it (lib/radar/recolor-client). */
async function repaint(image: HTMLImageElement, url: string): Promise<HTMLCanvasElement> {
  const { recolor } = await import("@/lib/radar/recolor");
  const c = Object.assign(document.createElement("canvas"), { width: image.naturalWidth, height: image.naturalHeight });
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, c.width, c.height);
  recolor(pixels.data, scaleOf(url));
  ctx.putImageData(pixels, 0, 0);
  return c;
}

const TYPES = ["Point", "Point", "LineString", "Polygon"] as const;
function shapeOf(f: VectorTileFeature): Shape {
  const type = TYPES[f.type];
  const lines = type === "Point" ? [] : f.loadGeometry();
  const n = f.extent;
  return {
    type,
    props: f.properties,
    trace: (c) => {
      for (const l of lines) {
        l.forEach((p, i) => (i ? c.lineTo(p.x / n, p.y / n) : c.moveTo(p.x / n, p.y / n)));
        if (type === "Polygon") c.closePath();
      }
    },
  };
}

function traceArea(c: Pen, a: Area, v: FlatView) {
  for (const { points: p, ring } of a.lines()) {
    for (let i = 0; i < p.length; i += 2) {
      const [x, y] = [v.x + p[i]! * v.scale, v.y + p[i + 1]! * v.scale];
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
    if (ring) c.closePath();
  }
}
