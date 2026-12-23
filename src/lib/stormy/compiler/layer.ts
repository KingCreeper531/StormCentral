/**
 * Radar layers: a small form of Stormy where people say which gates get which
 * color (docs/STORMY.md).
 *
 *     layer "Danger spots"
 *
 *     color pink "Rotation inside the storm" where rotation > 0.4 and rain > 30 dBZ
 *     color gray "Other rain" where rain > 15 dBZ
 *
 * It becomes one ordinary function, `paint`, that works through a list of
 * gates in an `each` loop. The compiler knows nothing about radar: what a layer
 * can read, and the colors there are, come from whoever compiles it.
 *
 * The source may come from anyone (a link holds one), so what isn't needed
 * here isn't taken: no arrays, no `state`, no `each`, nothing exported. What's
 * left can't reach outside its own memory, which has a limit, and its steps are
 * counted as it runs, so it can't go on forever either.
 */
import type { Expr, Item, LayerTree, Rule, Stmt, TypeNode } from "./ast";
import { check, type Signature } from "./check";
export { UNSURE } from "./check";
import { checkEach } from "./each";
import { StormyError, StormyErrors, type Span } from "./errors";
import { exprsOf, sizeOf, walk, walkEx, type Ex, type FnIR } from "./ir";
import { inline, optimize } from "./optimize";
import { parse } from "./parser";
import { PLAIN, UNITS } from "./units";
import { printWasm } from "./wasm";

export interface LayerOptions {
  /** What a rule can read at a gate, and its unit. Any of them can be missing. */
  reads: Readonly<Record<string, { unit: string }>>;
  /** The colors' names. "none" is always one. */
  colors: readonly string[];
  /** What to write instead of a color that isn't there, when there's a reason for it. */
  colorHint?: (name: string) => string;
  /** The most rules a layer can have. */
  rules: number;
  /** The most its functions may take, written out in place (parts of expressions and statements). */
  size: number;
  /** The pages of 64 kB its memory may grow to. */
  pages: number;
  /** About how much work one job may be, in steps of `STEP` operations: an endless loop is stopped, at the same place on every device. */
  steps: number;
  /** Whether several gates may be worked out at once (SIMD); without it, one after the other. */
  simd: boolean;
}

export interface CompiledLayer extends ReadLayer {
  /** What its rules read, in the order `paint` takes it. */
  reads: string[];
  wasm: Uint8Array<ArrayBuffer>;
  /** What it says when it's stopped. */
  messages: string[];
  /** Only `paint`: (each of `reads`: [f32?], quiet: [u8], out: [u8]). See `rules` in check.ts for what it writes. */
  signatures: Signature[];
}

export interface ReadLayer {
  name: string;
  nameSpan: Span;
  tree: LayerTree;
  rules: Rule[];
  /** Its own functions, values and units. */
  items: Item[];
}

/** The message of a layer that was stopped because it took too long. */
export const TOO_LONG = "This layer takes too long.";

const NOWHERE: Span = { pos: 0, end: 0 };
/** The language's own words can't name an input here, and nobody can write these. */
const QUIET = "$quiet";
const OUT = "$out";
const GATE = "$gate";

/** The names a tree uses, of values (`name`) or functions (`call`). */
function names(x: unknown, k: "name" | "call", found = new Set<string>()): Set<string> {
  if (Array.isArray(x)) for (const y of x) names(y, k, found);
  else if (x && typeof x === "object") {
    const e = x as { k?: string; name?: unknown };
    if (e.k === k && typeof e.name === "string") found.add(e.name);
    for (const y of Object.values(x)) if (y && typeof y === "object") names(y, k, found);
  }
  return found;
}

/** Functions that call themselves, also through others: they could go on without end. */
function circles(items: readonly Item[]): (Item & { k: "fn" })[] {
  const calls = new Map(items.filter((it) => it.k === "fn").map((f) => [f.name, names(f.body, "call")]));
  return items.filter((it) => {
    if (it.k !== "fn") return false;
    const reached = new Set(calls.get(it.name));
    for (const n of reached) calls.get(n)?.forEach((m) => reached.add(m));
    return reached.has(it.name);
  }) as (Item & { k: "fn" })[];
}

const has = (f: FnIR, test: (e: Ex) => boolean): boolean => {
  let found = false;
  walk(f.body, (s) => exprsOf(s).forEach((e) => walkEx(e, (x) => void (found ||= test(x)))));
  return found;
};

/** What a layer's own functions can't have, in plain words. */
const LEFT_OUT: Record<string, [text: string, hint: string]> = {
  each: ["A layer can't use `each`.", "It works out every gate by itself already."],
  new: ["A layer can't make arrays.", "It works with the numbers of one gate at a time."],
  sum: ["A layer can't use `sum`.", "Add up with `var` and `+=`."],
  fail: ["A layer can't use `fail`.", "Give back a value, or `missing`."],
};
function leftOut(x: unknown, errors: StormyError[]) {
  if (Array.isArray(x)) for (const y of x) leftOut(y, errors);
  else if (x && typeof x === "object") {
    const s = x as Span & { k?: string };
    const no = s.k && Object.hasOwn(LEFT_OUT, s.k) ? LEFT_OUT[s.k] : undefined;
    if (no) errors.push(new StormyError(no[0], { pos: s.pos, end: Math.max(s.pos + 1, Math.min(s.end, s.pos + s.k!.length)) }, no[1]));
    else for (const y of Object.values(x)) if (y && typeof y === "object") leftOut(y, errors);
  }
}

/** Runs `f`; running out of stack in it means that the source is nested too deeply. */
function shallow<T>(f: () => T, source: string): T {
  try {
    return f();
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    throw new StormyErrors([new StormyError("This is nested too deeply.", { pos: 0, end: 1 }, "Take it apart with `let`.")], source, "layer");
  }
}

/** A layer's source to a tree, with the mistakes that can be told without working anything out. `sound`: it can be looked at further, whatever they are. */
function read(source: string, o: Pick<LayerOptions, "colors" | "colorHint" | "rules">, errors: StormyError[]): { items: Item[]; layer: ReadLayer; sound: boolean } {
  const tree: LayerTree = { name: null, parts: [] };
  const items = parse(source, errors, tree);
  const parsed = !errors.length;
  const err = (text: string, at: Span, hint = "") => void errors.push(new StormyError(text, { pos: at.pos, end: Math.max(at.end, at.pos + 1) }, hint));
  const rules = tree.parts.filter((p) => p.k === "rule");
  if (!tree.name && !errors.length) err("This layer has no name.", NOWHERE, 'Start with one: `layer "Heavy rain"`.');
  if (tree.name && !tree.name.text.trim()) err("The layer's name is empty.", tree.name);
  if (!rules.length && !errors.length) err("This layer has no colors yet.", tree.name ?? NOWHERE, "Like `color pink where rain > 50 dBZ`.");
  if (rules.length > o.rules) err(`A layer has at most ${o.rules} colors.`, rules[o.rules]!);
  for (const r of rules) {
    if (r.color === "none" ? r.label : !o.colors.includes(r.color)) {
      if (r.color === "none") err("What isn't painted has no place in the legend.", r.labelSpan, "Leave this text out.");
      else err(`There's no color \`${r.color}\` here.`, r.colorSpan, o.colorHint?.(r.color) || `The colors are ${o.colors.join(", ")}, and \`none\`.`);
    }
  }
  if (rules.length && rules.every((r) => r.color === "none") && !errors.length) err("This layer paints nothing.", rules[0]!, "Give it a color, like `color pink where rain > 50 dBZ`.");
  return { sound: parsed && rules.length > 0 && rules.length <= o.rules, items, layer: { name: tree.name?.text.trim() ?? "", nameSpan: tree.name ?? NOWHERE, tree, rules, items } };
}

const stop = (errors: StormyError[], source: string) => {
  // In the order they are in the source, one for each place.
  const seen = new Set<string>();
  const list = errors.filter((e) => !seen.has(`${e.span.pos} ${e.text}`) && seen.add(`${e.span.pos} ${e.text}`)).sort((a, b) => a.span.pos - b.span.pos);
  if (list.length) throw new StormyErrors(list, source, "layer");
};

/** A layer's name and rules as they're written, or all its mistakes (StormyErrors). Nothing is compiled. */
export function readLayer(source: string, o: Pick<LayerOptions, "colors" | "colorHint" | "rules">): ReadLayer {
  const errors: StormyError[] = [];
  const { layer } = shallow(() => read(source, o, errors), source);
  stop(errors, source);
  return layer;
}

export function compileLayer(source: string, o: LayerOptions): CompiledLayer {
  const errors: StormyError[] = [];
  return shallow(() => {
    const { items, layer, sound } = read(source, o, errors);
    const before = errors.length;
    leftOut(items, errors);
    for (const it of items)
      if (it.k === "fn") {
        for (const p of it.params) if (p.type.shape !== "value" || p.out) errors.push(new StormyError("A layer's functions take single numbers.", p, "There are no arrays in a layer."));
        if (it.name === "paint") errors.push(new StormyError("`paint` is what the layer itself becomes.", it.nameSpan, "Pick another name."));
      }
    for (const f of circles(items)) errors.push(new StormyError(`\`${f.name}\` calls itself.`, f.nameSpan, "A layer's functions can't. Use a loop."));
    // A color that isn't there doesn't keep the conditions from being checked too.
    if (!sound || errors.length > before) stop(errors, source);

    // What the rules read, each from a list of its own.
    const used = names(layer.tree.parts, "name");
    const reads = Object.keys(o.reads).filter((n) => used.has(n));
    const name = (n: string): Expr => ({ ...NOWHERE, k: "name", name: n });
    const at = (n: string): Expr => ({ ...NOWHERE, k: "index", of: name(n), at: [name(GATE)] });
    const list = (num: TypeNode["num"], unit = PLAIN, maybe = false): TypeNode => ({ ...NOWHERE, shape: "list", num, unit, maybe });
    const body: Stmt[] = [
      ...reads.map((n): Stmt => ({ ...NOWHERE, k: "let", names: [{ ...NOWHERE, name: n }], type: null, value: at(`$${n}`), otherwise: null, changes: false })),
      { ...NOWHERE, k: "rules", parts: layer.tree.parts, quiet: at(QUIET), out: at(OUT) },
    ];
    const loop = { ...NOWHERE, name: GATE, range: { from: null, to: { ...NOWHERE, k: "field", of: name(OUT), name: "length" }, through: false }, body } as const;
    const paint = (simd: boolean): Item => ({
      ...NOWHERE,
      k: "fn",
      name: "paint",
      nameSpan: NOWHERE,
      exported: true,
      params: [
        ...reads.map((n) => ({ ...NOWHERE, name: `$${n}`, type: list("f32", UNITS.get(o.reads[n]!.unit) ?? PLAIN, true), out: false })),
        { ...NOWHERE, name: QUIET, type: list("u8"), out: false },
        { ...NOWHERE, name: OUT, type: list("u8"), out: true },
      ],
      returns: [],
      body: [simd ? { ...loop, k: "each", lanes: 0 } : { ...loop, k: "for", step: null }],
      doc: "",
    });
    const make = (simd: boolean): CompiledLayer => {
      const { program, signatures } = check([...items, paint(simd)], source, errors, { reads: Object.keys(o.reads) });
      stop(errors, source);
      // Everything after this takes time with the size of what the checker made.
      let size = 0;
      for (const f of program.fns.values()) size += sizeOf(f.body, o.size);
      if (size > o.size) throw new StormyError("This layer is too complicated.", layer.nameSpan, "Use fewer steps, or make two layers of it.");
      inline(program, o.size);
      const f = program.fns.get("paint")!;
      // `sin` and its like work on one number at a time.
      if (simd && has(f, (x) => x.op === "math")) return make(false);
      // Its functions are written out in it by now, most of them.
      const used = new Set(["paint"]);
      for (const n of used) walk(program.fns.get(n)!.body, (s) => s.k === "call" && used.add(s.fn));
      for (const n of [...program.fns.keys()]) if (!used.has(n)) program.fns.delete(n);
      if (simd) checkEach(f);
      for (const g of program.fns.values()) optimize(g, false);
      const message = program.messages.push(TOO_LONG) - 1;
      return { ...layer, reads, wasm: printWasm(program, { pages: o.pages, steps: o.steps, message }), messages: program.messages, signatures };
    };
    try {
      return make(o.simd);
    } catch (e) {
      if (!(e instanceof StormyError)) throw e;
      errors.push(e);
      stop(errors, source);
      throw e;
    }
  }, source);
}
