import type { FloodCategory } from "./feeds/flood-gauges";

/** The edges of a river on the living map. */
export const RIVER_BANKS = "#2f7fe0";
/** NWS hydrograph colours for each flood category (data colouring, not text). */
export const FLOOD_COLOR: Record<FloodCategory, string> = { none: "#2fb344", action: "#f5d90a", minor: "#ff9900", moderate: "#ff2a2a", major: "#cc33ff" };
export const FLOOD_LABEL: Record<FloodCategory, string> = { none: "Normal", action: "Near flood stage", minor: "Minor flooding", moderate: "Moderate flooding", major: "Major flooding" };
