/**
 * What the radar's settings can be set to, by name and number. The settings are read on every page; how each choice is
 * drawn (./products, ./playback, ./snow, ../range-rings, which hand these on) comes with the maps.
 */

export type ProductFamily = "reflectivity" | "velocity" | "srv" | "cc" | "zdr" | "hc";
export const FAMILY_ORDER: ProductFamily[] = ["reflectivity", "velocity", "srv", "cc", "zdr", "hc"];

export const TILTS = [
  { prefix: "N0", angle: 0.5 },
  { prefix: "NA", angle: 0.9 },
  { prefix: "N1", angle: 1.5 },
  { prefix: "NB", angle: 1.8 },
  { prefix: "N2", angle: 2.4 },
  { prefix: "N3", angle: 3.4 },
] as const;
export type TiltPrefix = (typeof TILTS)[number]["prefix"];

export const SPEEDS = [0.5, 1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

/**
 * What the snow overlay shows: off, the chance of snow in WPC's Day 1, 2 or 3
 * (the 24 hours from about now, the 24 after, the 24 after that), or the depth now.
 */
export type SnowMap = "off" | "day1" | "day2" | "day3" | "depth";
export const SNOW_MAPS: readonly SnowMap[] = ["off", "day1", "day2", "day3", "depth"];
/** WPC's snowfall thresholds, inches. */
export type SnowThreshold = 4 | 8 | 12;
export const SNOW_THRESHOLDS: readonly SnowThreshold[] = [4, 8, 12];
export const isSnowMap = (v: unknown): v is SnowMap => (SNOW_MAPS as readonly unknown[]).includes(v);
export const isSnowThreshold = (v: unknown): v is SnowThreshold => (SNOW_THRESHOLDS as readonly unknown[]).includes(v);

/** Ring spacing choices, in the person's distance unit. */
export const RING_STEPS = [10, 25, 50] as const;
export type RingStep = (typeof RING_STEPS)[number];
export const DEFAULT_RING_STEP: RingStep = 25;
export const isRingStep = (v: unknown): v is RingStep => (RING_STEPS as readonly unknown[]).includes(v);
