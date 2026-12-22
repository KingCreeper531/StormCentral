/**
 * The small drawings on the map's marks (storm labels, report tiles) and beside the same things in lists: SVG paths
 * on a 24 × 24 grid, stroked, never filled. One set for the canvas (map images) and for React, so the map and the
 * list always show the same sign. Most are lucide's (ISC); the rotation swirl and the funnel cloud are our own.
 */
export type GlyphId = "rotation" | "tornado" | "funnel" | "hail" | "wind" | "flood" | "rain" | "snow" | "other" | "eye" | "bolt" | "fog" | "camera" | "note";

const CLOUD = "M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242";
const WAVE = (y: number) => `M2 ${y}c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1`;

export const GLYPHS: Record<GlyphId, readonly string[]> = {
  // Turning the way storms do north of the equator.
  rotation: ["M14.9 12a2.9 2.9 0 1 1-5.8 0a2.9 2.9 0 1 1 5.8 0", "M14.9 12c.2 5.6-4.1 8.4-9.7 7.8", "M9.1 12c-.2-5.6 4.1-8.4 9.7-7.8"],
  // Reaches the ground: only where the report itself says tornado, landspout or waterspout.
  tornado: ["M21 4H3", "M18 8H6", "M19 12H9", "M16 16h-6", "M11 20H9"],
  // Hangs from the cloud and stops short of the ground.
  funnel: ["M2.5 9.5C2.5 6 5 4 8 4.2 9.3 2.4 11 1.8 13 2.2c2 .4 3.3 1.6 3.9 3.3 2.6-.1 4.6 1.6 4.6 4", "M4.5 9.5h15", "M8 9.5c.4 3.6 2.4 4.4 3.6 8", "M16 9.5c-.4 3.2-3 4.2-3 8"],
  hail: [CLOUD, "M16 14v2", "M8 14v2", "M16 20h.01", "M8 20h.01", "M12 16v2", "M12 22h.01"],
  wind: ["M12.8 19.6A2 2 0 1 0 14 16H2", "M17.5 8a2.5 2.5 0 1 1 2 4H2", "M9.8 4.4A2 2 0 1 1 11 8H2"],
  flood: [WAVE(6), WAVE(12), WAVE(18)],
  rain: [CLOUD, "M16 14v6", "M8 14v6", "M12 16v6"],
  snow: ["m10 20-1.25-2.5L6 18", "M10 4 8.75 6.5 6 6", "m14 20 1.25-2.5L18 18", "m14 4 1.25 2.5L18 6", "m17 21-3-6h-4", "m17 3-3 6 1.5 3", "M2 12h6.5L10 9", "m20 10-1.5 2 1.5 2", "M22 12h-6.5L14 15", "m4 10 1.5 2L4 14", "m7 21 3-6-1.5-3", "m7 3 3 6h4"],
  other: ["M12 5v8", "M12 18.5h.01"],
  eye: ["M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0", "M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0"],
  bolt: ["M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"],
  fog: [CLOUD, "M16 17H7", "M17 21H9"],
  camera: ["M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z", "M15 13a3 3 0 1 1-6 0a3 3 0 1 1 6 0"],
  note: ["M6 6h12", "M6 12h12", "M6 18h7"],
};
