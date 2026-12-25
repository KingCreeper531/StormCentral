/**
 * Intensity colours, chosen to read on the near-black basemap: depressions
 * blue, storms teal, Saffir-Simpson categories 1–5 yellow → red → magenta.
 * Post-tropical, remnant lows and disturbances are grey.
 */
const INTENSITY_COLORS: Record<string, string> = {
  TD: "#5aa9ff",
  SD: "#5aa9ff",
  DB: "#9aa0a8",
  TS: "#2fc7a5",
  SS: "#2fc7a5",
  H1: "#f2d43d",
  H2: "#f7a234",
  H3: "#f2652d",
  H4: "#e8304d",
  H5: "#e04fd0",
  TY: "#f7a234",
  STY: "#e8304d",
};
const OTHER_COLOR = "#9aa0a8";

export const intensityColor = (label: string | null | undefined) => (label && INTENSITY_COLORS[label]) || OTHER_COLOR;
