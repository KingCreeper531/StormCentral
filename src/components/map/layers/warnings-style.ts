import type { Feature, FeatureCollection } from "geojson";
import type { ExpressionSpecification, LayerSpecification } from "maplibre-gl";
import type { WeatherAlert } from "@/lib/api/types";
import { casingFor } from "@/lib/map-mark-colors";
import { byDanger, isTornadoNow } from "@/lib/warning-advice";
import { thePainter } from "@/lib/zones/painter";

export const WARNINGS_SRC = "warnings";

/**
 * How a polygon is drawn. Official products have solid lines, since dashed means "not official" all over the app:
 * storm-based warnings bold in a white casing (dark around orange and yellow, which white would wash out);
 * zone/county products (watches, advisories, other countries' warnings) as a light wash with a thin edge; SPC/WPC
 * discussions and watch boxes as outlines with nothing inside; the spotter network's unofficial warnings dashed and
 * labelled "SPOTTER" so they can't be mistaken for the NWS's. "none": something else draws it (broadcast mode's own
 * marks), and only its clicks are taken here.
 */
type Look = "storm" | "area" | "outline" | "spotter" | "none";
const lookOf = (a: WeatherAlert, elsewhere?: ReadonlySet<string>): Look =>
  elsewhere?.has(a.event) && (a.source ?? "nws") === "nws" ? "none" : a.source === "spotter" ? "spotter" : a.category === "discussion" || (a.source === "spc" && a.area === false) ? "outline" : a.area ? "area" : "storm";
const LAYER_ORDER: Record<Look, number> = { area: 0, outline: 0, spotter: 1, storm: 2, none: 2 };
const SPOTTER_SHORT: Record<string, string> = {
  "Spotter Tornado Warning": "TOR",
  "Spotter Severe Thunderstorm Warning": "SVR",
  "Spotter Flash Flood Warning": "FFW",
  "Spotter Snow Squall Warning": "SQW",
  "Spotter Significant Weather Advisory": "SWA",
};

/** The polygons as the map's layers read them (warnings-style). */
export function warningFeatures(alerts: WeatherAlert[], elsewhere?: ReadonlySet<string>): FeatureCollection {
  const feature = (a: WeatherAlert, look = lookOf(a, elsewhere)): Feature => ({
    type: "Feature",
    geometry: a.geometry!,
    properties: {
      id: a.id,
      color: a.color,
      casing: casingFor(a.color),
      look,
      emergency: a.tags.some((t) => t.includes("EMERGENCY") || t === "PDS") ? 1 : 0,
      order: LAYER_ORDER[look] * 10_000 + (isTornadoNow(a) ? 1_000 : 0) + a.rank,
      label: look === "spotter" ? `SPOTTER ${SPOTTER_SHORT[a.event] ?? ""}`.trim() : "",
    },
  });
  // Areas under storm warnings, then low rank first, so the most dangerous polygons paint on top.
  const all = alerts
    .filter((a) => a.geometry)
    .map((a) => ({ a, look: lookOf(a, elsewhere) }))
    .sort((x, y) => LAYER_ORDER[x.look] - LAYER_ORDER[y.look] || byDanger(y.a, x.a));
  // One wash where areas overlap, and their borders once: drawn by zone as soon as the code for that is here.
  const painter = thePainter();
  const areas = painter ? painter.paint(all.filter((x) => x.look === "area").map((x) => x.a), (a) => feature(a, "area")).reverse() : [];
  return { type: "FeatureCollection", features: [...areas, ...all.filter((x) => !painter || x.look !== "area").map(({ a, look }) => feature(a, look))] };
}

const EMERGENCY: ExpressionSpecification = ["==", ["get", "emergency"], 1];
/** A width that grows from the far view, where warnings are small, to the near one, `extra` px more for the casing. */
const width = (extra: number): ExpressionSpecification => [
  "interpolate",
  ["linear"],
  ["zoom"],
  5,
  ["match", ["get", "look"], "storm", ["case", EMERGENCY, 3.2 + extra * 0.8, 2 + extra * 0.8], "outline", 1.8 + extra * 0.8, 1.1 + extra * 0.8],
  8,
  ["match", ["get", "look"], "storm", ["case", EMERGENCY, 4.8 + extra, 3.6 + extra], "outline", 2 + extra, 1.2 + extra],
];

/** What's more dangerous lies on top, whenever it came. */
const ORDER: ExpressionSpecification = ["get", "order"];
const ORDER_LINE = { "line-sort-key": ORDER };

/**
 * How strong the wash over an area is. Near enough to be inside one it would only tint the whole map: the border stays.
 */
const WASH: ExpressionSpecification = ["interpolate", ["linear"], ["zoom"], 10, 0.09, 12, 0];

/** Bottom to top. The looks are explained above; "held", "wash" and "edge" are an area's three parts (lib/zones/draw.ts). */
export const warningLayers = (font: string[]): LayerSpecification[] => [
  {
    id: "warn-wash",
    type: "fill",
    source: WARNINGS_SRC,
    filter: ["match", ["get", "look"], ["wash", "area"], true, false],
    layout: { "fill-sort-key": ORDER },
    // Neighbors' washes meet in one line: smoothed on its own, each would leave a pale seam there.
    paint: { "fill-color": ["get", "color"], "fill-opacity": WASH, "fill-antialias": false },
  },
  {
    id: "warn-fill",
    type: "fill",
    source: WARNINGS_SRC,
    // An area's other parts lie over it: a tap finds each alert once.
    filter: ["match", ["get", "look"], ["wash", "edge"], false, true],
    layout: { "fill-sort-key": ORDER },
    paint: { "fill-color": ["get", "color"], "fill-opacity": ["match", ["get", "look"], "storm", 0.1, "spotter", 0.08, 0] },
  },
  {
    id: "warn-casing",
    type: "line",
    source: WARNINGS_SRC,
    filter: ["==", ["get", "look"], "storm"],
    layout: { "line-join": "round", ...ORDER_LINE },
    paint: { "line-color": ["get", "casing"], "line-width": width(3), "line-opacity": 0.92 },
  },
  // The selected one: a light band in a dark edge around its line, on any map.
  {
    id: "warn-selected-edge",
    type: "line",
    source: WARNINGS_SRC,
    filter: ["==", ["get", "id"], ""],
    layout: { "line-join": "round", ...ORDER_LINE },
    paint: { "line-color": "#000000", "line-width": width(9), "line-opacity": 0.85 },
  },
  {
    id: "warn-selected",
    type: "line",
    source: WARNINGS_SRC,
    filter: ["==", ["get", "id"], ""],
    layout: { "line-join": "round", ...ORDER_LINE },
    paint: { "line-color": "#ffffff", "line-width": width(6) },
  },
  {
    id: "warn-line",
    type: "line",
    source: WARNINGS_SRC,
    filter: ["match", ["get", "look"], ["storm", "area", "edge", "outline"], true, false],
    layout: { "line-join": "round", ...ORDER_LINE },
    paint: { "line-color": ["get", "color"], "line-width": width(0), "line-opacity": ["match", ["get", "look"], ["area", "edge"], 0.85, 1] },
  },
  {
    id: "warn-spotter-casing",
    type: "line",
    source: WARNINGS_SRC,
    filter: ["==", ["get", "look"], "spotter"],
    layout: ORDER_LINE,
    paint: { "line-color": "#000", "line-width": 4.5, "line-opacity": 0.55 },
  },
  {
    id: "warn-spotter",
    type: "line",
    source: WARNINGS_SRC,
    filter: ["==", ["get", "look"], "spotter"],
    layout: ORDER_LINE,
    paint: { "line-color": ["get", "color"], "line-width": 2.6, "line-dasharray": [2, 1.2] },
  },
  {
    id: "warn-spotter-label",
    type: "symbol",
    source: WARNINGS_SRC,
    filter: ["==", ["get", "look"], "spotter"],
    layout: { "text-field": ["get", "label"], "text-font": font, "text-size": 11, "text-letter-spacing": 0.08, "text-allow-overlap": false },
    paint: { "text-color": "#fff", "text-halo-color": "#000", "text-halo-width": 1.5 },
  },
];
