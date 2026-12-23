import type { AddLayerObject, ExpressionSpecification, GeoJSONSource, Map as MlMap, MapSourceDataEvent, VectorTileSource } from "maplibre-gl";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import type { WeatherAlert } from "@/lib/api/types";
import type { AirShape } from "@/lib/broadcast/layout";
import { AIR, airColors, airKind } from "@/lib/broadcast/kinds";
import { TOWN, type Point } from "@/lib/broadcast/map-layout";
import { airMarks, HEAD, TAG_H, TAG_LINES, TAG_PAD, TVS_LINES, TVS_SCALE, UPRIGHT, type EstimateMark, type Marks, type MarksInput, type NameMark, type RotationMark } from "@/lib/broadcast/marks";
import { paintAir } from "@/lib/broadcast/paint";
import type { LatLon, PolygonalGeometry } from "@/lib/geo";
import { groupCount } from "@/lib/map-reports";
import { samePlaces, type PathPlace } from "@/lib/storm-path";
import { tvsBox } from "@/lib/tvs-marks";
import { basemapPlaces, basemapSource } from "../map/basemap-places";
import { paintTvs } from "../map/layers/mark-images";
import { mapAlive, SLOTS } from "../map/map-view";
import type { AirShared } from "./air-shared";
import { outlineOn } from "./outline-on";

const AREAS = "air-areas";
const LINES = "air-lines";
const POINTS = "air-points";
const ROTATIONS = "air-rotations";
const VILLAGES = "air-villages";
const SOURCES = [AREAS, LINES, POINTS, ROTATIONS] as const;
const NONE: FeatureCollection = { type: "FeatureCollection", features: [] };

/** Widths in the picture's pixels: the leading outline in white and dark, the others with one edge. */
export const MARK_WIDTH = { lead: 13, leadDark: 16, leadWhite: 23, other: 5.5, otherEdge: 12.5, shaft: 10, shaftEdge: 19, hook: 4, hookEdge: 9 } as const;
/** Zoomed further than this from where they were placed, the names would stand in each other's way: gone until the map rests. */
const ZOOM_SPAN = 0.7;
/** The zoom of the basemap's tiles that have its villages. */
const VILLAGE_TILES = 10;
/** New tiles come in bunches: the names are placed again once it's quiet for this long. */
const SETTLE_MS = 400;
/** Drawn names kept for the next view. Hours of scenes mustn't add up. */
const MAX_IMAGES = 90;

const is = (key: string, value: string | number): ExpressionSpecification => ["==", ["get", key], value];
const LAYERS: readonly [AddLayerObject, string][] = [
  // Under the radar, so it only shows where there's no rain.
  [{ id: "air-tint", type: "fill", source: AREAS, filter: is("lead", 1), paint: { "fill-color": ["get", "tint"], "fill-antialias": false } }, SLOTS.heat],
  [{ id: "air-other-edge", type: "line", source: AREAS, filter: is("lead", 0), layout: { "line-join": "round" }, paint: { "line-color": ["get", "edge"] } }, SLOTS.warnings],
  [{ id: "air-other", type: "line", source: AREAS, filter: is("lead", 0), layout: { "line-join": "round" }, paint: { "line-color": ["get", "color"] } }, SLOTS.warnings],
  [{ id: "air-lead-white", type: "line", source: AREAS, filter: is("lead", 1), layout: { "line-join": "round" }, paint: { "line-color": "#ffffff" } }, SLOTS.tracks],
  [{ id: "air-lead-dark", type: "line", source: AREAS, filter: is("lead", 1), layout: { "line-join": "round" }, paint: { "line-color": AIR.dark } }, SLOTS.tracks],
  [{ id: "air-lead", type: "line", source: AREAS, filter: is("lead", 1), layout: { "line-join": "round" }, paint: { "line-color": ["get", "color"] } }, SLOTS.tracks],
  [{ id: "air-hook-edge", type: "line", source: LINES, filter: is("kind", "hook"), paint: { "line-color": AIR.dark } }, SLOTS.stormReports],
  [{ id: "air-hook", type: "line", source: LINES, filter: is("kind", "hook"), paint: { "line-color": AIR.estimate } }, SLOTS.stormReports],
  [{ id: "air-shaft-edge", type: "line", source: LINES, filter: is("kind", "shaft"), paint: { "line-color": AIR.dark } }, SLOTS.stormReports],
  [{ id: "air-shaft", type: "line", source: LINES, filter: is("kind", "shaft"), paint: { "line-color": AIR.estimate, "line-dasharray": [1.9, 1.1] } }, SLOTS.stormReports],
  [
    {
      id: "air-dots",
      type: "circle",
      source: POINTS,
      filter: ["has", "r"],
      paint: { "circle-radius": ["get", "r"], "circle-color": ["get", "color"], "circle-stroke-width": ["get", "edge"], "circle-stroke-color": ["get", "rim"] },
    },
    SLOTS.stormReports,
  ],
  [
    {
      id: "air-names",
      type: "symbol",
      source: POINTS,
      filter: ["has", "icon"],
      layout: {
        "icon-image": ["get", "icon"],
        "icon-offset": ["array", "number", 2, ["get", "off"]],
        "icon-rotate": ["coalesce", ["get", "turn"], 0],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-rotation-alignment": "viewport",
        "icon-pitch-alignment": "viewport",
      },
    },
    SLOTS.reports,
  ],
  // Never gone while the map moves: a triangle keeps to its storm at any zoom.
  [{ id: "air-rotation", type: "symbol", source: ROTATIONS, layout: { "icon-image": ["get", "icon"], "icon-offset": ["array", "number", 2, ["get", "off"]], "icon-allow-overlap": true, "icon-ignore-placement": true, "symbol-sort-key": ["get", "z"] } }, SLOTS.tvs],
];
const RESTING = ["air-hook-edge", "air-hook", "air-shaft-edge", "air-shaft", "air-dots", "air-names"] as const;

/** The tint of the leading warning's inside, from far enough off its outline's colour to stay a tint. */
export const TINT = { tor: "#d6102e", svr: "#ff961e", ffw: "#2fd27c", emg: "#d619a6" } as const;

interface Img {
  data: ImageData;
  pixelRatio: number;
}

/** A canvas `w` by `h` of the picture's pixels, as an image for the map. */
function draw(w: number, h: number, k: number, ratio: number, paint: (ctx: CanvasRenderingContext2D, scale: number) => void): Img | null {
  const scale = k * ratio;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(w * scale));
  canvas.height = Math.max(1, Math.ceil(h * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  paint(ctx, scale);
  return { data: ctx.getImageData(0, 0, canvas.width, canvas.height), pixelRatio: ratio };
}

const EDGE = 8;

export interface AirMarksState {
  shared: AirShared;
  /** The storm warnings around the leading one. */
  others: boolean;
  /** The towns nobody asked for too. */
  small: boolean;
  estimate: MarksInput["estimate"];
  rotations: NonNullable<MarksInput["rotations"]>;
  rotationWords: string;
  measure: (text: string, size: number, weight: number) => number;
  family: string;
}

/** Draws the on-air marks into the map's own picture, so an exported video has them too, and places them again whenever the map comes to rest. */
export class AirMarksControl {
  private state: AirMarksState | null = null;
  private towns: PathPlace[] = [];
  private frame = 0;
  private settle: ReturnType<typeof setTimeout> | undefined;
  private images = new Set<string>();
  /** The leading warning whose villages are on the map. */
  private around: string | null = null;
  private placed = "";
  private drawn = "";

  constructor(
    private readonly map: MlMap,
    /** Told the towns on the map whenever they change: the estimate names one of them. */
    private readonly onTowns: (towns: PathPlace[]) => void,
  ) {
    for (const id of SOURCES) map.addSource(id, { type: "geojson", data: NONE });
    for (const [layer, before] of LAYERS) map.addLayer(layer, before);
    map.on("moveend", this.rested);
    map.on("resize", this.rested);
    map.on("sourcedata", this.arrived);
    this.readTowns();
  }

  update(state: AirMarksState) {
    this.state = state;
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      this.paint();
    });
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.settle);
    const { map } = this;
    if (!mapAlive(map)) return;
    map.off("moveend", this.rested);
    map.off("resize", this.rested);
    map.off("sourcedata", this.arrived);
    for (const [{ id }] of LAYERS) if (map.getLayer(id)) map.removeLayer(id);
    for (const id of SOURCES) if (map.getSource(id)) map.removeSource(id);
    this.villages(null);
    for (const id of this.images) if (map.hasImage(id)) map.removeImage(id);
  }

  private readonly rested = () => {
    this.readTowns();
    if (this.state) this.update(this.state);
  };
  private readonly arrived = (e: MapSourceDataEvent) => {
    if (!e.tile || e.source?.type !== "vector") return;
    clearTimeout(this.settle);
    this.settle = setTimeout(() => {
      if (mapAlive(this.map) && !this.map.isMoving()) this.rested();
    }, SETTLE_MS);
  };
  private readTowns() {
    const next = basemapPlaces(this.map);
    // The same town is a village's distance away at most in the finer tiles.
    for (const p of basemapPlaces(this.map, VILLAGES)) if (!next.some((q) => q.name === p.name && Math.abs(q.lat - p.lat) < 0.05 && Math.abs(q.lon - p.lon) < 0.05)) next.push(p);
    if (samePlaces(this.towns, next)) return;
    this.towns = next;
    this.onTowns(next);
  }

  /**
   * Many warnings only name villages, and the basemap's tiles have none until
   * a zoom closer than a warning is shown at: the finer tiles are loaded for
   * the leading warning's surroundings. They draw nothing, only names are read.
   */
  private villages(lead: WeatherAlert | null, k = 1) {
    const { map } = this;
    // The zoom it has in a picture of full size, so a small window and the preview beside the controls name the same towns.
    const zoom = map.getZoom() - Math.log2(k);
    const area = zoom >= VILLAGE_TILES - 1 && zoom < VILLAGE_TILES ? lead?.geometry : null;
    const around = area ? lead!.id : null;
    if (around === this.around) return;
    this.around = around;
    if (map.getLayer(VILLAGES)) map.removeLayer(VILLAGES);
    if (map.getSource(VILLAGES)) map.removeSource(VILLAGES);
    const base = basemapSource(map)?.[1];
    if (!area || !base) return;
    const all = (area.type === "Polygon" ? [area.coordinates] : area.coordinates).flatMap((p) => p[0] ?? []);
    const [xs, ys] = [all.map((c) => c[0]!), all.map((c) => c[1]!)];
    const [west, south, east, north] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const [dx, dy] = [(east - west) * 0.4, (north - south) * 0.4];
    map.addSource(VILLAGES, { ...base, bounds: [west - dx, south - dy, east + dx, north + dy], attribution: "" });
    // Half the size on screen is one zoom finer. Without it the names stay those the map has anyway.
    (map.getSource(VILLAGES) as VectorTileSource).tileSize = Math.max(64, 256 * k);
    const layer = map.getStyle().layers.find((l) => "source-layer" in l && /^places?$/.test(l["source-layer"] ?? ""));
    map.addLayer({ id: VILLAGES, type: "circle", source: VILLAGES, "source-layer": (layer as { "source-layer"?: string } | undefined)?.["source-layer"] ?? "places", filter: ["==", ["get", "name"], false] }, SLOTS.heat);
  }

  private data(id: string, features: Feature[]) {
    void (this.map.getSource(id) as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features });
  }

  private paint() {
    const { map, state } = this;
    if (!state || !mapAlive(map)) return;
    const { shared } = state;
    const k = shared.frame?.k ?? 1;
    this.outlines(state, k);
    if (map.isMoving()) return; // They're placed when it stops.
    this.villages(state.small || shared.named.length ? shared.lead : null, k);
    if (!shared.frame) return;
    const { W, H, taken, floor } = shared.frame;
    const project = (p: LatLon): Point => {
      const at = map.project([p.lon, p.lat]);
      return [at.x / k, at.y / k];
    };
    const area = shared.lead?.geometry ?? null;
    const others = state.others ? shared.warnings.filter((a) => a.id !== shared.lead?.id && a.geometry).map((a) => outlineOn(map, a.geometry!, k)) : [];
    const near = others.filter((o) => o.some(([x, y]) => x > -W && x < 2 * W && y > -H && y < 2 * H));
    const marks = airMarks({
      W,
      H,
      taken,
      floor,
      area,
      outline: area ? outlineOn(map, area, k) : [],
      others: near,
      place: shared.place,
      towns: this.towns,
      named: shared.named,
      small: state.small,
      estimate: state.estimate,
      rotations: state.rotations,
      rotationWords: state.rotationWords,
      scale: H > W ? UPRIGHT : 1,
      project,
      measure: state.measure,
    });
    this.names(marks, state, k, H > W ? UPRIGHT : 1);
  }

  private outlines({ shared, others }: AirMarksState, k: number) {
    const { map } = this;
    const list = [...(others ? shared.warnings.filter((a) => a.id !== shared.lead?.id) : []).toReversed(), ...(shared.lead ? [shared.lead] : [])].filter((a): a is WeatherAlert & { geometry: PolygonalGeometry } => !!a.geometry);
    const drawn = JSON.stringify([k, shared.dark, shared.lead?.id, list.map((a) => [a.id, airKind(a)])]);
    if (drawn === this.drawn) return;
    this.drawn = drawn;
    this.data(
      AREAS,
      list.map((a) => {
        const c = airColors(a);
        const kind = airKind(a);
        return { type: "Feature", geometry: a.geometry as Geometry, properties: { lead: a.id === shared.lead?.id ? 1 : 0, color: c.line, edge: c.edge, tint: kind ? TINT[kind] : c.line } };
      }),
    );
    const width = (id: string, w: number) => map.setPaintProperty(id, "line-width", w * k);
    width("air-other-edge", MARK_WIDTH.otherEdge);
    width("air-other", MARK_WIDTH.other);
    width("air-lead-white", MARK_WIDTH.leadWhite);
    width("air-lead-dark", MARK_WIDTH.leadDark);
    width("air-lead", MARK_WIDTH.lead);
    width("air-hook-edge", MARK_WIDTH.hookEdge);
    width("air-hook", MARK_WIDTH.hook);
    width("air-shaft-edge", MARK_WIDTH.shaftEdge);
    width("air-shaft", MARK_WIDTH.shaft);
    map.setPaintProperty("air-tint", "fill-opacity", shared.dark ? 0.34 : 0.15);
  }

  private names({ names, estimate, rotations }: Marks, state: AirMarksState, k: number, size: number) {
    const { map } = this;
    const { dark } = state.shared;
    const zoom = map.getZoom();
    const ink = dark ? "#ffffff" : AIR.dark;
    const halo = dark ? "#04070d" : "#ffffff";
    const rim = dark ? AIR.dark : "#ffffff";
    const placed = JSON.stringify([names, estimate, rotations, state.estimate?.texts, dark, k, map.getPixelRatio()]);
    if (placed === this.placed) return;
    this.placed = placed;

    const points: Feature[] = [];
    const at = (p: LatLon, properties: Record<string, unknown>) => points.push({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties });
    const lonLat = ([x, y]: Point): [number, number] => {
      const p = map.unproject([x * k, y * k]);
      return [p.lng, p.lat];
    };
    const spot = (p: Point): LatLon => {
      const [lon, lat] = lonLat(p);
      return { lon, lat };
    };
    // The large ones last, on top.
    for (const n of [...names].reverse()) {
      const { dot } = n.main ? TOWN.main : TOWN.other;
      const edge = n.main ? 5 : 4;
      at(n, { r: (dot - edge / 2) * k, color: ink, edge: edge * k, rim });
      const icon = this.image(`air-name|${n.text}|${n.main}|${dark}|${k.toFixed(3)}|${map.getPixelRatio()}`, () => this.nameImage(n, state, k, ink, halo));
      if (icon) at(n, { icon, off: [n.off[0] * k, n.off[1] * k] });
    }
    const lines: Feature[] = [];
    if (estimate && state.estimate) {
      const { from, end, tip, angle, tag } = estimate;
      const line = (kind: string, a: Point, b: Point) => lines.push({ type: "Feature", geometry: { type: "LineString", coordinates: [lonLat(a), lonLat(b)] }, properties: { kind } });
      line("hook", tag.mid, tag.hook);
      line("shaft", from, end);
      if (estimate.dot) at(spot(from), { r: 13.5 * k, color: AIR.estimate, edge: 5 * k, rim: AIR.dark });
      const head = this.image(`air-head|${k.toFixed(3)}|${map.getPixelRatio()}`, () => this.headImage(k));
      // The head's middle, halfway back from its tip.
      const u = (angle * Math.PI) / 180;
      const mid: Point = [tip[0] - (Math.sin(u) * HEAD.long) / 2, tip[1] + (Math.cos(u) * HEAD.long) / 2];
      if (head) at(spot(mid), { icon: head, off: [0, 0], turn: angle });
      const { texts } = state.estimate;
      const label = this.image(`air-tag|${texts.join("|")}|${tag.w.toFixed(0)}|${k.toFixed(3)}|${map.getPixelRatio()}`, () => this.tagImage(texts, estimate, k, state));
      if (label) at(spot([tag.x + tag.w / 2, tag.y + tag.h / 2]), { icon: label, off: [0, 0] });
    }
    const triangles = rotations.map((r, i): Feature => {
      const icon = this.image(`air-tvs|${r.tvs}|${groupCount(r.count)}|${size}|${k.toFixed(3)}|${map.getPixelRatio()}`, () => this.rotationImage(r, k * size, state.family));
      return { type: "Feature", geometry: { type: "Point", coordinates: [r.lon, r.lat] }, properties: { icon, off: [r.off[0] * k, r.off[1] * k], z: -i } };
    });
    for (const { label } of rotations) {
      if (!label) continue;
      const icon = this.image(`air-rot|${label.lines.join("|")}|${label.align}|${dark}|${size}|${k.toFixed(3)}|${map.getPixelRatio()}`, () => this.rotationWords(label, state, k, size, ink, halo));
      if (icon) at(spot([label.x + label.w / 2, label.y + label.h / 2]), { icon, off: [0, 0] });
    }
    this.data(LINES, lines);
    this.data(POINTS, points);
    this.data(ROTATIONS, triangles);
    for (const id of RESTING) map.setLayerZoomRange(id, Math.max(0, zoom - ZOOM_SPAN), Math.min(24, zoom + ZOOM_SPAN));
    this.forget(new Set([...points, ...triangles].map((p) => String(p.properties?.icon))));
  }

  /** The image's id once it's on the map; drawn only the first time. */
  private image(id: string, make: () => Img | null): string | null {
    if (this.map.hasImage(id)) return id;
    const img = make();
    if (!img) return null;
    this.map.addImage(id, img.data, { pixelRatio: img.pixelRatio });
    this.images.add(id);
    return id;
  }
  /** The oldest ones that aren't in the picture go when there are too many. */
  private forget(used: ReadonlySet<string>) {
    for (const id of this.images) {
      if (this.images.size <= MAX_IMAGES) return;
      if (used.has(id)) continue;
      this.images.delete(id);
      if (this.map.hasImage(id)) this.map.removeImage(id);
    }
  }

  private nameImage(n: NameMark, { measure, family }: AirMarksState, k: number, ink: string, halo: string): Img | null {
    const { font } = n.main ? TOWN.main : TOWN.other;
    const weight = n.main ? 720 : 600;
    const spacing = -0.4;
    const w = measure(n.text, font, weight) + spacing * n.text.length;
    const h = font * 1.1;
    const text: AirShape = { t: "text", x: EDGE, y: EDGE + h / 2 + font * 0.34, w, text: n.text, size: font, weight, spacing, fill: ink, halo: { color: halo, width: n.main ? 11 : 9 } };
    return draw(w + 2 * EDGE, h + 2 * EDGE, k, this.map.getPixelRatio(), (ctx, scale) => paintAir(ctx, { shapes: [text] }, { scale, fontFamily: family, logo: null }));
  }

  /** The triangle, its middle at the image's, with its number when it stands for more than one. */
  private rotationImage({ tvs, count }: RotationMark, k: number, family: string): Img | null {
    const n = groupCount(count);
    const { w, h } = tvsBox({ at: { x: 0, y: 0 }, off: { x: 0, y: 0 } }, TVS_SCALE);
    const [W, H] = [w + (n ? 64 : 4), h * 1.4 + (n ? 24 : 4)];
    return draw(W, H, k, this.map.getPixelRatio(), (ctx, scale) => {
      ctx.scale(scale, scale);
      ctx.translate(W / 2, H / 2);
      paintTvs(ctx, tvs, { frame: AIR.dark, ink: "#ffffff" }, TVS_SCALE);
      if (!n) return;
      ctx.translate(-30, -24);
      const wide = n.length > 1 ? 7 : 0;
      ctx.beginPath();
      ctx.ellipse(0, 0, 18 + wide, 18, 0, 0, 2 * Math.PI);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = AIR.dark;
      ctx.stroke();
      ctx.fillStyle = AIR.dark;
      ctx.font = `750 27px ${family}`;
      ctx.textAlign = "center";
      ctx.fillText(n, 0, 9.5);
    });
  }

  /** "TVS", and what that is under it, in the towns' letters. */
  private rotationWords({ lines, align }: NonNullable<RotationMark["label"]>, { measure, family }: AirMarksState, k: number, size: number, ink: string, halo: string): Img | null {
    const widths = lines.map((t, i) => measure(t, TVS_LINES[i]!.size, TVS_LINES[i]!.weight) + TVS_LINES[i]!.spacing * t.length);
    const w = Math.max(...widths) + 2 * EDGE;
    const h = (lines.length > 1 ? 74 : 42) + 2 * EDGE;
    return draw(w, h, k * size, this.map.getPixelRatio(), (ctx, scale) => {
      const shapes = lines.map((text, i): AirShape => {
        const l = TVS_LINES[i]!;
        const room = w - 2 * EDGE - widths[i]!;
        return { t: "text", x: EDGE + (align === "right" ? room : align === "center" ? room / 2 : 0), y: EDGE + l.baseline, w: widths[i]!, text, size: l.size, weight: l.weight, spacing: l.spacing, fill: ink, halo: { color: halo, width: 9 } };
      });
      paintAir(ctx, { shapes }, { scale, fontFamily: family, logo: null });
    });
  }

  /** The arrow's head, pointing up. */
  private headImage(k: number): Img | null {
    const { long, half } = HEAD;
    return draw(2 * half + 10, long + 10, k, this.map.getPixelRatio(), (ctx, scale) => {
      ctx.scale(scale, scale);
      ctx.translate(5, 5);
      ctx.beginPath();
      ctx.moveTo(half, 0);
      ctx.lineTo(2 * half, long);
      ctx.lineTo(0, long);
      ctx.closePath();
      ctx.lineJoin = "round";
      ctx.lineWidth = 5;
      ctx.strokeStyle = AIR.dark;
      ctx.stroke();
      ctx.fillStyle = AIR.estimate;
      ctx.fill();
    });
  }

  private tagImage(texts: readonly [string, string], { tag }: EstimateMark, k: number, { family }: AirMarksState): Img | null {
    const big = tag.h / TAG_H;
    const w = tag.w / big;
    const inks = ["#ffffff", AIR.estimate];
    return draw(tag.w + 6, tag.h + 6, k, this.map.getPixelRatio(), (ctx, scale) => {
      ctx.scale(scale, scale);
      ctx.translate(3, 3);
      ctx.scale(big, big);
      const words = TAG_LINES.map((l, i): AirShape => ({ t: "text", x: TAG_PAD, y: l.baseline, w: 0, text: texts[i as 0 | 1], size: l.size, weight: l.weight, spacing: l.spacing, fill: inks[i]! }));
      paintAir(ctx, { shapes: [{ t: "rect", x: 0, y: 0, w, h: TAG_H, r: 6, fill: AIR.navy }, ...words] }, { scale: 1, fontFamily: family, logo: null });
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") ctx.roundRect(0, 0, w, TAG_H, 6);
      else ctx.rect(0, 0, w, TAG_H);
      ctx.setLineDash([13, 8]);
      ctx.lineWidth = 4;
      ctx.strokeStyle = AIR.estimate;
      ctx.stroke();
    });
  }
}
