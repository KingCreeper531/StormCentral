import { NOAA_COLORS, NOAA_FROM } from "./picture-colors";
import type { LegendStop } from "./reflectivity";

/** A stop for every dBZ, of colours 5 dBZ apart. */
function everyDbz(colors: readonly string[], from: number): LegendStop[] {
  const c = colors.map((x) => parseInt(x, 16));
  return Array.from({ length: (c.length - 1) * 5 + 1 }, (_, i) => {
    const [a, b] = [c[Math.floor(i / 5)]!, c[Math.ceil(i / 5)]!];
    const mix = (shift: number) => Math.round((((a >> shift) & 255) * (5 - (i % 5)) + ((b >> shift) & 255) * (i % 5)) / 5) << shift;
    return { value: from + i, color: `#${(mix(16) | mix(8) | mix(0)).toString(16).padStart(6, "0")}` };
  });
}

/** NOAA's own colors (pro/scales.ts says where they're from). */
export const NOAA_DBZ: LegendStop[] = everyDbz(NOAA_COLORS, NOAA_FROM);
