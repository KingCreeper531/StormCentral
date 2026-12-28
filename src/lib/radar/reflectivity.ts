/**
 * The classic color scale of rain and the colour-blind safe one (NOAA's: noaa-dbz.ts). Apart from the other products'
 * scales (products.ts, pro/scales.ts): the workers that read radar pictures need only these.
 */
export interface LegendStop {
  value: number;
  color: string;
}

/** The classic NWS colors of IEM's Level-III pictures. */
export const CLASSIC_REFLECTIVITY: LegendStop[] = [
  { value: 5, color: "#04e9e7" },
  { value: 10, color: "#019ff4" },
  { value: 15, color: "#0300f4" },
  { value: 20, color: "#02fd02" },
  { value: 25, color: "#01c501" },
  { value: 30, color: "#008e00" },
  { value: 35, color: "#fdf802" },
  { value: 40, color: "#e5bc00" },
  { value: 45, color: "#fd9500" },
  { value: 50, color: "#fd0000" },
  { value: 55, color: "#d40000" },
  { value: 60, color: "#bc0000" },
  { value: 65, color: "#f800fd" },
  { value: 70, color: "#9854c6" },
  { value: 75, color: "#fdfdfd" },
];

/** The colour-blind safe scale (safe-colors.ts). Fainter than rain (drizzle, dust, birds): a grey, down to where NOAA's pictures end. */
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
