import type { LayerSpecification } from "maplibre-gl";
import { TILE_ZOOM } from "@/lib/map-reports";
import { TILE_RING, type TileShape } from "./mark-images";

/** Every report is in the source twice: as itself, for the far view, and in a tile that may stand for several. */
export const REPORT_SRC_KIND = { one: "one", tile: "tile" } as const;

/** Official reports from far away: small squares in the hazard's colour. */
export const reportSquares = (id: string, source: string): LayerSpecification => ({
  id,
  type: "symbol",
  source,
  maxzoom: TILE_ZOOM,
  filter: ["==", ["get", "kind"], REPORT_SRC_KIND.one],
  layout: {
    "icon-image": ["get", "icon"],
    "icon-size": ["interpolate", ["linear"], ["zoom"], 4, ["*", 0.75, ["get", "scale"]], 9, ["get", "scale"]],
    "symbol-sort-key": ["get", "z"],
    "icon-allow-overlap": true,
    "icon-ignore-placement": true,
  },
  paint: { "icon-opacity": ["get", "opacity"] },
});

/** Posts from far away: dots in the category's colour, with a ring that fades with their age. */
export const postDots = (source: string, fadeMin: number): LayerSpecification[] => [
  {
    id: "report-halo",
    type: "circle",
    source,
    maxzoom: TILE_ZOOM,
    filter: ["==", ["get", "kind"], REPORT_SRC_KIND.one],
    paint: {
      "circle-radius": ["+", 9, ["*", 1.5, ["get", "severity"]]],
      "circle-opacity": 0,
      "circle-stroke-color": ["get", "color"],
      "circle-stroke-width": 1.25,
      "circle-stroke-opacity": ["interpolate", ["linear"], ["get", "ageMin"], 0, 0.7, fadeMin, 0],
    },
  },
  {
    id: "report-dot",
    type: "circle",
    source,
    maxzoom: TILE_ZOOM,
    filter: ["==", ["get", "kind"], REPORT_SRC_KIND.one],
    paint: {
      "circle-radius": ["+", 4.5, ["get", "severity"]],
      "circle-color": ["get", "color"],
      "circle-stroke-color": ["case", [">", ["get", "verified"], 0], "#ffffff", "#000000"],
      "circle-stroke-width": 2,
      "circle-opacity": ["interpolate", ["linear"], ["get", "ageMin"], 0, 1, fadeMin, 0.45],
    },
  },
];

/** The tiles with their labels, and the ring around the selected one (under them, so the count stays readable). */
export function reportTileLayers(prefix: string, source: string, shape: TileShape, font: string[]): LayerSpecification[] {
  const none: ["==", ["get", string], string] = ["==", ["get", "id"], ""];
  const ring = { "icon-image": TILE_RING[shape], "icon-allow-overlap": true, "icon-ignore-placement": true };
  return [
    { id: `${prefix}-selected-far`, type: "symbol", source, maxzoom: TILE_ZOOM, filter: none, layout: { ...ring, "icon-size": 0.6 } },
    { id: `${prefix}-selected`, type: "symbol", source, minzoom: TILE_ZOOM, filter: none, layout: { ...ring, "icon-size": ["get", "scale"] } },
    {
      id: `${prefix}-tile`,
      type: "symbol",
      source,
      minzoom: TILE_ZOOM,
      filter: ["==", ["get", "kind"], REPORT_SRC_KIND.tile],
      layout: {
        "icon-image": ["get", "icon"],
        "icon-size": ["get", "scale"],
        "icon-allow-overlap": true,
        "symbol-sort-key": ["get", "z"],
        "text-field": ["step", ["zoom"], "", 8, ["coalesce", ["get", "label"], ""]],
        "text-font": font,
        "text-size": 12.5,
        // Beside the tile, on whichever side there's room; never on another mark.
        "text-variable-anchor": ["left", "right"],
        "text-radial-offset": 1.25,
        "text-optional": true,
      },
      paint: { "icon-opacity": ["get", "opacity"], "text-opacity": ["get", "opacity"], "text-halo-width": 1.8 },
    },
  ];
}
