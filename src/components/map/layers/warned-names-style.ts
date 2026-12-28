import type { FeatureCollection } from "geojson";
import type { ExpressionSpecification, LayerSpecification } from "maplibre-gl";
import type { Shown } from "@/lib/warned-towns";

export const WARNED_TOWNS_SRC = "warned-towns";

/** The largest first: where there isn't room for all names, theirs stand. A city whose middle is far outside has its name at the edge, without a dot: the city isn't there. */
export const townFeatures = (towns: readonly Shown[]): FeatureCollection => ({
  type: "FeatureCollection",
  features: towns.map((t, rank) => ({ type: "Feature", geometry: { type: "Point", coordinates: t.edge ? [t.edge.lon, t.edge.lat] : [t.lon, t.lat] }, properties: { name: t.label ?? t.name, rank, weight: t.weight, ...(t.edge && { edge: 1 }) } })),
});

/** By people: a village's name a little smaller than a city's (weight 90 is a thousand people, 150 a hundred thousand). */
const SIZE: ExpressionSpecification = ["interpolate", ["linear"], ["get", "weight"], 60, 11.5, 90, 12.5, 150, 14.5];

/** The places a name may take around its dot, so many ems away. */
const around = (r: number) => {
  const d = r * Math.SQRT1_2;
  return ["left", [r, 0], "right", [-r, 0], "bottom", [0, -r], "top", [0, r], "bottom-left", [d, -d], "bottom-right", [-d, -d], "top-left", [d, d], "top-right", [-d, d]];
};

/** A dot for every town, whatever the zoom, and its name beside it wherever there's room. A large city's may stand further off, clear of a report's icon on its dot: the biggest name must not be the one that goes. */
export const townLayers = (font: string[]): LayerSpecification[] => [
  {
    id: "warned-town-dots",
    type: "circle",
    source: WARNED_TOWNS_SRC,
    filter: ["!", ["has", "edge"]],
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
      "text-variable-anchor-offset": ["step", ["get", "weight"], ["literal", around(0.55)], 150, ["literal", [...around(0.55), ...around(2)]]],
      "text-justify": "auto",
      "text-padding": 1,
    },
    paint: { "text-halo-width": 1.8, "text-halo-blur": 0.2 },
  },
];
