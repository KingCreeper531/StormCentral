/**
 * A layer's code, read and compiled: what it says and a program that paints,
 * or its mistakes in plain words. For the worker: it brings the compiler.
 */
import type { Rule } from "../../stormy/compiler/ast";
import { lineCol, StormyError, StormyErrors } from "../../stormy/compiler/errors";
import { compileLayer, type CompiledLayer, type LayerOptions } from "../../stormy/compiler/layer";
import { shapesOf } from "../../stormy/compiler/wrap";
import { program, type Numbers, type Program } from "../../stormy/runtime";
import { CODE_READS, isRead, LAYER_COLORS, LIMITS, readOf, type LayerColor, type LayerInfo, type Mistake, type Part } from "./model";
import { hiddenAt, soundsOfficial, textProblem } from "./text";
import { conditionsOf, slidersOf } from "./tree";

/** What the code becomes: one call paints a list of gates. Its inputs are the readings, in the order of `LayerInfo.reads`. */
export type Paint = { paint(...inputs: Numbers[]): void };

export interface ReadyLayer {
  info: LayerInfo;
  program: Program<Paint>;
}

/** Colors people may try, and what to write instead. */
const HINTS: Record<string, string> = {
  red: "Red is for official tornado warnings. Use pink, purple or orange.",
  green: "Green is for official flood warnings. Use lime or teal.",
  yellow: "Bright yellow is for official tornado watches. Use gold.",
  magenta: "Use pink.",
  violet: "Use purple.",
  grey: "Write `gray`.",
  aqua: "Use cyan.",
  turquoise: "Use teal.",
  black: "Use gray. `color none` leaves a place empty.",
  transparent: "Use `none`.",
};

/**
 * What a layer may take. `steps` is about eight times what a layer with all
 * twelve rules on every reading needs for the biggest scan there is.
 */
export const BOUNDS = { size: 20_000, pages: 64, steps: 100_000_000 } as const;

const options = (simd: boolean): LayerOptions => ({
  reads: CODE_READS,
  colors: Object.keys(LAYER_COLORS),
  colorHint: (name) => (Object.hasOwn(HINTS, name) ? HINTS[name]! : ""),
  rules: LIMITS.rules,
  ...BOUNDS,
  simd,
});

const mistake = (code: string, e: StormyError): Mistake => {
  const from = Math.min(e.span.pos, code.length);
  return { from, to: Math.min(Math.max(e.span.end, from + 1), Math.max(code.length, from)), line: lineCol(code, from).line, text: e.text, hint: e.hint };
};

/** Mistakes that aren't the language's business: length, characters that can't be seen, names that would pass for something official. */
function unfit(code: string): Mistake[] {
  if (code.length > LIMITS.code) return [mistake(code, new StormyError(`This code is too long: a layer has at most ${LIMITS.code} characters.`, { pos: LIMITS.code, end: code.length }))];
  const at = hiddenAt(code);
  return at < 0 ? [] : [mistake(code, new StormyError("There's a character here that nobody can see.", { pos: at, end: at + 1 }, "Delete it."))];
}

const SAY = {
  long: (what: string, most: number) => [`${what} is too long.`, `It can have ${most} characters.`],
  letters: (what: string) => [`${what} has a character that can't be used here.`, "Letters, numbers and simple signs are fine."],
  official: (what: string) => [`${what} sounds like an official warning.`, "Only the weather service gives those. Say what the layer shows instead."],
} as const;

function texts(code: string, layer: CompiledLayer): Mistake[] {
  const out: Mistake[] = [];
  const look = (text: string, span: { pos: number; end: number }, what: string, most: number) => {
    const p = textProblem(text, most);
    if (!p) return;
    const [say, hint] = SAY[p](what, most);
    out.push(mistake(code, new StormyError(say!, span, hint)));
  };
  look(layer.name, layer.nameSpan, "This name", LIMITS.name);
  for (const r of layer.rules) look(r.label.trim(), r.labelSpan, "This text", LIMITS.label);
  return out;
}

const base64 = (bytes: Uint8Array) => {
  let text = "";
  for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return btoa(text);
};

function describe(code: string, layer: CompiledLayer): LayerInfo {
  const used = layer.reads.map((n) => n.replace(/_before$/, "")).filter(isRead);
  const parts = new Set<Part>(["REF", ...used.flatMap((n) => [...readOf(n).needs])]);
  const rule = (r: Rule) => {
    const all = conditionsOf(r.where);
    const text = code.slice(r.where.pos, r.where.end).replace(/#.*$/gm, "").replace(/\s+/g, " ").trim();
    // It holds names the layer's author made up.
    const fine = !soundsOfficial(text.replaceAll("_", " "));
    return { color: r.color as LayerColor | "none", label: r.label.trim(), text: fine ? text : "", all: typeof all === "string" ? null : all };
  };
  return {
    name: layer.name,
    rules: layer.rules.map(rule),
    reads: layer.reads,
    parts: [...parts],
    before: layer.reads.some((n) => n.endsWith("_before")),
    place: used.some((n) => readOf(n).place),
    motion: used.some((n) => readOf(n).motion),
    ...slidersOf(layer, code),
  };
}

/** Reads and compiles a layer's code. `simd`: whether this browser can work out several gates at once. */
export function openLayer(code: string, simd = true): { ready: ReadyLayer } | { mistakes: Mistake[] } {
  const no = unfit(code);
  if (no.length) return { mistakes: no };
  try {
    const layer = compileLayer(code, options(simd));
    const wrong = texts(code, layer);
    if (wrong.length) return { mistakes: wrong };
    const js = () => {
      throw new Error("A layer only runs as WebAssembly");
    };
    return { ready: { info: describe(code, layer), program: program<Paint>({ name: "layer", wasm: base64(layer.wasm), js, shapes: shapesOf(layer), messages: layer.messages }) } };
  } catch (e) {
    if (!(e instanceof StormyErrors)) throw e;
    return { mistakes: e.errors.map((x) => mistake(code, x)) };
  }
}
