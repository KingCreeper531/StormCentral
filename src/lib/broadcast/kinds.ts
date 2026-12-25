/**
 * The colours of a warning on air, and colours that stay readable. A leading
 * warning always has its own official colour: tornado red (extreme wind too),
 * severe thunderstorm orange, flash flood green with dark letters, and
 * magenta for the few that are worse than a warning (tornado and flash flood
 * emergencies, particularly dangerous situations), which also say so in words.
 */
import type { WeatherAlert } from "../api/types";

export type AirKind = "tor" | "svr" | "ffw" | "emg";

export interface KindColors {
  /** The box. */
  slab: string;
  /** The row that says what to do. */
  action: string;
  /** The used-up part of the time bar. */
  spent: string;
  /** Letters on all three. */
  ink: string;
  /** The outline on the map, and the small squares. */
  line: string;
  /** What parts that outline from the radar's colours. */
  edge: string;
}

export const KINDS: Readonly<Record<AirKind, KindColors>> = {
  tor: { slab: "#c8102e", action: "#a50d26", spent: "#7c0719", ink: "#ffffff", line: "#d6102e", edge: "#ffffff" },
  svr: { slab: "#b84a00", action: "#963c00", spent: "#6b2b00", ink: "#ffffff", line: "#ff9a1f", edge: "#0b1526" },
  ffw: { slab: "#2fd27c", action: "#22b769", spent: "#128049", ink: "#06170e", line: "#2fd27c", edge: "#0b1526" },
  emg: { slab: "#a8107f", action: "#870c66", spent: "#5d0746", ink: "#ffffff", line: "#d619a6", edge: "#ffffff" },
};

/** Storm Central's own colours on air. */
export const AIR = {
  navy: "#12213c",
  plate: "#1d3055",
  line: "#2d4269",
  soft: "#c3cee1",
  /** Our own estimates, and nothing else. */
  estimate: "#fde047",
  dark: "#0b1526",
  sign: "#0b1220",
} as const;

type Tagged = Pick<WeatherAlert, "event" | "tags"> & Partial<Pick<WeatherAlert, "source">>;

/** An emergency, or a warning the NWS calls a particularly dangerous situation. */
export const isEmergency = (a: Pick<WeatherAlert, "tags">) => a.tags.some((t) => /EMERGENCY/.test(t) || t === "PDS");

/** Which of the four an alert is; null for any other kind (a watch, a winter storm warning). */
export function airKind(a: Tagged): AirKind | null {
  // Canada's have the color it gave them, which their name on air says too.
  if (a.source === "eccc") return null;
  if (isEmergency(a) && !/watch/i.test(a.event)) return "emg";
  switch (a.event) {
    case "Tornado Warning":
    case "Extreme Wind Warning":
      return "tor";
    case "Severe Thunderstorm Warning":
      return "svr";
    case "Flash Flood Warning":
      return "ffw";
    default:
      return null;
  }
}

// ── Readable colours ────────────────────────────────────────────────────────

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** White or near-black, whichever is easier to read on `fill`. */
export const inkOn = (fill: string) => (contrast("#ffffff", fill) >= contrast(AIR.sign, fill) ? "#ffffff" : AIR.sign);

/** `hex` with `share` of black in it. */
function darker(hex: string, share: number): string {
  return `#${channels(hex).map((v) => Math.round(v * 255 * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
}

/** The colours of a leading alert: its kind's, or for the other kinds the NWS's own map colour, made readable. */
export function airColors(a: Tagged & Pick<WeatherAlert, "color">): KindColors {
  const kind = airKind(a);
  if (kind) return KINDS[kind];
  const slab = /^#[0-9a-f]{6}$/i.test(a.color) ? a.color : AIR.plate;
  const ink = inkOn(slab);
  // The row below may only get darker as far as its letters stay readable.
  return { slab, action: ink === "#ffffff" ? darker(slab, 0.18) : darker(slab, 0.1), spent: darker(slab, 0.45), ink, line: slab, edge: ink === "#ffffff" ? "#ffffff" : AIR.dark };
}

/** The least contrast large letters on air may have. */
const MIN_CONTRAST = 4.5;
/** The colour someone chose for letters, or the readable one where theirs can't be read on that background. */
export const readable = (ink: string, fill: string) => (contrast(ink, fill) >= MIN_CONTRAST ? ink : inkOn(fill));

/** Strong reds and oranges, which on air mean a warning. */
export function looksLikeWarning(hex: string): boolean {
  const [r, g, b] = channels(hex);
  const max = Math.max(r, g, b);
  const spread = max - Math.min(r, g, b);
  if (spread < 0.25 || max !== r) return false;
  const hue = ((g - b) / spread + 6) % 6;
  return hue < 0.72 || hue > 5.6;
}

export interface Plate {
  fill: string;
  ink: string;
  /** A thin line of the station's colour along the plate's edge, when the plate itself doesn't have it. */
  mark: string | null;
}

/**
 * The station's plate in its own colour, with letters that can be read on it.
 * A colour that could pass for a warning is only ever a thin line; so is any
 * colour where the person asked for that.
 */
export function stationPlate(accent: string, style: "full" | "line" = "full"): Plate {
  const thin = style === "line" || looksLikeWarning(accent);
  if (!thin) return { fill: accent, ink: inkOn(accent), mark: null };
  return { fill: AIR.plate, ink: "#ffffff", mark: accent.toLowerCase() === AIR.plate ? null : accent };
}
