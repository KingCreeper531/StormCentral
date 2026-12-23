/**
 * How the on-air picture looks where people can choose (broadcast settings):
 * the colours, size, shape and wording of their own words and of the ticker.
 * A leading warning always keeps its own official colours (kinds.ts). One
 * layout reads it (layout.ts), so a clip looks like the screen it came from.
 */

export type LowerSize = "s" | "m" | "l";
export type TickerSpeed = "slow" | "normal" | "fast";
/** One warning at a time, or all of them running past. */
export type TickerMode = "one" | "scroll";
/** Where the box over the map sits: it moves off the storm by itself, or stays put. */
export type BoxPlace = "auto" | "bottom" | "top";
/** The station's plate in its own colour, or navy with a thin line of it. */
export type PlateStyle = "full" | "line";

export interface BroadcastLook {
  /** The lower third's title when no warning or scene is picked; empty = the place's name. */
  lowerTitle: string;
  /** Its second line then; empty = whether the place has warnings. */
  lowerSubtitle: string;
  /** The bar down its left edge; null = the station's colour. */
  lowerColor: string | null;
  lowerBg: string;
  /** The panel's opacity, 0.4 to 1. */
  lowerOpacity: number;
  lowerText: string;
  lowerSize: LowerSize;
  lowerSquare: boolean;
  /** Narrower, on the left, instead of the full width. */
  lowerCompact: boolean;
  boxAt: BoxPlace;
  plate: PlateStyle;
  tickerMode: TickerMode;
  /** Words before the warnings in the ticker; empty = none. */
  tickerLabel: string;
  /** The label's colour; null = the quiet blue of the picture's small words. */
  tickerLabelColor: string | null;
  tickerBg: string;
  tickerText: string;
  /** How long each warning stays, or how fast they run past. */
  tickerSpeed: TickerSpeed;
  tickerLarge: boolean;
  /** TOR, SVR and FFW in place of the warnings' names. */
  tickerCodes: boolean;
  /** A message of your own that takes its turn before the warnings (a website, "Stay safe"). */
  tickerMessage: string;
  /** The message shows while there are no warnings too. */
  tickerQuiet: boolean;
}

export const DEFAULT_LOOK: BroadcastLook = {
  lowerTitle: "",
  lowerSubtitle: "",
  lowerColor: null,
  lowerBg: "#12213c",
  lowerOpacity: 0.9,
  lowerText: "#ffffff",
  lowerSize: "m",
  lowerSquare: true,
  lowerCompact: false,
  boxAt: "auto",
  plate: "full",
  tickerMode: "one",
  tickerLabel: "",
  tickerLabelColor: null,
  tickerBg: "#12213c",
  tickerText: "#ffffff",
  tickerSpeed: "normal",
  tickerLarge: false,
  tickerCodes: false,
  tickerMessage: "",
  tickerQuiet: true,
};

/** The defaults until December 2026. A saved value equal to one of these was never chosen, only written down. */
const OLD_DEFAULTS: Partial<BroadcastLook> = { lowerBg: "#0e1424", lowerOpacity: 0.86, lowerText: "#f4f6fb", lowerSquare: false, tickerBg: "#050810", tickerText: "#e8ecf4", tickerCodes: true };

/** Whether a saved look is from before the picture was redrawn: the ticker had no way to choose how it runs then. */
export const isOldLook = (raw: unknown): boolean => !raw || typeof raw !== "object" || !("tickerMode" in raw);

/**
 * A look saved before the picture was redrawn, for the new one: what was never
 * chosen takes the new default, everything else stays. Whoever set the
 * ticker's speed keeps a ticker that runs.
 */
function fromOldLook(raw: object): object {
  const kept = Object.fromEntries(Object.entries(raw).filter(([k, v]) => v !== OLD_DEFAULTS[k as keyof BroadcastLook]));
  const { tickerSpeed } = kept as { tickerSpeed?: unknown };
  return { ...kept, tickerMode: tickerSpeed === "slow" || tickerSpeed === "fast" ? "scroll" : "one" };
}

/** Storm Central's own line under its name on air; shown in the app's language. */
export const DEFAULT_TAGLINE = "Radar and warnings";

export const LOWER_SIZES: readonly LowerSize[] = ["s", "m", "l"];
export const TICKER_SPEEDS: readonly TickerSpeed[] = ["slow", "normal", "fast"];
export const TICKER_MODES: readonly TickerMode[] = ["one", "scroll"];
export const BOX_PLACES: readonly BoxPlace[] = ["auto", "bottom", "top"];
export const PLATE_STYLES: readonly PlateStyle[] = ["full", "line"];

const HEX = /^#[0-9a-f]{6}$/i;
const text = (v: unknown, max: number, fallback: string) => (typeof v === "string" ? v.replace(/\s+/g, " ").trimStart().slice(0, max) : fallback);
const color = (v: unknown, fallback: string) => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : fallback);
const colorOrNull = (v: unknown, fallback: string | null) => (v === null ? null : typeof v === "string" && HEX.test(v) ? v.toLowerCase() : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
const oneOf = <T,>(v: unknown, all: readonly T[], fallback: T): T => (all.includes(v as T) ? (v as T) : fallback);

/** A saved look (this device's or a synced one), from before the redrawing too. */
export const savedLook = (raw: unknown): BroadcastLook => cleanLook(raw && typeof raw === "object" && isOldLook(raw) ? fromOldLook(raw) : raw);

/** A look from anything (saved state, a partial change), every field checked. */
export function cleanLook(raw: unknown, base: BroadcastLook = DEFAULT_LOOK): BroadcastLook {
  const p = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof BroadcastLook, unknown>>;
  return {
    lowerTitle: text(p.lowerTitle, 60, base.lowerTitle),
    lowerSubtitle: text(p.lowerSubtitle, 80, base.lowerSubtitle),
    lowerColor: colorOrNull(p.lowerColor, base.lowerColor),
    lowerBg: color(p.lowerBg, base.lowerBg),
    lowerOpacity: typeof p.lowerOpacity === "number" && Number.isFinite(p.lowerOpacity) ? Math.min(1, Math.max(0.4, p.lowerOpacity)) : base.lowerOpacity,
    lowerText: color(p.lowerText, base.lowerText),
    lowerSize: oneOf(p.lowerSize, LOWER_SIZES, base.lowerSize),
    lowerSquare: bool(p.lowerSquare, base.lowerSquare),
    lowerCompact: bool(p.lowerCompact, base.lowerCompact),
    boxAt: oneOf(p.boxAt, BOX_PLACES, base.boxAt),
    plate: oneOf(p.plate, PLATE_STYLES, base.plate),
    tickerMode: oneOf(p.tickerMode, TICKER_MODES, base.tickerMode),
    tickerLabel: text(p.tickerLabel, 24, base.tickerLabel),
    tickerLabelColor: colorOrNull(p.tickerLabelColor, base.tickerLabelColor),
    tickerBg: color(p.tickerBg, base.tickerBg),
    tickerText: color(p.tickerText, base.tickerText),
    tickerSpeed: oneOf(p.tickerSpeed, TICKER_SPEEDS, base.tickerSpeed),
    tickerLarge: bool(p.tickerLarge, base.tickerLarge),
    tickerCodes: bool(p.tickerCodes, base.tickerCodes),
    tickerMessage: text(p.tickerMessage, 140, base.tickerMessage),
    tickerQuiet: bool(p.tickerQuiet, base.tickerQuiet),
  };
}

/** Whether these fields are all as they come. */
export const isDefault = (look: BroadcastLook, keys: readonly (keyof BroadcastLook)[]) => keys.every((k) => look[k] === DEFAULT_LOOK[k]);

/** What gives the place and a person's own words a box of their own over the strip. */
export const OWN_BOX_KEYS = ["lowerTitle", "lowerSubtitle", "lowerColor", "lowerBg", "lowerOpacity", "lowerText", "lowerSize", "lowerSquare", "lowerCompact"] as const satisfies readonly (keyof BroadcastLook)[];
export const LOWER_KEYS = ["lowerTitle", "lowerSubtitle", "lowerColor", "lowerBg", "lowerOpacity", "lowerText", "lowerSize", "lowerSquare", "lowerCompact", "boxAt"] as const satisfies readonly (keyof BroadcastLook)[];
export const TICKER_KEYS = ["tickerMode", "tickerLabel", "tickerLabelColor", "tickerBg", "tickerText", "tickerSpeed", "tickerLarge", "tickerCodes", "tickerMessage", "tickerQuiet"] as const satisfies readonly (keyof BroadcastLook)[];

/** The lower third's scale for its size. */
export const lowerScale = (size: LowerSize) => ({ s: 0.82, m: 1, l: 1.22 })[size];

/** Seconds for one run of the ticker, from how much it says and the speed picked. */
export function tickerSeconds(chars: number, speed: TickerSpeed): number {
  const base = Math.max(30, Math.round(chars / 9));
  return Math.round(base * { slow: 1.6, normal: 1, fast: 0.6 }[speed]);
}

/** "#0e1424" at `alpha` as rgba(). */
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
