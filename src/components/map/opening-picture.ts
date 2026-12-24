import { VectorTile, type VectorTileFeature } from "@mapbox/vector-tile";
import type { FeatureCollection, Position } from "geojson";
import type { Map as MlMap } from "maplibre-gl";
import { PbfReader } from "pbf";
import { withBasemapKey } from "@/lib/map/basemap-key";
import type { RadarFrame } from "@/lib/radar/frames";
import type { DressedStyle } from "@/lib/map/dress";
import { landZoom, partGoes, pictureLayers, scanTiles, shift, tilesOn, type FlatView, type Tile } from "@/lib/map/opening-picture";
import { paintLayer, type Shape } from "@/lib/map/paint2d";
import type { BaseLayer } from "@/lib/map/style";
import { WARNINGS_SRC, warningLayers } from "./layers/warnings-style";

const FADE_MS = 220;
/** The scan's tiles show once they're all in, or after this long whatever is there. */
const TOGETHER_MS = 900;
/** Rain without its warnings would say there are none: the scan waits this long for them. */
const WARNINGS_FIRST_MS = 1_200;

type LayerOf = "land" | "scan" | "warnings";
interface Loaded<T> {
  asked: number;
  data: Map<string, T | null>;
}
/** A shape of the warnings, with the box it lies in (in parts of the world, as its points). */
interface Area extends Omit<Shape, "trace"> {
  lines: { points: Float64Array; ring: boolean }[];
  box: [number, number, number, number];
}

const mercator = ([lon, lat]: Position): [number, number] => [(lon! + 180) / 360, (1 - Math.asinh(Math.tan((Math.max(-85.0511, Math.min(85.0511, lat!)) * Math.PI) / 180)) / Math.PI) / 2];

function areasOf(data: FeatureCollection): Area[] {
  return data.features.flatMap((f) => {
    const g = f.geometry;
    const lines = g?.type === "Polygon" ? g.coordinates : g?.type === "MultiPolygon" ? g.coordinates.flat() : g?.type === "LineString" ? [g.coordinates] : [];
    if (!lines.length) return [];
    const ring = g!.type !== "LineString";
    const box: Area["box"] = [1, 1, 0, 0];
    return [
      {
        type: ring ? "Polygon" : "LineString",
        props: f.properties ?? {},
        lines: lines.map((l) => {
          const points = new Float64Array(l.length * 2);
          l.forEach((p, i) => {
            const [x, y] = mercator(p);
            points[i * 2] = x;
            points[i * 2 + 1] = y;
            box[0] = Math.min(box[0], x);
            box[1] = Math.min(box[1], y);
            box[2] = Math.max(box[2], x);
            box[3] = Math.max(box[3], y);
          });
          return { points, ring };
        }),
        box,
      } satisfies Area,
    ];
  });
}

/**
 * Stands in for a radar map that's still being set up (lib/map/opening-picture): land on a canvas under the map's own,
 * which is clear until it has land itself (lib/map/dress: `clear`), the scan and the warnings on two over it, under its
 * markers. They follow the camera, take no touches, and each goes when the map has drawn the same.
 */
export class OpeningPicture {
  private readonly canvas = {} as Record<LayerOf, HTMLCanvasElement>;
  private readonly started = performance.now();
  private readonly stop = new AbortController();
  private tiles: { land: Loaded<Map<string, Shape[]>>; scan: Loaded<ImageBitmap> } = { land: { asked: 0, data: new Map() }, scan: { asked: 0, data: new Map() } };
  private readonly gone = new Set<LayerOf>();
  /** The view each part was last drawn for. */
  private readonly at: Partial<Record<LayerOf, FlatView>> = {};
  private background: DressedStyle["background"] = null;
  private style: { layers: BaseLayer[]; source: string; url: string; maxzoom: number; ground: string } | null = null;
  private frame: RadarFrame | null = null;
  private crisp = false;
  /** Null: not known yet. */
  private areas: Area[] | null = null;
  private readonly so: Record<"styled" | LayerOf, number | null> = { styled: null, land: null, scan: null, warnings: null };

  /** `onGone` once the scan is the map's own: the loop may run. `onEnd` once everything is. */
  constructor(
    private readonly map: MlMap,
    private readonly o: { reduced: boolean; onGone: () => void; onEnd: () => void },
  ) {
    for (const part of ["land", "scan", "warnings"] as const) {
      const c = (this.canvas[part] = document.createElement("canvas"));
      c.dataset.openingPicture = part;
      c.style.cssText = `position:absolute;left:0;top:0;width:100%;height:100%;transform-origin:0 0;pointer-events:none;opacity:0;${o.reduced ? "" : `transition:opacity ${FADE_MS}ms ease-out`}`;
    }
    map.getCanvas().before(this.canvas.land);
    map.getCanvas().after(this.canvas.scan, this.canvas.warnings);
    map.on("move", this.follow);
    map.on("moveend", this.load);
    map.on("resize", this.load);
    map.on("render", this.painted);
    const id = setInterval(() => this.look(false), 250);
    this.stop.signal.addEventListener("abort", () => clearInterval(id));
  }

  setStyle({ style, baseLayers, background }: DressedStyle) {
    this.background = background;
    const all = style.layers as unknown as BaseLayer[];
    const layers = pictureLayers(all).filter((l) => l.source);
    const source = layers[0]?.source;
    const from = source ? (style.sources[source] as { tiles?: string[]; maxzoom?: number }) : undefined;
    const ground = all.find((l) => l.type === "background" && baseLayers.some((b) => b.id === l.id))?.paint?.["background-color"];
    if (source && from?.tiles?.[0]) this.style = { layers, source, url: from.tiles[0], maxzoom: from.maxzoom ?? 15, ground: typeof ground === "string" ? ground : "transparent" };
    // Only its address, or no land at all (the plain map): the map draws that by itself in no time.
    this.so.styled = performance.now();
    this.load();
  }

  /** The scan the time bar names. Another one (somebody moved on, or a new one came out) takes the last one's place: that goes at once. */
  setScan(frame: RadarFrame | null, look: { opacity: number; crisp: boolean; /** The map's own name for it, and whether that is in the colour-blind safe colours (hooks/use-safe-loop). */ on: { id: string; safe: boolean } | null }) {
    if (this.gone.has("scan")) return;
    if (this.frame && (frame?.id !== this.frame.id || look.on?.id !== this.asMap?.id)) {
      for (const t of this.tiles.scan.data.values()) t?.close();
      this.tiles.scan = { asked: 0, data: new Map() };
      this.shown.delete("scan");
      this.canvas.scan.style.opacity = "0";
      this.begin("scan", this.view());
      this.so.scan = null;
    }
    this.frame = frame;
    this.asMap = look.on;
    this.crisp = look.crisp;
    this.opacity = look.opacity;
    this.load();
  }
  private opacity = 1;
  private asMap: { id: string; safe: boolean } | null = null;

  /** Null: they aren't known yet. "none": the map draws no warnings. */
  setWarnings(data: FeatureCollection | "none" | null) {
    if (this.gone.has("warnings")) return;
    if (data === "none") return this.leave("warnings");
    this.areas = data && areasOf(data);
    this.so.warnings = null;
    if (this.areas) this.show("warnings");
    this.drawWarnings();
    this.drawScan(); // it may have waited for them
  }

  remove() {
    this.stop.abort();
    for (const t of this.timers.values()) clearTimeout(t);
    this.map.off("move", this.follow);
    this.map.off("moveend", this.load);
    this.map.off("resize", this.load);
    this.map.off("render", this.painted);
    for (const t of this.tiles.scan.data.values()) t?.close();
    for (const c of Object.values(this.canvas)) c.remove();
    this.fill();
  }

  // ── What's in it ──────────────────────────────────────────────────────────

  private view(): FlatView {
    const m = this.map;
    const scale = 512 * 2 ** m.getZoom();
    const c = m.getCenter();
    const p = m.project(c);
    const [x, y] = mercator([c.lng, c.lat]);
    const el = m.getCanvas();
    return { zoom: m.getZoom(), scale, x: p.x - x * scale, y: p.y - y * scale, width: el.clientWidth, height: el.clientHeight };
  }

  /** Asks for the tiles of the view that aren't here yet. */
  private readonly load = () => {
    if (this.map.isMoving()) return;
    const v = this.view();
    if (this.style && !this.gone.has("land")) for (const t of tilesOn(v, landZoom(v.zoom, this.style.maxzoom))) void this.get(this.tiles.land, `${t.z}/${t.x}/${t.y}`, withBasemapKey(fill(this.style.url, t), process.env.NEXT_PUBLIC_CARTO_KEY), (r) => this.land(r), this.drawLand);
    if (this.frame && !this.gone.has("scan")) for (const t of scanTiles(this.frame, v) ?? []) void this.get(this.tiles.scan, t.url, t.url, async (r) => (this.asMap?.safe ? repaint(await r.blob(), t.url) : createImageBitmap(await r.blob())), this.drawScan);
    this.drawLand();
    this.drawScan();
    this.drawWarnings();
  };

  private async get<T>(into: Loaded<T>, key: string, url: string, read: (r: Response) => Promise<T>, draw: () => void) {
    if (into.data.has(key)) return;
    into.asked ||= performance.now();
    into.data.set(key, null);
    try {
      const r = await fetch(url, { signal: this.stop.signal });
      const got = r.ok ? await read(r) : null;
      if (this.stop.signal.aborted) return;
      if (got) into.data.set(key, got);
      else into.data.delete(key);
    } catch {
      into.data.delete(key); // The map asks for it too, and has its own ways when it fails.
    }
    if (!this.stop.signal.aborted) draw();
  }

  private async land(r: Response): Promise<Map<string, Shape[]>> {
    const tile = new VectorTile(new PbfReader(await r.arrayBuffer()));
    const out = new Map<string, Shape[]>();
    for (const name of new Set(this.style!.layers.map((l) => l["source-layer"]!))) {
      const from = tile.layers[name];
      if (from) out.set(name, Array.from({ length: from.length }, (_, i) => shapeOf(from.feature(i))));
    }
    return out;
  }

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

  private readonly drawLand = () => {
    const v = this.view();
    // The map has its own by now.
    if (!this.gone.has("land") && this.style && (this.shown.has("land") || this.so.land == null)) {
      const tiles = tilesOn(v, landZoom(v.zoom, this.style.maxzoom)).map((t) => ({ t, got: this.tiles.land.data.get(`${t.z}/${t.x}/${t.y}`) }));
      if (this.ready(tiles, this.tiles.land.asked, this.drawLand)) {
        const ctx = this.begin("land", v);
        ctx.fillStyle = this.style.ground;
        ctx.fillRect(0, 0, v.width, v.height);
        for (const layer of this.style.layers)
          for (const { t, got } of tiles) {
            const shapes = got?.get(layer["source-layer"]!);
            if (!shapes) continue;
            ctx.save();
            clip(ctx, t);
            // A tile's shapes are in its own units: their points are laid out here, widths stay in px.
            paintLayer(ctx, layer, shapes.map((s) => ({ ...s, trace: (c) => s.trace(moved(c, t)) })), v.zoom);
            ctx.restore();
          }
        this.show("land");
        this.drawScan();
      }
    }
  };

  private readonly drawScan = () => {
    const v = this.view();
    if (!this.gone.has("scan") && this.frame) {
      const tiles = (scanTiles(this.frame, v) ?? []).map((t) => ({ t, got: this.tiles.scan.data.get(t.url) }));
      const wait = this.areas ? 0 : this.started + WARNINGS_FIRST_MS - performance.now();
      if (wait > 0) this.later(wait, this.drawScan);
      // Over land, or it would hang in nothing.
      else if (tiles.length && (this.shown.has("land") || this.so.land != null) && this.ready(tiles, this.tiles.scan.asked, this.drawScan)) {
        const ctx = this.begin("scan", v);
        ctx.imageSmoothingEnabled = !this.crisp;
        for (const { t, got } of tiles) if (got) ctx.drawImage(got, ...rect(t));
        this.show("scan", this.opacity);
      }
    }
  };

  private readonly drawWarnings = () => {
    const v = this.view();
    if (!this.gone.has("warnings") && this.areas) {
      const ctx = this.begin("warnings", v);
      const [x0, y0, x1, y1] = [-v.x / v.scale, -v.y / v.scale, (v.width - v.x) / v.scale, (v.height - v.y) / v.scale];
      const near = this.areas.filter(({ box: b }) => b[0] < x1 && b[2] > x0 && b[1] < y1 && b[3] > y0).map((a): Shape => ({ ...a, trace: (c) => traceArea(c, a, v) }));
      for (const layer of warningLayers([]) as unknown as BaseLayer[]) paintLayer(ctx, layer, near, v.zoom);
    }
  };

  /** All tiles are in, or enough time has passed with some of them (`draw` has another look then). */
  private ready(tiles: { got: unknown }[], asked: number, draw: () => void): boolean {
    if (tiles.every((t) => t.got)) return true;
    const left = asked + TOGETHER_MS - performance.now();
    if (left > 0) this.later(left, draw);
    return left <= 0 && tiles.some((t) => t.got);
  }

  private readonly timers = new Map<() => void, ReturnType<typeof setTimeout>>();
  private later(ms: number, what: () => void) {
    clearTimeout(this.timers.get(what));
    this.timers.set(what, setTimeout(what, ms + 5));
  }

  private begin(part: LayerOf, v: FlatView): CanvasRenderingContext2D {
    const c = this.canvas[part];
    this.at[part] = v;
    c.style.transform = "";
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
  }

  // ── Handing over ──────────────────────────────────────────────────────────

  private readonly painted = () => this.look(true);

  /** What the map has drawn by now. `painted`: it has just drawn, so what it has loaded is on it. */
  private look(painted: boolean) {
    const m = this.map;
    const { so } = this;
    if (!m.style) return;
    // Tilted or turned: not a view this can draw.
    if (m.getPitch() !== 0 || m.getBearing() !== 0) this.leave("land", "scan", "warnings");
    const now = performance.now();
    const drawn = (id: string) => !!m.getSource(id) && m.isSourceLoaded(id);
    const f = this.frame;
    if (painted && so.styled != null) {
      so.land = !this.style || drawn(this.style.source) ? (so.land ?? now) : null;
      // Decoded radar and pictures of the future are no tiles: the map has them at once.
      so.scan = f && (f.image || f.sweep || drawn(`radar-src-${this.asMap?.id ?? f.id}`)) ? (so.scan ?? now) : null;
      // Those in view go to the map first; the rest of the country keeps its source busy for a while (use-geojson-source).
      if (this.areas && drawn(WARNINGS_SRC)) so.warnings ??= now;
    }
    if (partGoes("land", now, so.styled, so.land)) this.leave("land");
    if (partGoes("scan", now, so.styled, so.scan)) this.leave("scan");
    // Under the picture's scan the map's own warnings can't be seen: these stay until that is gone.
    if (this.gone.has("scan") && partGoes("warnings", now, so.styled, so.warnings)) this.leave("warnings");
    if (this.gone.has("land")) this.fill();
    // The land lies under the map's own: it's seen until that has filled in (MapLibre's own 300 ms).
    if (this.gone.size === 3 && so.styled != null && !this.background && !this.timers.has(this.end)) this.later(400, this.end);
  }

  private leave(...parts: LayerOf[]) {
    const going = parts.filter((p) => !this.gone.has(p));
    if (!going.length) return;
    for (const p of going) {
      this.gone.add(p);
      if (p !== "land") this.canvas[p].style.opacity = "0";
    }
    if (going.includes("scan")) this.o.onGone();
  }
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

/** A scan's tile in the colour-blind safe colours, as the map gets it (lib/radar/recolor-client). */
async function repaint(tile: Blob, url: string): Promise<ImageBitmap> {
  const [image, { recolor, scaleOf }] = await Promise.all([createImageBitmap(tile), import("@/lib/radar/recolor")]);
  const c = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0);
  image.close();
  const pixels = ctx.getImageData(0, 0, c.width, c.height);
  recolor(pixels.data, scaleOf(url));
  return createImageBitmap(pixels);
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
  for (const { points: p, ring } of a.lines) {
    for (let i = 0; i < p.length; i += 2) {
      const [x, y] = [v.x + p[i]! * v.scale, v.y + p[i + 1]! * v.scale];
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
    if (ring) c.closePath();
  }
}
