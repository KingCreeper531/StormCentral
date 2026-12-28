/** How NOAA's buoys look on the map. Its code comes with their switch. */
import type { Feature } from "geojson";
import type { LayerSpecification } from "maplibre-gl";
import type { Buoy } from "@/lib/feeds/buoys";
import { dot, BUOYS_SRC, BUOY_SELECTED_SRC } from "./marine-style";

export const buoyFeature = (b: Buoy): Feature => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [b.lon, b.lat] },
  // Missing heights stay out of the properties, so `typeof` tells them apart.
  properties: { id: b.id, ...(b.waveHeight != null && { wave: b.waveHeight }) },
});
/** One dot per station, biggest waves on top. */
export const buoyLayers = (): LayerSpecification[] => [{ ...dot("buoy-dot", BUOYS_SRC), layout: { "circle-sort-key": ["coalesce", ["get", "wave"], -1] } } as LayerSpecification];
/** The open station: its dot with a white ring just outside it. */
export const buoySelectedLayers = (): LayerSpecification[] => [
  {
    id: "buoy-selected-ring",
    type: "circle",
    source: BUOY_SELECTED_SRC,
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 8, 8, 11, 12, 13],
      "circle-color": "rgba(0,0,0,0)",
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 2.5,
    },
  },
  dot("buoy-selected-dot", BUOY_SELECTED_SRC),
];
