// A file of its own: the map and its key need these before anybody turns the flood zones on, and the rest (./mask, ./squares-in-view) only then.

/** What each number of a mask means. */
export const ZONE = {
  /** FEMA has mapped it, and it isn't one of the others. */
  other: 0,
  /** A Special Flood Hazard Area: the zones that start with A and V. */
  high: 1,
  /** Zone X with a levee in its description. */
  levee: 2,
  /** Zone D, and anything else that isn't an answer. */
  unknown: 3,
  /** No digital map. */
  none: 4,
} as const;
export type Zone = (typeof ZONE)[keyof typeof ZONE];

/** How the patterns are colored: for the dark map, the light ones, or photographs of the ground. */
export type Look = "dark" | "light" | "photo";

/** Flood zones show from here. FEMA's server has none farther out either. */
export const FLOOD_MIN_ZOOM = 13;
