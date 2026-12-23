/**
 * What a radar layer is: a name and rules that each give the gates where
 * they're true a color (docs/STORMY.md, "Radar layers"). The kept form is the
 * Stormy code; `LayerRules` is the same thing as sliders and pickers show it,
 * for the layers simple enough for that (code.ts and tree.ts turn one into the other).
 *
 * The page loads this file, so the compiler stays out of it.
 */
import type { CutPart } from "../nexrad/protocol";
import type { Sweep } from "../nexrad/sweep";

/** What a scan has to bring for a layer to read it. */
export type Part = CutPart;

interface Read {
  /** The unit it comes in; "number" for one without. */
  unit: string;
  /** The parts of the scan it's worked out from. */
  needs: readonly Part[];
  /** Goes both ways (wind to and from the radar), so "how strong, either way" makes sense. */
  signed?: true;
  /** The storm's own motion has to be known. */
  motion?: true;
  /** A place has to be set. */
  place?: true;
  /** It isn't about the storm, so the scan before has the same. */
  fixed?: true;
  /** The other units a slider can offer. */
  units?: readonly string[];
  /** A slider's ends and step, in `unit`. */
  range: readonly [from: number, to: number, step: number];
}

const SPEED = ["kt", "mph", "kmh", "mps"] as const;
const FAR = ["km", "mi", "nmi"] as const;

export const READS = {
  rain: { unit: "dBZ", needs: ["REF"], range: [-10, 80, 1] },
  wind: { unit: "kt", needs: ["VEL"], signed: true, units: SPEED, range: [-150, 150, 1] },
  storm_wind: { unit: "kt", needs: ["VEL"], signed: true, motion: true, units: SPEED, range: [-150, 150, 1] },
  rotation: { unit: "number", needs: ["ROT"], signed: true, range: [-5, 5, 0.1] },
  correlation: { unit: "number", needs: ["RHO"], range: [0.2, 1.05, 0.01] },
  zdr: { unit: "dB", needs: ["ZDR"], range: [-4, 8, 0.1] },
  from_radar: { unit: "km", needs: [], fixed: true, units: FAR, range: [0, 460, 1] },
  from_place: { unit: "km", needs: [], fixed: true, place: true, units: FAR, range: [0, 300, 1] },
} as const satisfies Record<string, Read>;

export type ReadName = keyof typeof READS;
export const READ_NAMES = Object.keys(READS) as ReadName[];
export const isRead = (name: string): name is ReadName => Object.hasOwn(READS, name);
export const readOf = (name: ReadName): Read => READS[name];
/** Those with one from the scan before, called `rain_before` and so on. */
export const hasBefore = (name: ReadName) => !readOf(name).fixed;

/** Everything a layer's code can name, with its unit. */
export const CODE_READS: Readonly<Record<string, { unit: string }>> = Object.fromEntries(
  READ_NAMES.flatMap((n) => [[n, { unit: READS[n].unit }], ...(hasBefore(n) ? [[`${n}_before`, { unit: READS[n].unit }]] : [])]),
);

/**
 * The colors a layer can use. Those of the warnings that the weather service
 * draws around storms aren't among them, nor anything close (model.test.ts):
 * red is a tornado warning, bright orange a severe thunderstorm warning, green
 * a flood warning and bright yellow a tornado watch.
 */
export const LAYER_COLORS = {
  pink: "#ff4fd8",
  purple: "#b28cff",
  blue: "#4f8bff",
  cyan: "#38c6d9",
  teal: "#2fd6a3",
  lime: "#b8e04a",
  gold: "#e6d35a",
  orange: "#ff9e6b",
  brown: "#a97142",
  white: "#eef3f8",
  silver: "#8fa3b8",
  gray: "#33465f",
} as const;
export type LayerColor = keyof typeof LAYER_COLORS;
export const isLayerColor = (name: string): name is LayerColor => Object.hasOwn(LAYER_COLORS, name);

export const LIMITS = {
  /** Characters of a layer's code. */
  code: 3000,
  name: 40,
  label: 60,
  rules: 12,
  /** Layers kept on a device, and the characters of all of them together, so that they fit in a synced account. */
  layers: 20,
  all: 40_000,
} as const;

// ── The sliders' form ───────────────────────────────────────────────────────

export type Op = ">" | ">=" | "<" | "<=";
/** What of a reading counts: its value, its size either way, how much it grew since the scan before, or its value then. */
export type How = "now" | "size" | "change" | "before";

export interface Condition {
  read: ReadName;
  how: How;
  op: Op;
  value: number;
  /** One of the reading's units. */
  unit: string;
}

export interface LayerRule {
  color: LayerColor | "none";
  /** What the legend says; "" leaves it to the conditions. */
  label: string;
  /** A comment above it in the code. */
  note: string;
  /** All of these have to be true. */
  all: Condition[];
}

export interface LayerRules {
  name: string;
  /** The comment on top of the code. */
  note: string;
  /** The first one that's true gives a gate its color; "none" leaves it empty. */
  rules: LayerRule[];
}

// ── What comes back ─────────────────────────────────────────────────────────

/** Something wrong in a layer's code: where (characters from the start), what, and what to write instead. */
export interface Mistake {
  from: number;
  to: number;
  /** From 1. */
  line: number;
  text: string;
  hint: string;
}

/** A rule as the legend shows it. */
export interface RuleInfo {
  color: LayerColor | "none";
  label: string;
  /** Its condition as it's written; "" when the names in it would pass for something official. */
  text: string;
  /** The same for the sliders, when they can show it. */
  all: Condition[] | null;
}

/** What a layer's code says, once it's read. */
export interface LayerInfo {
  name: string;
  rules: RuleInfo[];
  /** What it reads, as the code calls it. */
  reads: string[];
  /** What each scan has to bring. */
  parts: Part[];
  /** It looks at the scan before too. */
  before: boolean;
  /** It needs a place, or the storm's motion. */
  place: boolean;
  motion: boolean;
  /** The sliders' form, or why there isn't one. */
  sliders: LayerRules | null;
  why: WhyNot | null;
  /** Comments that the sliders' form can't keep. */
  loses: boolean;
}

/** Why a layer opens in the editor only. */
export type WhyNot = "own-values" | "functions" | "either-or" | "other-math";

/** Why something that a layer reads is missing from a whole picture. */
export type Note =
  /** No place is set. */
  | "no-place"
  /** The storm's motion isn't known. */
  | "no-motion"
  /** This is the first scan there is. */
  | "no-before"
  /** There is one, but it couldn't be loaded. */
  | "lost-before"
  /** The scan before is too long ago to compare with. */
  | "old-before"
  /** The scan before was compared gate by gate, since the storm's motion isn't known. */
  | "same-spot"
  /** This tilt has no wind, or the volume no dual-pol data. */
  | "no-wind"
  | "no-dual-pol"
  /** The radar is still at it, and some of what's missing may come. */
  | "coming";

/** One picture of a layer, drawn like any other decoded radar (sweep-layer.ts). */
export interface LayerPicture {
  /** Its levels: 0 nothing, NO_DATA and NO_DATA + 1 where it can't be told, then PER_RULE for each rule (`pictureLevel`). */
  sweep: Sweep;
  /** RGBA for each level. */
  colors: Uint8Array;
  /** How many gates have each rule's color. */
  gates: number[];
  /** And how many have stripes because data is missing, with a color under them or without. */
  untold: number;
  notes: Note[];
  /** How long it took in the worker. */
  ms: number;
}

/** Where a layer can't be told: every other stripe has the first level, the ones between the second (clear). */
export const NO_DATA = 1;
export const FIRST_RULE = 3;
/**
 * A rule's levels: its color, and its color in stripes where a rule before it can't be told, so another color might
 * belong there (first the stripe, then its color in between).
 */
export const PER_RULE = 3;
/** Its color: thin gray stripes that let the map through. */
export const NO_DATA_RGBA = [160, 172, 188, 105] as const;

/** The stripe over a rule's color: darker, or lighter when the color is dark already. */
export const stripeOver = (rgb: readonly number[]): number[] => {
  const light = 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!;
  const toward = light > 100 ? [20, 27, 36] : [200, 212, 226];
  return rgb.map((v, i) => Math.round((v + toward[i]!) / 2));
};

/** What a layer's picture shows at one of its levels: a rule's color (`sure`: no rule before it might have been the one), stripes alone, or nothing. */
export const pictureLevel = (level: number): { rule: number; sure: boolean } | "no-data" | null =>
  level >= FIRST_RULE ? { rule: Math.floor((level - FIRST_RULE) / PER_RULE), sure: (level - FIRST_RULE) % PER_RULE === 0 } : level >= NO_DATA ? "no-data" : null;
