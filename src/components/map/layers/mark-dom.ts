import type { GeoJSONSource, Map as MlMap } from "maplibre-gl";
import type { LatLon } from "@/lib/geo";
import { GLYPHS, type GlyphId } from "@/lib/map-glyphs";
import type { StormMark, StormMarkKind } from "@/lib/map-marks";
import { wordColors, type MapLook, type MarkColors } from "@/lib/map-mark-colors";
import { mapAlive } from "../map-context";
import { ensureBlank } from "./mark-images";

/**
 * The words on the map: plain elements in MapLibre markers rather than map text, so they use the app's own font at
 * any weight, work when the basemap's font server doesn't, and ride along with the map without being laid out again.
 */

/** Maps narrower than this get the short labels and slightly smaller marks. */
export const SMALL_MAP = 600;
export const isSmallMap = (map: MlMap) => map.getContainer().clientWidth < SMALL_MAP;

/** Spread onto a card, button or bar lying over a map (`<div {...MAP_OVERLAY}>`): labels keep clear of it. */
export const MAP_OVERLAY = { "data-map-overlay": "" } as const;

/** An outline of `px` around words, from shadows: every browser draws these under the letters, never over them. */
export function halo(color: string, px = 2): string {
  const out: string[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 2 * Math.PI;
    out.push(`${(Math.cos(a) * px).toFixed(2)}px ${(Math.sin(a) * px).toFixed(2)}px 0 ${color}`);
  }
  // Fills the small gaps between letters.
  out.push(`0 0 ${px}px ${color}`, `0 0 ${px}px ${color}`);
  return out.join(",");
}

const SVG = "http://www.w3.org/2000/svg";
export function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

/** A sign from lib/map-glyphs in a round badge. */
function badge(id: GlyphId, size: number, fill: string, ink: string, edge: number): SVGSVGElement {
  const r = size / 2;
  const el = svg("svg", { width: size, height: size, viewBox: `${-r} ${-r} ${size} ${size}`, "aria-hidden": "true" });
  el.style.cssText = "display:block;flex:none";
  el.append(svg("circle", { r: r - edge / 2, fill, stroke: ink, "stroke-width": edge }));
  const g = svg("g", { transform: `scale(${(size * 0.62) / 24}) translate(-12 -12)`, fill: "none", stroke: ink, "stroke-width": 2.4, "stroke-linecap": "round", "stroke-linejoin": "round" });
  for (const d of GLYPHS[id]) g.append(svg("path", { d }));
  el.append(g);
  return el;
}

const KIND_GLYPH: Record<StormMarkKind, GlyphId> = { rotation: "rotation", hail: "hail", rain: "rain", wind: "wind" };

export type BoxForm = "full" | "short" | "tag";
/** Radius of a label's round sign, which a line from the side points at. */
const signSize = (form: BoxForm, small: boolean) => (form === "tag" ? 18 : small ? 22 : 26);

/** A storm's label: its sign, its time in bold and the lines that form has. On satellite, and always as a tag, on a solid chip. */
export function labelBox(m: Pick<StormMark, "kind" | "time" | "lines" | "short">, form: BoxForm, o: { small: boolean; look: MapLook; colors: MarkColors }): { el: HTMLElement; signY: number } {
  const chip = form === "tag" || o.look === "satellite";
  const words = chip ? { text: o.colors.ink, halo: o.colors.frame } : wordColors(o.look, o.colors);
  const sign = signSize(form, o.small);
  const pad = !chip ? [0, 0] : form === "tag" ? [3, 8] : [7, 10];

  const el = document.createElement("div");
  el.dataset.form = form;
  el.style.cssText = `position:absolute;display:flex;gap:${form === "tag" ? 5 : 8}px;width:max-content;font-family:var(--font-sans);font-variant-numeric:tabular-nums;white-space:nowrap;color:${words.text};padding:${pad[0]}px ${pad[1]}px`;
  if (chip) {
    el.style.background = o.colors.frame;
    el.style.borderRadius = form === "tag" ? "999px" : "10px";
    el.style.boxShadow = `0 0 0 1.5px ${o.colors.ink}`;
    if (form === "tag") el.style.paddingLeft = "3px";
  } else el.style.textShadow = halo(words.halo, 2.2);

  const text = document.createElement("div");
  const time = document.createElement("div");
  time.textContent = m.time;
  time.style.cssText = `font-size:${form === "tag" ? 13.5 : o.small ? 15.5 : 17}px;font-weight:700;line-height:${form === "tag" ? 18 : o.small ? 20 : 22}px`;
  text.append(time);
  for (const line of form === "full" ? m.lines : form === "short" && m.short ? [m.short] : []) {
    const d = document.createElement("div");
    d.textContent = line;
    d.style.cssText = `font-size:${o.small ? 13 : 13.5}px;font-weight:500;line-height:16px`;
    text.append(d);
  }
  el.append(badge(KIND_GLYPH[m.kind], sign, o.colors.frame, o.colors.ink, form === "tag" ? 0 : 1.6), text);
  return { el, signY: pad[0]! + sign / 2 };
}

/** The thin line from a label to its storm, in pixels from the marker's point. */
export function leaderLine(from: { x: number; y: number }, to: { x: number; y: number }, look: MapLook, colors: MarkColors): SVGSVGElement {
  const words = wordColors(look, colors);
  const el = svg("svg", { width: 1, height: 1 });
  el.style.cssText = "position:absolute;left:0;top:0;overflow:visible";
  const at = { x1: from.x, y1: from.y, x2: to.x, y2: to.y, "stroke-linecap": "round" };
  el.append(svg("line", { ...at, stroke: words.halo, "stroke-width": 4.5 }), svg("line", { ...at, stroke: words.text, "stroke-width": 1.5 }));
  return el;
}

/** The empty element a label hangs from: nothing to tap, nothing for screen readers (the column says the same in words). */
export function labelRoot(): HTMLElement {
  const el = document.createElement("div");
  el.setAttribute("role", "none");
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = "width:0;height:0;pointer-events:none";
  return el;
}

/** A box of words on the map: its middle, in pixels from a point that moves with the map. */
export interface Blocker {
  at: LatLon;
  dx: number;
  dy: number;
  w: number;
  h: number;
}
const STEP = 12;
let blockerCount = 0;
const roundUp = (n: number) => Math.max(STEP, Math.ceil(n / STEP) * STEP);

/**
 * Keeps the basemap's names from being written under our words: empty images of the same size in a map layer, which
 * MapLibre gives way to like any other label.
 */
export function nameBlockers(map: MlMap, name: string) {
  // Its own source each time: a map can hold more than one marker.
  const id = `${name}-${++blockerCount}`;
  map.addSource(id, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addLayer({
    id,
    type: "symbol",
    source: id,
    layout: { "icon-image": ["get", "icon"], "icon-offset": ["get", "offset"], "icon-allow-overlap": true, "icon-padding": 0 },
  });
  return {
    set(boxes: readonly Blocker[]) {
      if (!mapAlive(map)) return;
      (map.getSource(id) as GeoJSONSource | undefined)?.setData({
        type: "FeatureCollection",
        features: boxes.map((b) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: [b.at.lon, b.at.lat] },
          properties: { icon: ensureBlank(map, roundUp(b.w), roundUp(b.h)), offset: [Math.round(b.dx), Math.round(b.dy)] },
        })),
      });
    },
    remove() {
      if (!mapAlive(map)) return;
      if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(id)) map.removeSource(id);
    },
  };
}
