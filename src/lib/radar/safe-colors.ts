/**
 * Reflectivity for people who see red and green alike: dark blue through teal
 * to a light yellow, lighter with every step, so strength reads by brightness
 * alone. Not Professional mode's Plasma: its orange at 50 dBZ is a severe
 * thunderstorm warning's (safe-colors.test works both out for red- and
 * green-blind eyes). This has no orange or red, so warnings stand out on it.
 *
 * What draws radar pictures in it is in recolor.ts.
 */
import { NOAA_COLORS, NOAA_FROM } from "./picture-colors";
import { safeColor } from "./reflectivity";
import { FAMILIES, type LegendStop, type ProductFamily } from "./products";

export { SAFE_REFLECTIVITY, safeColor } from "./reflectivity";

const hex = (rgb: readonly number[]) => `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
const SAFE_LEGEND: LegendStop[] = FAMILIES.reflectivity.legend.map(({ value }) => ({ value, color: hex(safeColor(value)) }));

/** NOAA's own softer colours, at the same values as the classic ones. */
const NOAA_LEGEND: LegendStop[] = FAMILIES.reflectivity.legend.map(({ value }) => ({ value, color: `#${NOAA_COLORS[(value - NOAA_FROM) / 5]}` }));

/** What reflectivity is painted in: NOAA's colours, the bright ones of the old archive, or the colour-blind safe ones. */
export type LegendColors = "noaa" | "classic" | "safe";

/** A product's legend, in the colours its pictures are in. Only reflectivity has more than one set. */
export const legendOf = (family: ProductFamily, colors: LegendColors): readonly LegendStop[] =>
  family !== "reflectivity" || colors === "classic" ? FAMILIES[family].legend : colors === "safe" ? SAFE_LEGEND : NOAA_LEGEND;
