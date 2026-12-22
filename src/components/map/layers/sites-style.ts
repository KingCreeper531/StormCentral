import type { LayerSpecification } from "maplibre-gl";
import type { MapLook, MarkColors } from "@/lib/map-mark-colors";
import { wordColors } from "@/lib/map-mark-colors";

export const SITES_SRC = "radar-sites";
export const SELECTED_SITE_ICON = "site-selected-ring";

/** Every site as a small ring with its name from zoom 5; the one in use larger and in bold colours. */
export const siteLayers = (font: string[]): LayerSpecification[] => [
  {
    id: "site-dot",
    type: "circle",
    source: SITES_SRC,
    paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 2.2, 8, 3.8], "circle-stroke-width": 1.6 },
  },
  {
    id: "site-label",
    type: "symbol",
    source: SITES_SRC,
    minzoom: 5,
    layout: { "text-field": ["get", "label"], "text-font": font, "text-size": 11, "text-offset": [0, 0.9], "text-anchor": "top" },
    paint: { "text-halo-width": 1.4 },
  },
  {
    id: "site-selected",
    type: "symbol",
    source: SITES_SRC,
    filter: ["==", ["get", "icao"], ""],
    layout: {
      "icon-image": SELECTED_SITE_ICON,
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
      "text-field": ["get", "label"],
      "text-font": font,
      "text-size": 12.5,
      "text-variable-anchor": ["left", "right", "top", "bottom"],
      "text-radial-offset": 0.85,
      "text-optional": true,
    },
    paint: { "text-halo-width": 1.8 },
  },
];

type Color = [layer: string, property: "circle-color" | "circle-stroke-color" | "text-color" | "text-halo-color", value: string];
/** The colours for a map and theme. The sites not in use stay quiet: the words' colour with the halo's inside. */
export function sitePaint(look: MapLook, c: MarkColors): Color[] {
  const { text, halo } = wordColors(look, c);
  return [
    ["site-dot", "circle-color", halo],
    ["site-dot", "circle-stroke-color", text],
    ["site-label", "text-color", text],
    ["site-label", "text-halo-color", halo],
    ["site-selected", "text-color", text],
    ["site-selected", "text-halo-color", halo],
  ];
}
