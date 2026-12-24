/**
 * What the screens say about layers, in the page's language: what can be read,
 * a rule in words, and why something isn't there. Mistakes in the code come
 * from the compiler; mistakes.ts has those.
 */
import type { Translator } from "../../i18n/core";
import type { LayerProblem } from "./client";
import { digits } from "./code";
import type { Condition, How, LayerColor, LayerInfo, Note, Op, ReadName, RuleInfo, WhyNot } from "./model";
import type { SaveProblem } from "./saved";
import type { LinkProblem } from "./share";
import type { TextProblem } from "./text";

/** What a layer can read: its name, and what it means. */
export const READ_WORDS: Record<ReadName, { name: string; about: string }> = {
  rain: { name: "Rain and hail", about: "How strong the echo is (reflectivity). 30 dBZ is moderate rain, 50 heavy, over 55 often has hail in it." },
  wind: { name: "Wind to or from the radar", about: "Above 0 it blows away from the radar, below 0 toward it. The radar can't see wind that blows across." },
  storm_wind: { name: "Wind inside the storm", about: "The same with the storm's own movement taken out, so what turns inside it stands out." },
  rotation: { name: "Rotation", about: "How fast the wind turns, adjusted for how far away it is. 1 matters, 2.5 is extreme, below 0 it turns the other way." },
  correlation: { name: "How alike the drops are", about: "Correlation: near 1 in rain. Under 0.8 it's often not rain at all: hail, birds, or debris in a tornado." },
  zdr: { name: "How flat the drops are", about: "Differential reflectivity: big rain drops are flat (2 dB and more), tumbling hail looks round (near 0)." },
  from_radar: { name: "Distance from the radar", about: "Far from the radar, its beam passes high above the ground." },
  from_place: { name: "Distance from your place", about: "Needs a place. It stays on this device: a link to the layer doesn't have it." },
};

export const HOW_WORDS: Record<How, string> = { now: "Now", size: "Either way", change: "Change since one scan ago", before: "One scan ago" };
export const OP_WORDS: Record<Op, string> = { ">": "over", ">=": "at least", "<": "under", "<=": "at most" };
const UNIT_SIGNS: Record<string, string> = { kmh: "km/h", mps: "m/s", number: "" };

/** A unit as people write it. */
export const unitSign = (unit: string) => UNIT_SIGNS[unit] ?? unit;

/** One condition in words: "Rain and hail: over 55 dBZ". */
export function conditionText(t: Translator, { read, how, op, value, unit }: Condition): string {
  const name = t(READ_WORDS[read].name);
  const what = how === "now" ? name : how === "size" ? t("{what}, either way", { what: name }) : how === "change" ? t("{what}, change since one scan ago", { what: name }) : t("{what}, one scan ago", { what: name });
  return `${what}: ${t(OP_WORDS[op])} ${digits(value)}${unitSign(unit) && ` ${unitSign(unit)}`}`;
}

/** What the legend says next to a rule's color: its own text, else its conditions in words, else its code. */
export function ruleText(t: Translator, rule: Omit<RuleInfo, "color">): string {
  if (rule.label) return rule.label;
  if (rule.all) return rule.all.map((c) => conditionText(t, c)).join(", ") || t("Everywhere else");
  return rule.text || t("A color of its own");
}

/** The colors by name. "none" keeps places clear, whatever the rules after it say. */
export const COLOR_WORDS: Record<LayerColor | "none", string> = {
  pink: "Pink",
  purple: "Purple",
  blue: "Blue",
  cyan: "Cyan",
  teal: "Teal",
  lime: "Lime",
  gold: "Gold",
  orange: "Orange",
  brown: "Brown",
  white: "White",
  silver: "Silver",
  gray: "Dark gray",
  none: "No color",
};

/** Why a name or a legend's text isn't taken. */
export const TEXT_WORDS: Record<TextProblem, string> = {
  long: "This is too long.",
  letters: "Use letters, digits and plain signs only.",
  official: "This sounds like an official warning. Pick other words, so nobody mistakes it for one.",
};

/** The legend's line for the places where it can't be told. */
export const NO_DATA_WORDS = "Not enough radar data";

/** What a loop says when some of it, or anything new, can't be loaded. `clock` writes a time. */
export function loopWords(t: Translator, { failed, listing, frames }: { failed: number; listing: string; frames: readonly { time: number }[] }, clock: (time: number) => string): string[] {
  const last = frames.at(-1);
  // Without any pictures there's a problem to tell instead.
  if (!last) return [];
  return [
    ...(failed ? [failed === 1 ? t("One scan of this loop couldn't be loaded.") : t("{n} scans of this loop couldn't be loaded.", { n: failed })] : []),
    ...(listing === "failed" ? [t("No new scans right now. The last one: {time}", { time: clock(last.time) })] : []),
  ];
}

/** Why layers aren't offered here: `volume` is whether this device gets full-detail radar at all (use-pro-caps.ts). */
export const notOffered = (volume: boolean) => (volume ? "Layers need a newer browser." : "Layers need a computer and a wide window.");

/** About a whole picture. */
export const NOTE_WORDS: Record<Note | "checking", string> = {
  "no-place": "This layer needs a place to measure from.",
  "no-motion": "Nobody knows yet how the storm moves, so its own movement can't be taken out.",
  "no-before": "There's no scan before this one to compare with.",
  "lost-before": "The scan before this one couldn't be loaded.",
  "old-before": "The scan before this one is too old to compare with.",
  "same-spot": "Nobody knows yet how the storm moves, so this compares the same spots on the map. A storm that moved looks like it grew.",
  "no-wind": "The radar's wind measurements are missing in this scan.",
  "no-dual-pol": "This scan can't tell the shape of the drops (no dual-pol data).",
  coming: "This scan is still coming in.",
  checking: "Checking wind directions…",
};

export const PROBLEM_WORDS: Record<LayerProblem, string> = {
  unsupported: "This browser can't run your own layers. A newer one can.",
  slow: "This layer was stopped because it takes too long. The map isn't affected.",
  memory: "This layer was stopped because it needs too much memory. The map isn't affected.",
  "no-tilt": "This tilt isn't in the radar's scans right now.",
  "no-scans": "The radar's scans can't be loaded right now.",
  failed: "This layer can't be shown right now.",
};

export const SAVE_WORDS: Record<SaveProblem, string> = {
  many: "You have 20 layers already. Delete one to keep another.",
  long: "This layer is too long to keep: 3,000 characters is the most.",
  all: "Your layers are too long all together. Delete one, or make one shorter.",
  storage: "This device has no room to keep it.",
};

export const LINK_WORDS: Record<LinkProblem, string> = {
  damaged: "This link isn't complete, so its layer can't be opened. Ask for it again.",
  newer: "This layer was made with a newer Storm Central. Load the page again to open it.",
  refused: "This link holds something that isn't a layer.",
};

/** Why a layer opens in the editor only. */
export const WHY_WORDS: Record<WhyNot, string> = {
  "own-values": "This layer has values of its own, which the sliders can't show. It opens in the editor.",
  functions: "This layer has functions of its own, which the sliders can't show. It opens in the editor.",
  "either-or": "This layer has a rule with \"or\" in it, which the sliders can't show. It opens in the editor.",
  "other-math": "This layer has math that the sliders can't show. It opens in the editor.",
};

/** What a layer needs that may not be there: for next to its name. */
export const needs = (info: Pick<LayerInfo, "place" | "motion">): string[] => [...(info.place ? ["Needs a place"] : []), ...(info.motion ? ["Needs the storm's movement"] : [])];
