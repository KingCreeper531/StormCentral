/**
 * How high the houses around the post are. People hold the water against them, and the page says that their heights are
 * Overture's: one our map's build guessed (`g`, ../own-map/trim) counts as not known here.
 */

/** A house of one floor and its roof: as high as one is drawn whose height isn't known (as "3D buildings" does), m. */
export const GUESSED_M = 5;

export const isKnown = (house: Record<string, unknown>): boolean => Number(house.h) > 0 && !house.g;

/** The same for the map: what stands there is as high as somebody knows, or GUESSED_M. */
export const KNOWN_HEIGHT = ["case", ["has", "g"], GUESSED_M, ["coalesce", ["get", "h"], GUESSED_M]];
