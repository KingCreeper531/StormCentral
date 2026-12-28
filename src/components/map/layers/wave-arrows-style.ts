/** How the wave forecast's direction arrows look on the map. */
import type { Feature } from "geojson";
import type { LayerSpecification } from "maplibre-gl";

export const WAVE_ARROWS_SRC = "wave-arrows";
/** The wave arrow image (drawn in wave-arrow-icon). */
export const WAVE_ARROW_ICON = "wave-arrow";
/** A grid cell's arrow, pointing where its waves are heading (the forecast gives where they come from). */
export const waveArrowFeature = (lon: number, lat: number, fromDeg: number): Feature => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [lon, lat] },
  properties: { toward: (fromDeg + 180) % 360 },
});
export const waveArrowLayers = (): LayerSpecification[] => [
  {
    id: "wave-arrows",
    type: "symbol",
    source: WAVE_ARROWS_SRC,
    layout: {
      "icon-image": WAVE_ARROW_ICON,
      "icon-rotate": ["get", "toward"],
      "icon-rotation-alignment": "map",
      "icon-size": ["interpolate", ["linear"], ["zoom"], 3, 0.7, 8, 1],
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
    },
    paint: { "icon-opacity": 0.85 },
  },
];
