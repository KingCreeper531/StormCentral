/**
 * The colours of what's drawn on the map (storm arrows, labels, report tiles, the place marker). They come from the
 * theme's frame tokens, so every theme's marks are its own: `frame` is dark and `frame-ink` light in all of them,
 * and the two are checked against each other wherever the frame is. Map images are painted on a canvas, which can't
 * read tokens, so the numbers are read from the page once per theme (components/map/layers/use-mark-colors).
 */
export interface MarkColors {
  /** Dark: casings, tiles, words on a light map. */
  frame: string;
  /** Light: dashes, signs on tiles, words on a dark map. */
  ink: string;
  /** The place marker's centre. */
  dot: string;
}

/** What the basemap under a mark is like: which of the two colours its words take. */
export type MapLook = "light" | "dark" | "satellite";
export const mapLook = (m: { dark: boolean; satellite: boolean }): MapLook => (m.satellite ? "satellite" : m.dark ? "dark" : "light");

/** Words straight on the map: dark with a light halo on a light map, the other way round on a dark one and on satellite. */
export const wordColors = (look: MapLook, c: MarkColors) => (look === "light" ? { text: c.frame, halo: c.ink } : { text: c.ink, halo: c.frame });

/** The built-in frame, for where there's no page to read it from. */
export const BUILT_IN_MARKS: MarkColors = { frame: "#12213c", ink: "#ffffff", dot: "#2563d4" };

export type Rgb = readonly [number, number, number];

/** A computed CSS colour as sRGB 0–255: "#rgb", "#rrggbb", "rgb(…)" and the "color(srgb …)" that color-mix() computes to. */
export function parseColor(css: string): Rgb | null {
  const s = css.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,8})$/.exec(s)?.[1];
  if (hex && [3, 4, 6, 8].includes(hex.length)) {
    const full = hex.length < 6 ? [...hex].map((c) => c + c).join("") : hex;
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as unknown as Rgb;
  }
  const fn = /^(rgba?|color)\(([^)]*)\)$/.exec(s);
  if (!fn) return null;
  let parts = fn[2]!.split(/[\s,/]+/).filter(Boolean);
  let scale = 1;
  if (fn[1] === "color") {
    if (parts[0] !== "srgb") return null;
    parts = parts.slice(1);
    scale = 255;
  }
  const rgb = parts.slice(0, 3).map((p) => (p.endsWith("%") ? (parseFloat(p) / 100) * 255 : parseFloat(p) * scale));
  return rgb.length === 3 && rgb.every(Number.isFinite) ? (rgb.map((v) => Math.min(255, Math.max(0, v))) as unknown as Rgb) : null;
}

export const toHex = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

function luminance(c: Rgb): number {
  const [r, g, b] = c.map((v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  }) as unknown as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast between two colours, 1–21 (1 when either can't be read). */
export function contrast(a: string, b: string): number {
  const x = parseColor(a);
  const y = parseColor(b);
  if (!x || !y) return 1;
  const [hi, lo] = [luminance(x), luminance(y)].sort((m, n) => n - m) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const mix = (a: Rgb, b: Rgb, k: number): Rgb => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * k) as unknown as Rgb;

/** Marks need 3:1 on what they sit on. */
const MARK_CONTRAST = 3;

/**
 * The place marker's centre: the theme's accent, darkened towards the frame only as far as it takes to stand out on
 * the marker's light disc (dark themes have pale accents).
 */
export function placeDot(accent: string, ink: string, frame: string): string {
  const a = parseColor(accent);
  const f = parseColor(frame);
  if (!a || !f) return frame;
  for (let k = 0; k <= 1; k += 0.1) {
    const c = toHex(mix(a, f, k));
    if (contrast(c, ink) >= MARK_CONTRAST) return c;
  }
  return frame;
}

/** From the page's computed colours. A token that isn't there falls back to the built-in frame, and so do both when they can't be told apart. */
export function markColors(read: { frame?: string; ink?: string; accent?: string }): MarkColors {
  const pick = (css: string | undefined, fallback: string) => {
    const c = css ? parseColor(css) : null;
    return c ? toHex(c) : fallback;
  };
  const frame = pick(read.frame, BUILT_IN_MARKS.frame);
  const ink = pick(read.ink, BUILT_IN_MARKS.ink);
  if (contrast(frame, ink) < MARK_CONTRAST) return BUILT_IN_MARKS;
  return { frame, ink, dot: placeDot(pick(read.accent, BUILT_IN_MARKS.dot), ink, frame) };
}

/**
 * The line around a hazard polygon: white where the hazard's own colour stands out from white (red, dark red, dark
 * green), else dark (yellow, orange, pale colours). Either way the outline reads over radar of any colour and on
 * light, dark and satellite maps.
 */
export const casingFor = (color: string): string => (contrast(color, "#ffffff") >= MARK_CONTRAST ? "#ffffff" : "#000000");

/** The light map's land, or a little darker. */
const LIGHT_LAND = "#f5f5f2";
/**
 * An order's line (to leave, to stay inside) and its edging. The hazard's color, darker where it's too pale for a light
 * map; and a dark edging, which a line that's as good as black (the purple of a nuclear plant) has in white.
 */
export function orderLine(color: string): { line: string; casing: string } {
  const c = parseColor(color);
  let line = color;
  for (let k = 0.05; c && contrast(line, LIGHT_LAND) < MARK_CONTRAST && k < 1; k += 0.05) line = toHex(mix(c, [0, 0, 0], k));
  return { line, casing: contrast(line, "#000000") < MARK_CONTRAST ? "#ffffff" : "#000000" };
}
