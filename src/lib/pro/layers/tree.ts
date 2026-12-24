/**
 * A layer's code as sliders and pickers can show it, or why they can't: rules
 * whose conditions each compare one reading with a number, and all have to be
 * true. Everything else opens in the editor only. For the worker, which has
 * the compiler; the page has the other direction (code.ts).
 */
import type { Expr } from "../../stormy/compiler/ast";
import type { ReadLayer } from "../../stormy/compiler/layer";
import { digits } from "./code";
import { hasBefore, isRead, readOf, type Condition, type How, type LayerColor, type LayerRules, type Op, type ReadName, type WhyNot } from "./model";

const FLIP: Record<Op, Op> = { ">": "<", ">=": "<=", "<": ">", "<=": ">=" };
const isOp = (op: string): op is Op => Object.hasOwn(FLIP, op);

class No extends Error {
  constructor(readonly why: WhyNot) {
    super(why);
  }
}

/** The part of a reading that counts. */
function reading(e: Expr): { read: ReadName; how: How } {
  const name = e.k === "name" ? e.name : "";
  if (isRead(name)) return { read: name, how: "now" };
  const before = (n: string) => {
    const read = n.replace(/_before$/, "");
    return read !== n && isRead(read) && hasBefore(read) ? read : null;
  };
  const was = before(name);
  if (was) return { read: was, how: "before" };
  if (e.k === "call" && e.name === "abs" && e.args.length === 1) {
    const of = reading(e.args[0]!);
    if (of.how === "now") return { read: of.read, how: "size" };
  }
  if (e.k === "binary" && e.op === "-" && e.a.k === "name" && e.b.k === "name" && isRead(e.a.name) && before(e.b.name) === e.a.name) return { read: e.a.name, how: "change" };
  throw new No("other-math");
}

/** A number as written, with its sign. */
function literal(e: Expr): { value: number; unit: string } | null {
  if (e.k === "unary" && e.op === "-") {
    const x = literal(e.a);
    return x && { ...x, value: -x.value };
  }
  return e.k === "number" ? { value: e.value, unit: e.unit?.name || "number" } : null;
}

function condition(e: Expr): Condition {
  if (e.k !== "binary" || !isOp(e.op)) throw new No("other-math");
  const right = literal(e.b);
  const number = right ?? literal(e.a);
  if (!number) throw new No("other-math");
  const side = right ? e.a : e.b;
  const { read, how } = reading(side.k === "convert" ? side.a : side);
  const { unit: own, units = [] } = readOf(read);
  const unit = side.k === "convert" ? side.to.name || "number" : own;
  // A number that writing it again would change stays as it is, in the editor.
  if (number.unit !== unit || (unit !== own && !units.includes(unit)) || Number(digits(number.value)) !== number.value) throw new No("other-math");
  return { read, how, op: right ? e.op : FLIP[e.op], value: number.value, unit };
}

function all(e: Expr): Condition[] {
  if (e.k === "bool" && e.value) return [];
  if (e.k === "binary" && e.op === "and") return [...all(e.a), ...all(e.b)];
  if (e.k === "binary" && e.op === "or") throw new No("either-or");
  return [condition(e)];
}

/** One rule's conditions, or null when sliders can't show them. */
export function conditionsOf(where: Expr): Condition[] | WhyNot {
  try {
    return all(where);
  } catch (e) {
    if (e instanceof No) return e.why;
    throw e;
  }
}

/** The comment on the lines right above a place in the code. */
function above(code: string, pos: number): string {
  const lines = code.slice(0, pos).split("\n").slice(0, -1);
  const out: string[] = [];
  while (lines.length && /^\s*#/.test(lines.at(-1)!)) out.unshift(lines.pop()!.replace(/^\s*#+ ?/, ""));
  return out.join("\n");
}

export function slidersOf(layer: ReadLayer, code: string): { sliders: LayerRules | null; why: WhyNot | null; loses: boolean } {
  const no = (why: WhyNot) => ({ sliders: null, why, loses: false });
  if (layer.items.some((i) => i.k === "fn")) return no("functions");
  if (layer.items.length || layer.tree.parts.length > layer.rules.length) return no("own-values");
  const note = above(code, layer.nameSpan.pos);
  const rules: LayerRules["rules"] = [];
  for (const r of layer.rules) {
    const conditions = conditionsOf(r.where);
    if (typeof conditions === "string") return no(conditions);
    rules.push({ color: r.color as LayerColor | "none", label: r.label, note: r.doc, all: conditions });
  }
  // Comments anywhere else have no place in a list of rules.
  const comments = code.replace(/"[^"\n]*"/g, "").split("\n").filter((l) => l.includes("#")).length;
  const kept = [note, ...rules.map((r) => r.note)].reduce((n, t) => n + (t ? t.split("\n").length : 0), 0);
  return { sliders: { name: layer.name, note, rules }, why: null, loses: comments > kept };
}
