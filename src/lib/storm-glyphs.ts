/** The signs of a storm's own marks, of the set in map-glyphs.ts: the first words have them too, on pages without a map. */
import type { StormMarkKind } from "./map-marks";

export const CLOUD = "M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242";

export const STORM_GLYPHS: Record<StormMarkKind, readonly string[]> = {
  // Turning the way storms do north of the equator.
  rotation: ["M14.9 12a2.9 2.9 0 1 1-5.8 0a2.9 2.9 0 1 1 5.8 0", "M14.9 12c.2 5.6-4.1 8.4-9.7 7.8", "M9.1 12c-.2-5.6 4.1-8.4 9.7-7.8"],
  hail: [CLOUD, "M16 14v2", "M8 14v2", "M16 20h.01", "M8 20h.01", "M12 16v2", "M12 22h.01"],
  wind: ["M12.8 19.6A2 2 0 1 0 14 16H2", "M17.5 8a2.5 2.5 0 1 1 2 4H2", "M9.8 4.4A2 2 0 1 1 11 8H2"],
  rain: [CLOUD, "M16 14v6", "M8 14v6", "M12 16v6"],
};
