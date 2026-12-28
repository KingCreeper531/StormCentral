/**
 * The living map's colors in each look of the map. Quiet on purpose: radar, warnings and names come first in all of them
 * (looks.test.ts holds the ground against the radar's faintest colors and the warnings' lines).
 */
import { GROUNDS } from "../map/style";
import type { PictureKind } from "./ground-layer";

export type Rgb = readonly [number, number, number];
type Four = readonly [number, number, number, number];

export interface Look {
  /** The pictures it's made of: the others aren't loaded. */
  parts: readonly PictureKind[];
  /** Names are those of the shader's own (ground-layer): u_dry, u_lush… */
  land: {
    /** Bare ground, and thick green. */
    dry: Rgb;
    lush: Rgb;
    /** A dusting of snow, and deep snow. */
    thin: Rgb;
    deep: Rgb;
    /** What soaked ground keeps of its color. */
    wetness: Rgb;
    /** How much slopes in the light and in the shade differ from flat land; the same on snow. */
    hills: Four;
    /** What the land keeps of its color at night. */
    dark: Rgb;
    /** The map's own land, and how much of it comes back under the radar. */
    plain: Four;
  };
  /** Night. Light looks have none: on them it's a gray veil that makes everything less clear. */
  light: {
    /** Added at night, and how much of the map stays. */
    shade: Four;
    /** The color of the cities, a cool white: amber is in both of the radar's palettes, and so is any brighter one (living.test). Last, how far small towns come up to large ones: 1 as the satellite saw them, less is more. */
    glow: Four;
    /** How much of the map stays under the brightest lights. */
    keeps: number;
    /** Close in: how much of the glow is left, how much of the map stays under it, and how much of the night gives way to the radar. */
    close: Rgb;
    dusk: Rgb;
    /** Added over deep sea, and how much of it goes. */
    sea: Four;
  } | null;
}

export type LookName = "dark" | "light" | "streets";

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as unknown as Rgb;

/** Snow and hills on a paper map: its land hardly darker than the map's own, which red-green weak eyes need to see light rain, and the snow a cool white, bluer where it's thin. */
const paper = (land: string, name: "light" | "streets"): Look => ({
  parts: ["home", "relief", "snow"],
  land: { dry: rgb(land), lush: rgb(land), thin: rgb("#f3f7fb"), deep: rgb("#f4f8fc"), wetness: [1, 1, 1], hills: [0.02, 0.11, 0, 0.17], dark: [1, 1, 1], plain: [...rgb(GROUNDS[name]), 0] },
  light: null,
});

export const LOOKS: Readonly<Record<LookName, Look>> = {
  dark: {
    parts: ["home", "relief", "snow", "lights", "green", "wet", "depth"],
    land: { dry: rgb("#211c17"), lush: rgb("#0f1d16"), thin: rgb("#4d5054"), deep: rgb("#7e7a80"), wetness: [0.62, 0.74, 0.95], hills: [0.9, 0.62, 0.02, 0.5], dark: [0.8, 0.81, 0.85], plain: [...rgb(GROUNDS.dark), 0.95] },
    light: { shade: [0, 0.004, 0.012, 0.72], glow: [0.38, 0.36, 0.41, 0.85], keeps: 0.2, close: [0.35, 0.8, 0], dusk: [0.05, 0.022, 0.012], sea: [0, 0.012, 0.03, 0.35] },
  },
  light: paper("#f3f4ef", "light"),
  streets: paper("#f8f4ec", "streets"),
};

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** The color of flat snow so deep (0 to 1, as in the picture), by day or at night: what the shader makes of it, for the key. */
export function snowColor(name: LookName, depth: number, night: number): string {
  const { land, light } = LOOKS[name];
  const k = smooth(0.3, 0.9, depth);
  const v = [0, 1, 2].map((i) => {
    const day = land.thin[i]! + (land.deep[i]! - land.thin[i]!) * k;
    if (!light) return day;
    return day * (1 + (land.dark[i]! - 1) * night) * (1 + (light.shade[3] - 1) * night) + light.shade[i]! * night;
  });
  return `rgb(${v.map((c) => Math.round(Math.min(1, c) * 255)).join(" ")})`;
}
