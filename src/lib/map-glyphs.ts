/**
 * The small drawings on the map's marks (storm labels, report tiles) and beside the same things in lists: SVG paths
 * on a 24 × 24 grid, stroked, never filled. One set for the canvas (map images) and for React, so the map and the
 * list always show the same sign. Most are lucide's (ISC); the rotation swirl and the funnel cloud are our own.
 */
import { CLOUD, STORM_GLYPHS } from "./storm-glyphs";

export type GlyphId = "rotation" | "tornado" | "funnel" | "hail" | "wind" | "flood" | "rain" | "snow" | "other" | "eye" | "bolt" | "fog" | "camera" | "note";

const WAVE = (y: number) => `M2 ${y}c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1`;

export const GLYPHS: Record<GlyphId, readonly string[]> = {
  ...STORM_GLYPHS,
  // Reaches the ground: only where the report itself says tornado, landspout or waterspout.
  tornado: ["M21 4H3", "M18 8H6", "M19 12H9", "M16 16h-6", "M11 20H9"],
  // An open cone under the cloud, ending above a line for the ground: never to be taken for the tornado's.
  funnel: ["M3 3.5h18", "M6.5 3.5c.6 4.6 3.6 6 4 10.5", "M17.5 3.5c-1 4.4-5.4 5.4-7 10.5", "M4 21h16"],
  flood: [WAVE(6), WAVE(12), WAVE(18)],
  snow: ["m10 20-1.25-2.5L6 18", "M10 4 8.75 6.5 6 6", "m14 20 1.25-2.5L18 18", "m14 4 1.25 2.5L18 6", "m17 21-3-6h-4", "m17 3-3 6 1.5 3", "M2 12h6.5L10 9", "m20 10-1.5 2 1.5 2", "M22 12h-6.5L14 15", "m4 10 1.5 2L4 14", "m7 21 3-6-1.5-3", "m7 3 3 6h4"],
  other: ["M12 5v8", "M12 18.5h.01"],
  eye: ["M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0", "M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0"],
  bolt: ["M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"],
  fog: [CLOUD, "M16 17H7", "M17 21H9"],
  camera: ["M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z", "M15 13a3 3 0 1 1-6 0a3 3 0 1 1 6 0"],
  note: ["M6 6h12", "M6 12h12", "M6 18h7"],
};
