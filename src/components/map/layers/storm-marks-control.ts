import { Marker, type GeoJSONSource, type Map as MlMap } from "maplibre-gl";
import type { Feature } from "geojson";
import type { LatLon, PolygonalGeometry } from "@/lib/geo";
import { placeLabels, sceneKey, type Insets, type LabelForm, type LabelScene, type LabelSpot, type Pt, type Rect, type Size } from "@/lib/map-labels";
import { kmPerPx, stormArrow, type StormArrow, type StormMark } from "@/lib/map-marks";
import type { MapLook, MarkColors } from "@/lib/map-mark-colors";
import { tvsBox, TVS_SHAPE, type TvsDetection } from "@/lib/tvs-marks";
import { mapAlive, SLOTS } from "../map-context";
import { isSmallMap, labelBox, labelRoot, leaderLine, nameBlockers } from "./mark-dom";
import { ensureArrowHead } from "./mark-images";
import { STORM_MARKS_SRC, stormMarkLayers, stormMarkPaint } from "./storm-marks-style";
import { tvsOnMap } from "./tvs-on-map";

export interface StormMarksInput {
  marks: readonly StormMark[];
  place: LatLon | null;
  now: number;
  area: PolygonalGeometry | null;
  padding: Partial<Insets>;
  avoid: readonly LatLon[];
  detections: readonly TvsDetection[];
  labels: boolean;
  colors: MarkColors;
  look: MapLook;
}

/** An arrow stops this far from the place, clear of its marker. */
const STOP_PX = 19;
const STOP_PX_SMALL = 15;
const SMALL_SCALE = 0.82;
/** The dot where a storm is now, its edge included; and from a triangle's middle to where the arrow comes out from under it. */
const NOW_R = 7.9;
const TRIANGLE_R = TVS_SHAPE.w / 2 + TVS_SHAPE.light;
/** Lines to a storm that starts with a triangle end just outside it. */
const TRIANGLE_GAP = 19;

/** A label on the map: a marker at the end of the arrow it leads to, and where the box stands from there. */
interface Shown {
  marker: Marker;
  /** What it says and how it looks: built again only when that changes. */
  key: string;
  at: LatLon;
  spot: LabelSpot;
  /** The box and the line's ends, in pixels from the marker's point. */
  box: Pt;
}

const rings = (area: PolygonalGeometry | null): number[][][] => (!area ? [] : area.type === "Polygon" ? area.coordinates.slice(0, 1) : area.coordinates.map((p) => p[0] ?? []));

/**
 * The storms' arrows (map layers) and their labels (elements riding along with the map). Everything is worked out
 * when the map comes to rest or the data changes, never while it moves, and only what changed is touched. React
 * hands it the data and takes it down (storm-marks-layer).
 */
export class StormMarksControl {
  private input: StormMarksInput | null = null;
  private readonly shown = new Map<string, Shown>();
  private readonly sizes = new Map<string, Size>();
  private readonly blockers: ReturnType<typeof nameBlockers>;
  private readonly watched = new Set<Element>();
  private readonly overlays: ResizeObserver;
  private frame = 0;
  private painted = "";
  /** What the arrows and the labels on the map were made from: asked again with the same, there's nothing to do. */
  private arrowsFrom = "";
  private labelsFrom = "";

  constructor(private readonly map: MlMap, colors: MarkColors) {
    ensureArrowHead(map, colors);
    map.addSource(STORM_MARKS_SRC, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    // On top of everything else the map draws, reports included; only the rotation triangles lie over them.
    for (const l of stormMarkLayers(colors)) map.addLayer(l, SLOTS.marks);
    this.painted = colors.frame + colors.ink;
    this.blockers = nameBlockers(map, "storm-mark-names");
    map.on("moveend", this.schedule);
    map.on("resize", this.schedule);
    document.fonts?.addEventListener("loadingdone", this.remeasure);
    this.overlays = new ResizeObserver(this.schedule);
  }

  update(input: StormMarksInput) {
    if (this.input && this.input.colors !== input.colors) this.sizes.clear();
    this.input = input;
    // The frame that's coming draws this too: put off by every piece of new data, a busy map would never get there.
    if (!this.frame) this.schedule();
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.overlays.disconnect();
    document.fonts?.removeEventListener("loadingdone", this.remeasure);
    const alive = mapAlive(this.map);
    for (const s of this.shown.values()) {
      if (alive) s.marker.remove();
      else s.marker.getElement().remove();
    }
    this.shown.clear();
    if (!alive) return;
    this.map.off("moveend", this.schedule);
    this.map.off("resize", this.schedule);
    this.blockers.remove();
    for (const l of stormMarkLayers(this.input?.colors ?? { frame: "", ink: "", dot: "" })) if (this.map.getLayer(l.id)) this.map.removeLayer(l.id);
    if (this.map.getSource(STORM_MARKS_SRC)) this.map.removeSource(STORM_MARKS_SRC);
  }

  /** Many reasons in one frame, one answer; after MapLibre has moved its markers, so they can be measured. */
  private readonly schedule = () => {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(this.draw);
  };
  private readonly remeasure = () => {
    this.sizes.clear();
    this.schedule();
  };

  private readonly draw = () => {
    this.frame = 0;
    const { map, input } = this;
    if (!input || !mapAlive(map)) return;
    const small = isSmallMap(map);
    const view = { kmPerPx: kmPerPx(map.getCenter().lat, map.getZoom()), place: input.place, stopPx: small ? STOP_PX_SMALL : STOP_PX };
    const arrows = new Map(input.marks.map((m) => [m.id, stormArrow(m, input.now, view)]));
    const triangles = tvsOnMap(map, input).map((s) => ({ x: s.at.x + s.off.x, y: s.at.y + s.off.y, box: tvsBox(s) }));
    this.drawArrows(input, arrows, triangles, small);
    // Labels wait for the map to come to rest; moveend asks again.
    if (!map.isMoving()) this.drawLabels(input, arrows, triangles, small);
  };

  private drawArrows(input: StormMarksInput, arrows: Map<string, StormArrow>, triangles: readonly Pt[], small: boolean) {
    const { map } = this;
    const { colors } = input;
    if (this.painted !== colors.frame + colors.ink) {
      this.painted = colors.frame + colors.ink;
      ensureArrowHead(map, colors);
      for (const [layer, property, value] of stormMarkPaint(colors)) if (map.getLayer(layer)) map.setPaintProperty(layer, property, value);
    }
    const size = small ? SMALL_SCALE : 1;
    const xy = (p: LatLon) => [p.lon, p.lat];
    const features: Feature[] = input.marks.flatMap((m) => {
      const a = arrows.get(m.id)!;
      const dot = map.project([a.dot.lon, a.dot.lat]);
      // Half under a triangle it would look like a second storm.
      const under = triangles.some((p) => Math.hypot(p.x - dot.x, p.y - dot.y) < TRIANGLE_R + NOW_R * size + 2);
      return [
        { type: "Feature", geometry: { type: "LineString", coordinates: [xy(a.tail), xy(a.dot), xy(a.head)] }, properties: { kind: "track" } },
        { type: "Feature", geometry: { type: "Point", coordinates: xy(a.head) }, properties: { kind: "head", heading: m.headingDeg, size } },
        ...(under ? [] : [{ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: xy(a.dot) }, properties: { kind: "now", size } }]),
      ];
    });
    const from = JSON.stringify(features);
    if (from === this.arrowsFrom) return;
    this.arrowsFrom = from;
    (map.getSource(STORM_MARKS_SRC) as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features });
  }

  private drawLabels(input: StormMarksInput, arrows: Map<string, StormArrow>, triangles: readonly (Pt & { box: Rect })[], small: boolean) {
    const { map } = this;
    const container = map.getContainer();
    const project = (p: LatLon): Pt => {
      const { x, y } = map.project([p.lon, p.lat]);
      return { x, y };
    };
    const { blocks, names } = this.measureOverlays(container);
    const at = input.place ? project(input.place) : null;
    const scene: LabelScene | null =
      input.labels && input.marks.length
        ? {
            width: container.clientWidth,
            height: container.clientHeight,
            padding: input.padding,
            blocks: [...blocks, ...names, ...triangles.map((p) => p.box)],
            area: rings(input.area).map((r) => r.map(([lon, lat]) => project({ lon: lon!, lat: lat! }))),
            marks: input.marks.map((m) => {
              const a = arrows.get(m.id)!;
              const sizes: Partial<Record<LabelForm, Size>> = { short: this.measure(m, "short", small, input), tag: this.measure(m, "tag", small, input) };
              if (!small) sizes.full = this.measure(m, "full", small, input);
              const tail = project(a.tail);
              const under = triangles.some((p) => Math.hypot(p.x - tail.x, p.y - tail.y) < TRIANGLE_R);
              return { id: m.id, tail, dot: project(a.dot), head: project(a.head), ...(under && { tailGap: TRIANGLE_GAP }), sizes };
            }),
            place: at ? { at, r: small ? 10 : 11 } : null,
            soft: input.avoid.map(project),
            prev: [...this.shown.values()].map(({ spot, at: from, box }) => {
              const p = project(from);
              return { ...spot, box: { ...spot.box, x: p.x + box.x, y: p.y + box.y }, leader: spot.leader && { from: p, to: p } };
            }),
          }
        : null;
    // Cards that opened and closed again, reports from elsewhere, a clock that ticked: often nothing here is different.
    const words = input.marks.flatMap((m) => [this.textKey(m, "full", small, input), this.textKey(m, "short", small, input)]);
    const key = scene ? [sceneKey(scene), ...words, input.colors.frame, input.colors.ink, map.getZoom(), ...map.getCenter().toArray()].join("\n") : "";
    if (key === this.labelsFrom) return;
    this.labelsFrom = key;
    const spots = scene ? placeLabels(scene) : [];

    const byId = new Map(spots.map((s) => [s.id, s]));
    for (const [id, s] of this.shown) {
      if (byId.has(id)) continue;
      s.marker.remove();
      this.shown.delete(id);
    }
    for (const m of input.marks) {
      const spot = byId.get(m.id);
      if (!spot) continue;
      const a = arrows.get(m.id)!;
      // Hangs from the end of the arrow it leads to; a tag from the storm itself.
      const ends = [a.tail, a.head].map((p) => ({ p, xy: project(p) }));
      const to = spot.leader?.to;
      const end = to ? ends.sort((x, y) => Math.hypot(x.xy.x - to.x, x.xy.y - to.y) - Math.hypot(y.xy.x - to.x, y.xy.y - to.y))[0]! : { p: a.dot, xy: project(a.dot) };
      this.show(m, spot, end.p, end.xy, small, input);
    }
    this.blockers.set(
      [...this.shown.values()].map(({ at: from, box, spot }) => ({ at: from, dx: box.x + spot.box.w / 2, dy: box.y + spot.box.h / 2, w: spot.box.w + 6, h: spot.box.h + 6 })),
    );
  }

  /** Puts a label where it was given a spot, touching only what's different from the one already there. */
  private show(m: StormMark, spot: LabelSpot, at: LatLon, from: Pt, small: boolean, input: StormMarksInput) {
    const key = `${this.textKey(m, spot.form, small, input)}|${input.colors.frame}${input.colors.ink}`;
    let s = this.shown.get(m.id);
    if (!s) {
      const marker = new Marker({ element: labelRoot() }).setLngLat([at.lon, at.lat]).addTo(this.map);
      s = { marker, key: "", at, spot, box: { x: 0, y: 0 } };
      this.shown.set(m.id, s);
    }
    const root = s.marker.getElement();
    if (s.at.lat !== at.lat || s.at.lon !== at.lon) s.marker.setLngLat([at.lon, at.lat]);
    const box = { x: Math.round(spot.box.x - from.x), y: Math.round(spot.box.y - from.y) };
    const rel = (p: Pt) => ({ x: p.x - from.x, y: p.y - from.y });
    // The line starts beside the box where it really stands, on whole pixels.
    const start = (p: Pt) => ({ x: p.x + box.x - spot.box.x, y: p.y + box.y - spot.box.y });
    const el = s.key === key ? (root.lastElementChild as HTMLElement) : labelBox(m, spot.form, { small, look: input.look, colors: input.colors }).el;
    el.style.left = `${box.x}px`;
    el.style.top = `${box.y}px`;
    root.replaceChildren(...(spot.leader ? [leaderLine(start(spot.leader.from), rel(spot.leader.to), input.look, input.colors)] : []), el);
    this.shown.set(m.id, { ...s, key, at, spot, box });
  }

  private textKey = (m: StormMark, form: LabelForm, small: boolean, input: StormMarksInput) => [form, small, input.look, m.kind, m.time, form === "full" ? m.lines.join("\n") : form === "short" ? m.short : ""].join("|");

  /** A label's size, laid out once per text and form in an unseen copy. */
  private measure(m: StormMark, form: LabelForm, small: boolean, input: StormMarksInput): Size {
    const key = this.textKey(m, form, small, input);
    const have = this.sizes.get(key);
    if (have) return have;
    const { el, signY } = labelBox(m, form, { small, look: input.look, colors: input.colors });
    el.style.visibility = "hidden";
    this.map.getContainer().append(el);
    const size = { w: Math.ceil(el.offsetWidth), h: Math.ceil(el.offsetHeight), signY };
    el.remove();
    // The clock changes the words every few minutes: an open map mustn't collect them forever.
    if (this.sizes.size > 60) this.sizes.clear();
    if (size.w) this.sizes.set(key, size);
    return size;
  }

  /** Where the cards and buttons over the map are, and the names of places, in the map's own pixels. */
  private measureOverlays(container: HTMLElement): { blocks: Rect[]; names: Rect[] } {
    const base = container.getBoundingClientRect();
    const rect = (el: Element): Rect | null => {
      const r = el.getBoundingClientRect();
      const box = { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height };
      const over = box.w > 0 && box.h > 0 && box.x < base.width && box.y < base.height && box.x + box.w > 0 && box.y + box.h > 0;
      return over ? box : null;
    };
    const cards = [...document.querySelectorAll("[data-map-overlay]"), ...container.querySelectorAll(".maplibregl-ctrl")];
    for (const el of cards) {
      if (this.watched.has(el)) continue;
      this.watched.add(el);
      this.overlays.observe(el);
    }
    for (const el of this.watched) {
      if (el.isConnected) continue;
      this.watched.delete(el);
      this.overlays.unobserve(el);
    }
    const found = (list: Iterable<Element>) => [...list].map(rect).filter((r) => r !== null);
    return { blocks: found(cards), names: found(container.querySelectorAll("[data-map-name]")) };
  }
}
