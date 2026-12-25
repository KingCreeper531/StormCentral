/** The names a radar product is saved by. By themselves: the settings check them on every page, and only the radar needs what is behind them (./products). */
export const FAMILY_IDS = ["reflectivity", "velocity", "srv", "cc", "zdr", "hc"] as const;
export type ProductFamily = (typeof FAMILY_IDS)[number];

export const TILTS = [
  { prefix: "N0", angle: 0.5 },
  { prefix: "NA", angle: 0.9 },
  { prefix: "N1", angle: 1.5 },
  { prefix: "NB", angle: 1.8 },
  { prefix: "N2", angle: 2.4 },
  { prefix: "N3", angle: 3.4 },
] as const;

export type TiltPrefix = (typeof TILTS)[number]["prefix"];
