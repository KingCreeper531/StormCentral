import type { ExpressionSpecification, LayerSpecification } from "maplibre-gl";
import { WAVE_STOPS } from "@/lib/marine";

/** Map sources: every buoy, the open one on its own, and the wave forecast's direction arrows. */
export const BUOYS_SRC = "buoys";
export const BUOY_SELECTED_SRC = "buoy-selected";

/** A station without a wave sensor (coastal stations, most partners): grey. */
export const NO_WAVES_COLOR = "#9aa0a6";

/** Dot colour from the wave height scale (lib/marine), grey where the station measures no waves. */
const WAVE_COLOR = [
  "case",
  ["==", ["typeof", ["get", "wave"]], "number"],
  ["interpolate", ["linear"], ["get", "wave"], ...WAVE_STOPS.flat()],
  NO_WAVES_COLOR,
] as unknown as ExpressionSpecification;
/** Wave buoys are what this layer is about: they draw larger than stations without waves. */
const RADIUS: ExpressionSpecification = [
  "interpolate",
  ["linear"],
  ["zoom"],
  3,
  ["case", ["==", ["typeof", ["get", "wave"]], "number"], 4, 2.5],
  8,
  ["case", ["==", ["typeof", ["get", "wave"]], "number"], 7, 4.5],
  12,
  ["case", ["==", ["typeof", ["get", "wave"]], "number"], 9, 6],
];

export const dot = (id: string, source: string): LayerSpecification => ({
  id,
  type: "circle",
  source,
  paint: {
    "circle-radius": RADIUS,
    "circle-color": WAVE_COLOR,
    "circle-stroke-color": "rgba(0,0,0,0.8)",
    "circle-stroke-width": 1.25,
  },
});
