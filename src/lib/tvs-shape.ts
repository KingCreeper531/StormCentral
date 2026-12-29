/**
 * How the triangle of a detected rotation looks and what a key calls it, without where it goes on a map (tvs-marks):
 * Daily's list of storms shows it, and starts without a map.
 */
import type { Pt } from "./map-labels";

export type TvsKind = "TVS" | "ETVS";

/** In a key: what each triangle on the map is. */
export const TVS_KEY: Record<TvsKind, string> = {
  TVS: "Triangle: rotation the radar detected (TVS). Not a warning",
  ETVS: "Open triangle: the rotation is higher up in the storm (ETVS)",
};

/** The usual colour for it, apart from the red of a tornado warning. The dark and the light line around it do the rest on a pink hail core. */
export const TVS_PINK = "#ff2dd4";
/** One where NOAA's ProbSevere sees nothing (lib/tvs-rule): smaller and paler, still filled. Its image, and so what a finger hits, stays as large. */
export const TVS_PALE = "#ff9be9";
export const TVS_SMALL = 0.7;
/** The triangle in the marks' own pixels: its size, and how far the two lines reach out around it. */
export const TVS_SHAPE = { w: 20, h: 17.5, dark: 2.7, light: 4.3, ring: 3.2 } as const;
/** The triangle's corners around its middle: left, right, and the tip below. */
export const triangle = (w: number = TVS_SHAPE.w, h: number = TVS_SHAPE.h): readonly [Pt, Pt, Pt] => [
  { x: -w / 2, y: -h / 3 },
  { x: w / 2, y: -h / 3 },
  { x: 0, y: (2 * h) / 3 },
];
