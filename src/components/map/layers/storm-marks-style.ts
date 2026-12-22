import type { ExpressionSpecification, LayerSpecification } from "maplibre-gl";
import type { MarkColors } from "@/lib/map-mark-colors";
import { HEAD_ICON } from "./mark-images";

export const STORM_MARKS_SRC = "storm-marks";

const kind = (k: string): ExpressionSpecification => ["==", ["get", "kind"], k];
const CASING = 7;
const DASHES = 3;

/**
 * A storm's arrow, bottom to top: the dark casing, the light dashes (dashed: our estimate), the head that points
 * where it goes, and the dot where it is now.
 */
export const stormMarkLayers = (c: MarkColors): LayerSpecification[] => [
  {
    id: "storm-mark-casing",
    type: "line",
    source: STORM_MARKS_SRC,
    filter: kind("track"),
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": c.frame, "line-width": CASING },
  },
  {
    id: "storm-mark-dashes",
    type: "line",
    source: STORM_MARKS_SRC,
    filter: kind("track"),
    // In line widths: 7 px on, 5 px off.
    paint: { "line-color": c.ink, "line-width": DASHES, "line-dasharray": [7 / DASHES, 5 / DASHES] },
  },
  {
    id: "storm-mark-head",
    type: "symbol",
    source: STORM_MARKS_SRC,
    filter: kind("head"),
    layout: {
      "icon-image": HEAD_ICON,
      "icon-size": ["get", "size"],
      "icon-rotate": ["get", "heading"],
      "icon-rotation-alignment": "map",
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
    },
  },
  {
    id: "storm-mark-now",
    type: "circle",
    source: STORM_MARKS_SRC,
    filter: kind("now"),
    paint: { "circle-radius": ["*", 5.5, ["get", "size"]], "circle-color": c.ink, "circle-stroke-color": c.frame, "circle-stroke-width": 2.4 },
  },
];

/** The same layers in another theme's colours, without adding them again. */
export const stormMarkPaint = (c: MarkColors): [layer: string, property: "line-color" | "circle-color" | "circle-stroke-color", value: string][] => [
  ["storm-mark-casing", "line-color", c.frame],
  ["storm-mark-dashes", "line-color", c.ink],
  ["storm-mark-now", "circle-color", c.ink],
  ["storm-mark-now", "circle-stroke-color", c.frame],
];
