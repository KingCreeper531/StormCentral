import type { FeatureCollection } from "geojson";
import type { ExpressionSpecification, LayerSpecification } from "maplibre-gl";
import type { Candidate } from "@/lib/warned-towns";

export const WARNED_TOWNS_SRC = "warned-towns";

/** The largest first: where there isn't room for all names, theirs stand. */
export const townFeatures = (towns: readonly Candidate[]): FeatureCollection => ({
  type: "FeatureCollection",
  features: towns.map((t, rank) => ({ type: "Feature", geometry: { type: "Point", coordinates: [t.lon, t.lat] }, properties: { name: t.name, rank, weight: t.weight } })),
});

/** By people: a village's name a little smaller than a city's (weight 90 is a thousand people, 150 a hundred thousand). */
const SIZE: ExpressionSpecification = ["interpolate", ["linear"], ["get", "weight"], 60, 11.5, 90, 12.5, 150, 14.5];

/** A dot for every town, whatever the zoom, and its name beside it wherever there's room. */
export const townLayers = (font: string[]): LayerSpecification[] => [
  {
    id: "warned-town-dots",
    type: "circle",
    source: WARNED_TOWNS_SRC,
    paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 1.8, 9, 3.2, 12, 4], "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 6, 0.8, 9, 1.5], "circle-pitch-alignment": "map" },
  },
  {
    id: "warned-town-names",
    type: "symbol",
    source: WARNED_TOWNS_SRC,
    layout: {
      "symbol-sort-key": ["get", "rank"],
      "text-field": ["get", "name"],
      "text-font": font,
      "text-size": SIZE,
      "text-max-width": 8,
      "text-variable-anchor": ["left", "right", "bottom", "top", "bottom-left", "bottom-right", "top-left", "top-right"],
      "text-radial-offset": 0.55,
      "text-justify": "auto",
      "text-padding": 1,
    },
    paint: { "text-halo-width": 1.8, "text-halo-blur": 0.2 },
  },
];
