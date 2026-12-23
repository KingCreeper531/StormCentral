/**
 * What the sliders and pickers of a layer offer: ends and steps for each
 * reading, its units, where a new condition starts, and where a new color goes
 * among the others. Pure; the screens are in components/pro/layers.
 */
import { DECODED_SCALES } from "../scales";
import type { LegendStop } from "../../radar/products";
import { hasBefore, readOf, READS, type Condition, type How, type LayerColor, type LayerRule, type ReadName } from "./model";

/** How many of each unit one of the first has. */
const PER: Record<string, number> = { kt: 1, mph: 1.150779, kmh: 1.852, mps: 0.514444, km: 1, mi: 0.621371, nmi: 0.539957 };

const roundTo = (v: number, step: number) => Number((Math.round(v / step) * step).toFixed(4));

/** A value in another unit of the same reading, rounded as a slider would. */
export function inUnit(value: number, from: string, to: string, step: number): number {
  return from === to || !PER[from] || !PER[to] ? value : roundTo((value * PER[to]) / PER[from], step);
}

export interface Range {
  min: number;
  max: number;
  step: number;
}

/** A slider's ends for what of a reading counts. A number from code can be outside of them. */
export function rangeOf({ read, how, unit }: Pick<Condition, "read" | "how" | "unit">): Range {
  const { unit: own } = readOf(read);
  const [from, to, step] = READS[read].range;
  const [a, b] = how === "size" ? [0, Math.max(Math.abs(from), Math.abs(to))] : how === "change" ? [(from - to) / 2, (to - from) / 2] : [from, to];
  return { min: inUnit(a, own, unit, step), max: inUnit(b, own, unit, step), step };
}

/** What of a reading can count: only wind and rotation go both ways, and a distance is the same one scan ago. */
export const howsOf = (read: ReadName): How[] => ["now", ...(readOf(read).signed ? (["size"] as const) : []), ...(hasBefore(read) ? (["change", "before"] as const) : [])];

/** Where a condition starts when somebody picks a reading: a value that already says something. */
const STARTS: Record<ReadName, Pick<Condition, "how" | "op" | "value">> = {
  rain: { how: "now", op: ">", value: 50 },
  wind: { how: "size", op: ">", value: 50 },
  storm_wind: { how: "size", op: ">", value: 40 },
  rotation: { how: "now", op: ">", value: 1 },
  correlation: { how: "now", op: "<", value: 0.8 },
  zdr: { how: "now", op: "<", value: 1 },
  from_radar: { how: "now", op: "<", value: 60 },
  from_place: { how: "now", op: "<", value: 30 },
};

/** `miles`: distances and speeds in miles, else in kilometers. */
export function startOf(read: ReadName, miles: boolean): Condition {
  const { unit, units } = readOf(read);
  const far = units?.includes("km");
  return { read, ...STARTS[read], unit: far ? (miles ? "mi" : "km") : unit };
}

/** The same condition about something else of the reading, with a value that fits. */
export function withHow(c: Condition, how: How): Condition {
  if (how === c.how) return c;
  const { max, step } = rangeOf({ ...c, how });
  if (how === "change") return { ...c, how, op: ">", value: roundTo(max / 4.5, step) };
  return { ...c, how, value: how === "size" ? Math.abs(c.value) : c.how === "change" ? inUnit(STARTS[c.read].value, readOf(c.read).unit, c.unit, step) : c.value };
}

/** The colors in the order they're given to new rules: those that stand out first. */
const ORDER: LayerColor[] = ["pink", "orange", "gold", "blue", "teal", "purple", "cyan", "lime", "silver", "brown", "white", "gray"];

/** A rule that only says "rain over so much": its value. */
const rainOver = (r: LayerRule | undefined) => {
  const c = r?.all.length === 1 ? r.all[0]! : null;
  return c?.read === "rain" && c.how === "now" && (c.op === ">" || c.op === ">=") ? c.value : null;
};

/**
 * Another color, where it shows something: the first rule that fits wins, so
 * it's the next weaker rain after the last one, and in front of one that takes
 * all the rain there is.
 */
export function withNewRule(rules: readonly LayerRule[]): { rules: LayerRule[]; at: number } {
  const used = new Set(rules.map((r) => r.color));
  const color = ORDER.find((c) => !used.has(c)) ?? "pink";
  const all = rules.length > 1 && (rules.at(-1)!.all.length === 0 || (rainOver(rules.at(-1)) ?? 99) <= 20);
  const at = all ? rules.length - 1 : rules.length;
  const above = rainOver(rules[at - 1]);
  const floor = all ? (rainOver(rules.at(-1)) ?? 5) : 5;
  const value = Math.max(above == null ? 40 : above - 10, floor + 5);
  return { rules: rules.toSpliced(at, 0, { color, label: "", note: "", all: [{ read: "rain", how: "now", op: ">", value, unit: "dBZ" }] }), at };
}

/** The colors that the normal products give a reading's values, for under its slider: `at` is a share of its length. */
export function sliderColors({ read, how, unit }: Pick<Condition, "read" | "how" | "unit">, range = rangeOf({ read, how, unit })): { at: number; color: string }[] | null {
  const scale = ({ rain: "ref", wind: "vel", storm_wind: "vel", rotation: "nrot", correlation: "cc", zdr: "zdr" } as const)[read as string];
  if (!scale || how === "change" || how === "size") return null;
  const { unit: own } = readOf(read);
  const of = (s: LegendStop) => (inUnit(s.value, own, unit, 0.0001) - range.min) / (range.max - range.min);
  return DECODED_SCALES[scale].stops.map((s) => ({ at: of(s), color: s.color })).filter((s) => s.at >= 0 && s.at <= 1);
}
