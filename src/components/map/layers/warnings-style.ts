import type { ExpressionSpecification, LayerSpecification } from "maplibre-gl";

export const WARNINGS_SRC = "warnings";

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

/** Bottom to top. The looks are explained in warnings-layer. */
export const warningLayers = (font: string[]): LayerSpecification[] => [
  {
    id: "warn-fill",
    type: "fill",
    source: WARNINGS_SRC,
    paint: { "fill-color": ["get", "color"], "fill-opacity": ["match", ["get", "look"], "storm", 0.1, "area", 0.09, "spotter", 0.08, 0] },
  },
  {
    id: "warn-casing",
    type: "line",
    source: WARNINGS_SRC,
    filter: ["==", ["get", "look"], "storm"],
    layout: { "line-join": "round" },
    paint: { "line-color": ["get", "casing"], "line-width": width(3), "line-opacity": 0.92 },
  },
  // The selected one: a light band in a dark edge around its line, on any map.
  {
    id: "warn-selected-edge",
    type: "line",
    source: WARNINGS_SRC,
    filter: ["==", ["get", "id"], ""],
    layout: { "line-join": "round" },
    paint: { "line-color": "#000000", "line-width": width(9), "line-opacity": 0.85 },
  },
  {
    id: "warn-selected",
    type: "line",
    source: WARNINGS_SRC,
    filter: ["==", ["get", "id"], ""],
    layout: { "line-join": "round" },
    paint: { "line-color": "#ffffff", "line-width": width(6) },
  },
  {
    id: "warn-line",
    type: "line",
    source: WARNINGS_SRC,
    filter: ["match", ["get", "look"], ["storm", "area", "outline"], true, false],
    layout: { "line-join": "round" },
    paint: { "line-color": ["get", "color"], "line-width": width(0), "line-opacity": ["match", ["get", "look"], "area", 0.85, 1] },
  },
  {
    id: "warn-spotter-casing",
    type: "line",
    source: WARNINGS_SRC,
    filter: ["==", ["get", "look"], "spotter"],
    paint: { "line-color": "#000", "line-width": 4.5, "line-opacity": 0.55 },
  },
  {
    id: "warn-spotter",
    type: "line",
    source: WARNINGS_SRC,
    filter: ["==", ["get", "look"], "spotter"],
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
