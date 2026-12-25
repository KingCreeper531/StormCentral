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
import { FAMILIES, type LegendStop, type ProductFamily } from "./products";

/** Fainter than rain (drizzle, dust, birds): a grey, down to where NOAA's pictures end. */
export const SAFE_REFLECTIVITY: readonly LegendStop[] = [
  { value: -30, color: "#55566a" },
  { value: 4, color: "#4a4c74" },
  { value: 5, color: "#2b2f86" },
  { value: 20, color: "#2352b0" },
  { value: 30, color: "#1f7fc4" },
  { value: 40, color: "#35b0c8" },
  { value: 50, color: "#93dcc6" },
  { value: 60, color: "#e3f6a8" },
  { value: 70, color: "#fff566" },
];

const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);

/** The colour at a value, as red, green and blue; the ends go on past the scale. */
export function safeColor(dbz: number): [number, number, number] {
  const s = SAFE_REFLECTIVITY;
  let i = 0;
  while (i < s.length - 2 && dbz > s[i + 1]!.value) i++;
  const [a, b] = [s[i]!, s[i + 1]!];
  const k = Math.min(1, Math.max(0, (dbz - a.value) / (b.value - a.value)));
  return [0, 1, 2].map((c) => Math.round(channel(a.color, c) + k * (channel(b.color, c) - channel(a.color, c)))) as [number, number, number];
}

const hex = (rgb: readonly number[]) => `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
const SAFE_LEGEND: LegendStop[] = FAMILIES.reflectivity.legend.map(({ value }) => ({ value, color: hex(safeColor(value)) }));

/** NOAA's own softer colours, at the same values as the classic ones. */
const NOAA_LEGEND: LegendStop[] = FAMILIES.reflectivity.legend.map(({ value }) => ({ value, color: `#${NOAA_COLORS[(value - NOAA_FROM) / 5]}` }));

/** What reflectivity is painted in: NOAA's colours, the bright ones of the old archive, or the colour-blind safe ones. */
export type LegendColors = "noaa" | "classic" | "safe";

/** A product's legend, in the colours its pictures are in. Only reflectivity has more than one set. */
export const legendOf = (family: ProductFamily, colors: LegendColors): readonly LegendStop[] =>
  family !== "reflectivity" || colors === "classic" ? FAMILIES[family].legend : colors === "safe" ? SAFE_LEGEND : NOAA_LEGEND;
