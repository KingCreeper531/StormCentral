/** What the colors one can pick are called (drawings, the map's style), to be translated: a screen reader would spell out the code. */
const NAMES: Record<string, string> = {
  "#ff3b3b": "red",
  "#ffd60a": "yellow",
  "#ffffff": "white",
  "#2dd4bf": "teal",
  "#c084fc": "purple",
  "#6b7280": "gray",
  "#facc15": "yellow",
  "#38bdf8": "light blue",
  "#f472b6": "pink",
  "#000000": "black",
  "#4b5563": "dark gray",
  "#9ca3af": "light gray",
  "#f97316": "orange",
  "#070b12": "black",
  "#0b1d33": "dark blue",
  "#1f3b57": "blue",
  "#9cc3e6": "light blue",
  "#d6e4f0": "pale blue",
  "#030406": "black",
  "#111827": "very dark gray",
  "#2a2f38": "dark gray",
  "#e5e7eb": "light gray",
  "#f3eee3": "cream",
};
/** One without a name keeps its code. */
export const colorName = (hex: string): string => NAMES[hex] ?? hex;
