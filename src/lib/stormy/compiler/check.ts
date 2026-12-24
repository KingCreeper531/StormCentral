/**
 * The checker: names, kinds of numbers, units, missing values and the rules of
 * `each` loops. What passes comes out in the compiler's own form (ir.ts), with
 * a check in front of every place in an array.
 */
import type { Elem, Exit, Expr, Fn, Item, Num, Param, Range, Stmt, TypeNode } from "./ast";
import { lineCol, StormyError, type Span } from "./errors";
import * as ir from "./ir";
import { and, bin, bool, cvt, ex, get, isFloat, LOADS, num, rangeAfter, rangeOf, sel, un, type Ex, type FnIR, type ModuleIR, type St, type Ty } from "./ir";
import { factor, isPlain, kindOf, over, PLAIN, root, sameKind, sameUnit, say, times, type Unit } from "./units";

export interface NumVal {
  kind: "num";
  t: Num;
  unit: Unit;
  maybe: boolean;
  /** Written out or a constant: it takes the kind of whatever it meets. */
  lit: boolean;
  e: Ex;
  /** What a whole number can be, when that's known. */
  range: [number, number];
  /**
   * In a layer's rules, a true or false that can't be told where data is
   * missing: `e` is where it's surely true, this where it's surely false.
   */
  no?: Ex;
}
export interface ArrayVal {
  kind: "array";
  shape: "list" | "grid" | "sweep";
  elem: Elem;
  unit: Unit;
  maybe: boolean;
  ref: Ex;
  /** list: length; grid and sweep: rows and columns. */
  dims: Ex[];
  /** A sweep's next and previous radials. */
  links: Ex[];
  /** The arrays it can be part of. */
  roots: string[];
  /** The same for a sweep's links. */
  linkRoots: string[][];
  writable: boolean;
  /** False when it's a row that may not be there (a gap between radials). */
  present: Ex | null;
}
type Val = NumVal | ArrayVal | { kind: "missing" } | { kind: "none" } | { kind: "broken" } | { kind: "many"; vals: NumVal[] };

interface Sym {
  name: string;
  val: Val;
  changes: boolean;
  /** Its local, a state's name, or a sum. */
  id: number;
  state: string;
  isSum: boolean;
  /** How deep in `each` loops it was made (0 or 1). */
  lane: boolean;
}

interface Loop {
  label: number;
  next: number;
  each: boolean;
}

/** An exported function's inputs and results, for the wrapper. */
export interface Signature {
  name: string;
  doc: string;
  params: { name: string; shape: TypeNode["shape"]; num: Elem | "bool"; unit: string; maybe: boolean; out: boolean }[];
  returns: { num: Elem | "bool"; unit: string; maybe: boolean }[];
}

const BROKEN: Val = { kind: "broken" };
/** Thrown when a part was already reported: the statement is given up quietly. */
class Reported extends Error {}

const NOUN: Record<Num, string> = { i32: "a whole number (i32)", u32: "a whole number (u32)", f32: "a small decimal number (f32)", f64: "a decimal number (f64)", bool: "true or false" };
/** The comparison that's true where this one isn't. */
const OPPOSITE: Record<string, string> = { "==": "ne", "!=": "eq", "<": "ge", "<=": "gt", ">": "le", ">=": "lt" };
const LIMITS: Partial<Record<Elem, [number, number]>> = { u8: [0, 255], i8: [-128, 127], u16: [0, 65535], i16: [-32768, 32767] };
const whole = (t: Num) => t === "i32" || t === "u32";
/** The largest i32. */
const MOST = 2147483647;

/** On top of a rule's number in a layer: a rule before it can't be told, so this might not be the right one. */
export const UNSURE = 128;

/** One input → the same kind and unit out. */
const SAME = new Set(["abs", "floor", "ceil", "trunc", "round", "nearest"]);
const ANGLE_IN = new Set(["sin", "cos", "tan"]);
const ANGLE_OUT = new Set(["asin", "acos", "atan"]);
const PLAIN_IN = new Set(["exp", "log", "log2", "log10"]);
const CASTS = new Set(["i32", "u32", "f32", "f64", "u8", "i8", "u16", "i16"]);
const BUILTINS = new Set([...SAME, ...ANGLE_IN, ...ANGLE_OUT, ...PLAIN_IN, ...CASTS, "min", "max", "sqrt", "clamp", "atan2", "pow", "hypot", "clz", "pixel", "grid", "sweep", "fill", "copy", "tofront", "f32bits", "f32from"]);

/** `layer`: this is a radar layer (layer.ts), which can read these. Anyone may have written it. */
export function check(items: Item[], source: string, errors: StormyError[], layer: { reads: readonly string[] } | null = null): { program: ModuleIR; signatures: Signature[] } {
  const reads = layer?.reads ?? [];
  const program: ModuleIR = { fns: new Map(), states: [], tables: [], messages: [] };
  const signatures: Signature[] = [];
  const globals = new Map<string, Sym>();
  const fns = new Map<string, Fn>();
  const RAD = { name: "rad", num: 1, den: 1, dims: { angle: 1 } } satisfies Unit;

  const err = (text: string, span: Span, hint = ""): never => {
    throw new StormyError(text, { pos: span.pos, end: Math.max(span.end, span.pos + 1) }, hint);
  };
  const attempt = (f: () => void) => {
    try {
      f();
    } catch (e) {
      if (e instanceof StormyError) errors.push(e);
      else if (!(e instanceof Reported)) throw e;
    }
  };
  const lineOf = (s: Span) => lineCol(source, s.pos).line;
  const text = (s: Span) => source.slice(s.pos, s.end);
  const mk = (t: Num, e: Ex, unit: Unit = PLAIN, more: Partial<NumVal> = {}): NumVal => ({ kind: "num", t, unit, maybe: false, lit: false, e, range: rangeOf(e), ...more });

  // ── One function ──
  function lower(fn: { name: string; exported: boolean; params: Param[]; returns: TypeNode[]; span: Span }, fill: (cx: ReturnType<typeof context>) => void): FnIR {
    const cx = context(fn.name, fn.returns);
    for (const p of fn.params) attempt(() => cx.param(p));
    cx.f.exported = fn.exported;
    fill(cx);
    return cx.f;
  }

  function context(fnName: string, returns: TypeNode[]) {
    const f: FnIR = { name: fnName, exported: false, params: [], rets: returns.map((r) => valueType(r)), locals: [], body: [], labels: 0 };
    let out: St[] = f.body;
    let scopes: Map<string, Sym>[] = [new Map()];
    const loops: Loop[] = [];
    /** Inside an `each` loop: what it folds into plain values, and what it reads from outside. */
    let lanes: { folded: Map<Sym, Span>; read: Map<Sym, Span> } | null = null;
    /** In a layer's rules, missing values go through sums and comparisons instead of being a mistake. */
    let rules = false;

    const local = (t: Ty, name: string, sum?: number) => f.locals.push({ t, name, ...(sum && { sum }) }) - 1;
    const label = () => f.labels++;
    const emit = (s: St) => void out.push(s);
    /** Keep an expression in a new local, and give the local. */
    const keep = (e: Ex, name: string): Ex => {
      if (e.op === "const") return e;
      const id = local(e.t, name);
      emit({ k: "set", id, e });
      return get(id, e.t);
    };
    /**
     * An expression that's needed more than once. A layer's are kept in a local
     * then: written out twice at every step, a line of code would become
     * gigabytes. (The app's own programs have none like that.)
     */
    const once = (e: Ex): Ex => (!layer || e.op === "get" || (e.op === "cvt" && e.a[0]!.op === "get") ? e : keep(e, "once"));
    const inside = (body: () => void): St[] => {
      const before = out;
      const mine: St[] = [];
      out = mine;
      scopes.push(new Map());
      try {
        body();
      } finally {
        scopes.pop();
        out = before;
      }
      return mine;
    };
    const declare = (name: string, val: Val, span: Span, more: Partial<Sym> = {}): Sym => {
      const scope = scopes.at(-1)!;
      if (scope.has(name)) err(`There's already a \`${name}\` here.`, span, "Pick another name.");
      const s: Sym = { name, val, changes: false, id: -1, state: "", isSum: false, lane: !!lanes, ...more };
      scope.set(name, s);
      return s;
    };
    const find = (name: string): Sym | undefined => {
      for (let i = scopes.length - 1; i >= 0; i--) {
        const s = scopes[i]!.get(name);
        if (s) return s;
      }
      return globals.get(name);
    };
    const param = (p: Param) => {
      const one = (t: Ty, name: string) => {
        const id = local(t, name);
        f.params.push(id);
        return get(id, t);
      };
      if (p.type.shape === "value") {
        if (p.out) err("Only arrays can be `out`.", p, "Give numbers back with `return`.");
        const t = valueType(p.type);
        declare(p.name, mk(t, one(t, p.name), p.type.unit, { maybe: p.type.maybe }), p);
        return;
      }
      const elem = elemType(p.type);
      const ref = one("ref", p.name);
      const names = p.type.shape === "list" ? ["length"] : p.type.shape === "grid" ? ["rows", "cols"] : ["radials", "gates"];
      const dims = names.map((n) => one("i32", `${p.name}_${n}`));
      const links = p.type.shape === "sweep" ? [one("ref", `${p.name}_next`), one("ref", `${p.name}_prev`)] : [];
      declare(p.name, { kind: "array", shape: p.type.shape, elem, unit: p.type.unit, maybe: p.type.maybe, ref, dims, links, roots: [p.name], linkRoots: links.map((_, i) => [`${p.name}.${i ? "prev" : "next"}`]), writable: p.out, present: null }, p);
    };

    // ── Values ──
    const numeric = (v: Val, at: Span): NumVal => {
      if (v.kind === "broken") throw new Reported();
      if (v.kind === "array") return err("This is a whole array, not one number.", at, `Pick a place in it: \`${text(at)}[${v.shape === "list" ? "i" : v.shape === "grid" ? "y, x" : "r, g"}]\`.`);
      if (v.kind === "missing") return err("Stormy can't tell what kind of number is missing here.", at);
      if (v.kind === "many") return err("This gives several numbers.", at, "Name them all: `let a, b = ...`.");
      if (v.kind === "none") return err("This gives nothing back.", at);
      return v;
    };
    /** A number that's surely there. */
    const sure = (v: Val, at: Span): NumVal => {
      const n = numeric(v, at);
      if (n.no) err("Where data is missing, this can't be told.", at, `Say what counts there: \`(${at.end - at.pos < 24 ? text(at) : "..."}) else false\`.`);
      if (n.maybe) {
        const zero = isPlain(n.unit) ? (isFloat(n.t) ? "0.0" : "0") : `0 ${n.unit.name}`;
        const name = at.end - at.pos < 24 ? text(at) : "...";
        err("This can be missing (no data there).", at, `Say what happens then: \`${name} else ${zero}\`${rules ? "" : `, or \`let x = ${name} else ${loops.length ? "skip" : "return ..."}\``}.`);
      }
      return n;
    };
    const eval1 = (e: Expr): NumVal => sure(expr(e), e);
    /** The same, but in a layer's rules a decimal number may be missing: what's made from it is missing too. */
    const soft = (e: Expr): NumVal => {
      const v = expr(e);
      return rules && v.kind === "num" && v.maybe && isFloat(v.t) ? v : sure(v, e);
    };
    const carry = (v: NumVal, ...from: NumVal[]): NumVal => (from.some((x) => x.maybe) ? { ...v, maybe: true } : v);
    /** True, false or (in a layer's rules) not to be told. */
    const verdict = (e: Expr): { yes: Ex; no: Ex; sure: boolean } => {
      const v = numeric(expr(e), e);
      if (v.no) return { yes: v.e, no: v.no, sure: false };
      const one = to(v.t === "bool" ? sure(v, e) : { ...v, maybe: false }, "bool", e).e;
      const yes = rules ? once(one) : one;
      return { yes, no: ir.not(yes), sure: true };
    };
    const told = (yes: Ex, no: Ex, known: boolean): NumVal => mk("bool", yes, PLAIN, known ? {} : { no });
    /** What was read before the steps from `mark` on keeps the value it had then, when they change something. */
    const early = (mark: number, e: Ex, name: string): Ex => {
      if (!readsMemory(e) || !changesMemory(out.slice(mark))) return e;
      const id = local(e.t, name);
      out.splice(mark, 0, { k: "set", id, e });
      return get(id, e.t);
    };
    /** Several parts in order. A part read before a call keeps the value it had then. */
    const evalAll = <T>(parts: (() => T)[], exprsIn: (v: T) => Ex[], swap: (v: T, f: (e: Ex) => Ex) => T): T[] => {
      const vals: T[] = [];
      for (const part of parts) {
        const mark = out.length;
        const v = part();
        if (changesMemory(out.slice(mark))) {
          const saves: St[] = [];
          for (let i = 0; i < vals.length; i++)
            if (exprsIn(vals[i]!).some(readsMemory))
              vals[i] = swap(vals[i]!, (e) => {
                if (!readsMemory(e)) return e;
                const id = local(e.t, "before");
                saves.push({ k: "set", id, e });
                return get(id, e.t);
              });
          out.splice(mark, 0, ...saves);
        }
        vals.push(v);
      }
      return vals;
    };
    const evalNums = (es: Expr[], one: (e: Expr) => NumVal = eval1): NumVal[] => evalAll(es.map((e) => () => one(e)), (v) => [v.e], (v, g) => ({ ...v, e: g(v.e) }));
    /** `v` as kind `t`, or an error that says how. */
    const to = (v: NumVal, t: Num, at: Span): NumVal => {
      if (v.t === t) return v;
      const e = cvt(v.e, t);
      if (v.lit && t !== "bool" && v.t !== "bool") {
        if (isFloat(t)) return { ...v, t, e };
        if (t === "i32" && v.t === "u32" && v.e.v > MOST) err("This number is too big for an i32.", at, `An i32 goes up to ${MOST}. \`i32(...)\` takes the bits as they are.`);
        if (whole(v.t) && v.e.v >= 0) return { ...v, t, e };
      }
      if (v.maybe && !(isFloat(t) && isFloat(v.t))) err(`A number that can be missing can't become ${NOUN[t]} as it is.`, at, "Say what happens when it's missing first.");
      if (isFloat(t) && v.t !== "bool" && (t === "f64" || v.t === "f64")) return { ...v, t, e };
      if (t === "bool") return err(`This needs true or false, but it's ${NOUN[v.t]}.`, at, `Compare it: \`${text(at)} ${isPlain(v.unit) ? "!= 0" : `> 0 ${v.unit.name}`}\`.`);
      return err(`This is ${NOUN[v.t]}, but ${NOUN[t]} belongs here.`, at, v.t === "bool" ? "Use `if ... { 1 } else { 0 }`." : `Turn it into one with \`${t}(...)\`${isFloat(v.t) ? ", after `floor`, `round` or as it is (cut off)" : ""}.`);
    };
    /** Two numbers brought to one kind: the more precise one. */
    const pair = (a: NumVal, b: NumVal, at: Span): [NumVal, NumVal, Num] => {
      if (a.t === "bool" || b.t === "bool") {
        if (a.t === b.t) return [a, b, "bool"];
        return err("This mixes true or false with a number.", at);
      }
      if (a.t === b.t) return [a, b, a.t];
      const fits = (x: NumVal, t: Num) => x.lit && (isFloat(t) || (whole(x.t) && (t === "i32" || x.e.v >= 0)));
      if (!b.lit && fits(a, b.t)) return [to(a, b.t, at), b, b.t];
      if (!a.lit && fits(b, a.t)) return [a, to(b, a.t, at), a.t];
      if (whole(a.t) && whole(b.t)) return err("This mixes i32 and u32.", at, "Say which you want: `u32(x)` or `i32(x)`.");
      return [to(a, "f64", at), to(b, "f64", at), "f64"];
    };
    const isZero = (v: NumVal) => v.lit && v.e.op === "const" && v.e.v === 0;
    /** The one unit of two numbers that are added or compared. Zero is zero in any unit. */
    const oneUnit = (a: NumVal, b: NumVal, at: Span, doing: string): Unit => {
      if (sameUnit(a.unit, b.unit)) return a.unit;
      if (isZero(a)) return b.unit;
      if (isZero(b)) return a.unit;
      if (sameKind(a.unit, b.unit)) return err(`This ${doing.replace("%a", a.unit.name).replace("%b", b.unit.name)}.`, at, `Turn one into the other first: \`... to ${a.unit.name}\`.`);
      const [ka, kb] = [kindOf(a.unit), kindOf(b.unit)];
      return err(`This ${doing.replace("%a", say(a.unit)).replace("%b", say(b.unit))}.`, at, ka && kb ? `One is ${ka}, the other ${kb}.` : isPlain(a.unit) || isPlain(b.unit) ? noUnit(...(isPlain(a.unit) ? [a, b] : [b, a]) as [NumVal, NumVal]) : "They measure different things.");
    };
    const noUnit = (plain: NumVal, other: NumVal) => {
      const unit = other.unit.name;
      return `A plain number has no unit. ${plain.lit && plain.e.op === "const" ? `Write \`${plain.e.v} ${unit}\`` : `Write it with one, like \`5 ${unit}\`, or label it with \`as\``}.`;
    };
    const isMissing = (v: NumVal): Ex => {
      if (!isFloat(v.t)) return bin("lt", v.e, num("i32", 0));
      const e = once(v.e);
      return bin("ne", e, e);
    };
    const missingOf = (t: Num) => (isFloat(t) ? num(t, NaN) : num("i32", -1));
    /** `v` brought to a wanted kind, unit and certainty (for `=`, inputs and results). */
    const fit = (v: Val, want: { t: Num; unit: Unit; maybe: boolean }, at: Span, what: string): Ex => {
      if (v.kind === "missing") {
        if (!want.maybe) err(`${what} can't be missing.`, at, "Its type would need a `?`.");
        return missingOf(want.t);
      }
      const n = want.maybe ? numeric(v, at) : sure(v, at);
      if (!sameUnit(n.unit, want.unit) && !isZero(n)) {
        if (sameKind(n.unit, want.unit)) err(`${what} is in ${want.unit.name}, but this is in ${n.unit.name}.`, at, `Turn it into the other: \`${text(at)} to ${want.unit.name}\`.`);
        err(`${what} is ${say(want.unit)}, but this is ${say(n.unit)}.`, at, n.lit && isPlain(n.unit) ? `Write \`${text(at)} ${want.unit.name}\`.` : isPlain(n.unit) ? `If it really is ${want.unit.name}, label it: \`${text(at)} as ${want.unit.name}\`.` : "");
      }
      return to(n, want.t, at).e;
    };

    // ── Arrays ──
    const place = (i: Ex, n: Ex, at: Span) => {
      const c = bin("inside", i, n);
      if (c.op !== "const" || !c.v) emit({ k: "check", c, why: "place", line: lineOf(at) });
    };
    const index = (e: Expr): { e: Ex; maybe: boolean } => {
      const v = numeric(expr(e), e);
      if (v.t === "u32") return { e: cvt(v.e, "i32"), maybe: false };
      if (v.t !== "i32") err(`A place in an array is a whole number, but this is ${NOUN[v.t]}.`, e, "Use `i32(...)`.");
      return { e: v.e, maybe: v.maybe };
    };
    const arrayOf = (e: Expr): ArrayVal => {
      const v = expr(e);
      if (v.kind === "broken") throw new Reported();
      if (v.kind !== "array") return err("This is one number, not an array.", e);
      if (v.present) err("This row can be missing (there's a gap between the radials).", e, "Say what happens then: `let row = v[q] else skip`, or `... else other`.");
      return v;
    };
    const rowOf = (a: ArrayVal, i: { e: Ex; maybe: boolean }, at: Span): ArrayVal => {
      const [rows, cols] = a.dims as [Ex, Ex];
      if (i.maybe) emit({ k: "check", c: bin("lt", i.e, rows), why: "place", line: lineOf(at) });
      else place(i.e, rows, at);
      const present = i.maybe ? keep(bin("ge", i.e, num("i32", 0)), "there") : null;
      // A row that isn't there is an empty piece of the start, so nothing outside is ever pointed at.
      const start = bin("mul", present ? sel(present, i.e, num("i32", 0)) : i.e, cols);
      return { ...a, shape: "list", ref: ex("part", "ref", [a.ref, start], 0, a.elem), dims: [cols], links: [], linkRoots: [], present };
    };
    /** Where `a[...]` is, checked. A radial that may be missing gives `there`. */
    const spot = (a: ArrayVal, at: Expr[], span: Span): { i: Ex; there: Ex | null; checks: St[] } => {
      const need = a.shape === "list" ? 1 : 2;
      if (at.length !== need) err(need === 1 ? "A list takes one place: `a[i]`." : a.shape === "grid" ? "A grid takes a row and a column: `a[y, x]`." : "A sweep takes a radial and a gate: `v[r, g]`.", span);
      const is = evalAll(at.map((e) => () => index(e)), (v) => [v.e], (v, g) => ({ ...v, e: g(v.e) }));
      if (need === 1) {
        if (is[0]!.maybe) err("This place can be missing.", at[0]!, "Say what happens then: `let k = ... else skip`.");
        place(is[0]!.e, a.dims[0]!, span);
        return { i: is[0]!.e, there: null, checks: [] };
      }
      const [r, g] = is as [{ e: Ex; maybe: boolean }, { e: Ex; maybe: boolean }];
      if (g.maybe) err("This place can be missing.", at[1]!, "Say what happens then: `let k = ... else skip`.");
      const [rows, cols] = a.dims as [Ex, Ex];
      if (!r.maybe) {
        place(r.e, rows, span);
        place(g.e, cols, span);
        return { i: bin("add", bin("mul", r.e, cols), g.e), there: null, checks: [] };
      }
      const re = keep(r.e, "radial");
      const ge = keep(g.e, "gate");
      const before = out;
      const checks: St[] = [];
      out = checks;
      place(re, rows, span);
      place(ge, cols, span);
      out = before;
      return { i: bin("add", bin("mul", re, cols), ge), there: bin("ge", re, num("i32", 0)), checks };
    };
    const element = (a: ArrayVal, i: Ex): NumVal => {
      const e: Ex = ex("load", LOADS[a.elem], [a.ref, i], 0, a.elem);
      return mk(a.elem === "f32" ? "f64" : (LOADS[a.elem] as Num), a.elem === "f32" ? cvt(e, "f64") : e, a.unit, { maybe: a.maybe, range: rangeOf(e) });
    };

    // ── Expressions ──
    /** A choice between two values, both free of steps, or an `if` when either needs some. */
    const choose = (c: Ex, a: () => { v: Ex }, b: () => { v: Ex }, t: Ty): Ex => {
      let av!: Ex;
      let bv!: Ex;
      const as = inside(() => (av = a().v));
      const bs = inside(() => (bv = b().v));
      if (!as.length && !bs.length) return sel(c, av, bv);
      const id = local(t, "either");
      emit({ k: "if", c, a: [...as, { k: "set", id, e: av }], b: [...bs, { k: "set", id, e: bv }] });
      return get(id, t);
    };
    const truth = (e: Expr): Ex => to(eval1(e), "bool", e).e;

    function expr(e: Expr): Val {
      switch (e.k) {
        case "number": {
          const int = e.whole && Number.isInteger(e.value) && e.value >= -2147483648 && e.value <= 4294967295;
          const t: Num = !int ? "f64" : e.value > 2147483647 ? "u32" : "i32";
          // A quantity (5 km) is a decimal number unless it meets a whole one.
          return mk(t, num(t, e.value), e.unit ?? PLAIN, { lit: true });
        }
        case "bool": return mk("bool", bool(e.value), PLAIN, { lit: true });
        case "missing": return { kind: "missing" };
        case "name": {
          const s = find(e.name);
          if (!s) return err(fns.has(e.name) || BUILTINS.has(e.name) ? `\`${e.name}\` is a function: it needs its \`( )\`.` : `Stormy doesn't know \`${e.name}\`.`, e, nearestName(e.name));
          if (lanes && !s.lane && s.changes) if (!lanes.read.has(s)) lanes.read.set(s, e);
          if (s.val.kind === "num" && s.state) return { ...s.val, e: ex("gget", s.val.t, [], 0, s.state) };
          if (s.val.kind === "num" && s.isSum) return { ...s.val, e: ex("sumget", s.val.t, [], s.id) };
          return s.val;
        }
        case "field": {
          const a = arrayOf(e.of);
          const names = a.shape === "list" ? ["length"] : a.shape === "grid" ? ["rows", "cols"] : ["radials", "gates"];
          const i = names.indexOf(e.name);
          if (i >= 0) return mk("i32", a.dims[i]!, PLAIN, { range: [0, 2147483647] });
          if (a.shape === "sweep" && (e.name === "next" || e.name === "prev"))
            return { kind: "array", shape: "list", elem: "i32", unit: PLAIN, maybe: true, ref: a.links[e.name === "next" ? 0 : 1]!, dims: [a.dims[0]!], links: [], roots: a.linkRoots[e.name === "next" ? 0 : 1]!, linkRoots: [], writable: false, present: null };
          return err(`This has no \`${e.name}\`.`, e, `It has ${[...names, ...(a.shape === "sweep" ? ["next", "prev"] : [])].map((n) => `\`${n}\``).join(", ")}.`);
        }
        case "index": {
          let a = arrayOf(e.of);
          const mark = out.length;
          if (a.shape !== "list" && e.at.length === 1) return rowOf(a, index(e.at[0]!), e);
          const { i, there, checks } = spot(a, e.at, e);
          a = { ...a, ref: early(mark, a.ref, "row") };
          const v = element(a, i);
          if (!there) return v;
          // A missing radial has no value there.
          if (!isFloat(v.t)) err("This radial can be missing, and a whole number array has no way to say so.", e, "Settle it first: `let q = v.next[r] else skip`.");
          const id = local(v.t, "found");
          emit({ k: "if", c: there, a: [...checks, { k: "set", id, e: v.e }], b: [{ k: "set", id, e: missingOf(v.t) }] });
          return { ...v, e: get(id, v.t), maybe: true };
        }
        case "part": {
          const a = arrayOf(e.of);
          if (a.shape !== "list") err("Only a list can be cut. Take a row first: `a[r][0..5]`.", e);
          const from = e.from ? index(e.from) : { e: num("i32", 0), maybe: false };
          const till = e.to ? index(e.to) : { e: a.dims[0]!, maybe: false };
          if (from.maybe || till.maybe) err("An end of this range can be missing.", e, "Settle it first with `else`.");
          const [lo, hi] = [keep(from.e, "from"), keep(till.e, "to")];
          const c = and(bin("le", cvt(lo, "u32"), cvt(hi, "u32")), bin("le", cvt(hi, "u32"), cvt(a.dims[0]!, "u32")));
          if (c.op !== "const" || !c.v) emit({ k: "check", c, why: "place", line: lineOf(e) });
          return { ...a, ref: ex("part", "ref", [a.ref, lo], 0, a.elem), dims: [bin("sub", hi, lo)] };
        }
        case "unary": {
          if (e.op === "not") {
            const v = verdict(e.a);
            return told(v.sure ? ir.not(v.yes) : v.no, v.yes, v.sure);
          }
          const v = e.op === "~" ? eval1(e.a) : soft(e.a);
          if (v.t === "bool") err("This is true or false, not a number.", e.a, "Use `not`.");
          if (e.op === "~") {
            if (!whole(v.t)) err("Only whole numbers have bits to flip.", e.a);
            return mk(v.t, bin("xor", v.e, num(v.t, -1)), v.unit);
          }
          if (v.t === "u32") err("A u32 is never below zero.", e.a, "Use `i32(...)` first.");
          return mk(v.t, un("neg", v.e), v.unit, { lit: v.lit, maybe: v.maybe });
        }
        case "binary": return binary(e);
        case "isMissing": {
          const v = expr(e.a);
          if (v.kind === "array" && v.present) return mk("bool", e.not ? v.present : ir.not(v.present));
          const n = numeric(v, e.a);
          if (n.no) return mk("bool", e.not ? ir.or(n.e, n.no) : ir.not(ir.or(n.e, n.no)));
          if (!n.maybe) err("This is never missing.", e.a, "Only a value whose type has a `?` can be.");
          const seen = isFloat(n.t) ? { ...n, e: once(n.e) } : n;
          return mk("bool", !e.not ? isMissing(seen) : isFloat(n.t) ? bin("eq", seen.e, seen.e) : ir.not(isMissing(seen)));
        }
        case "convert": {
          const v = numeric(expr(e.a), e.a);
          if (!sameKind(v.unit, e.to)) err(`This is ${say(v.unit)}, which can't be turned into ${say(e.to)}.`, e, isPlain(v.unit) ? `To say that it is in ${e.to.name}, write \`as ${e.to.name}\`.` : "They measure different things.");
          const k = factor(v.unit, e.to);
          if (k === 1) return { ...v, unit: e.to };
          if (whole(v.t) && v.maybe) err("Settle what happens when this is missing first.", e.a);
          const t: Num = v.t === "f32" ? "f32" : "f64";
          // Meters to kilometers is a division by 1000: 0.001 isn't exact.
          const back = factor(e.to, v.unit);
          return mk(t, Number.isInteger(back) ? bin("div", cvt(v.e, t), num(t, back)) : bin("mul", cvt(v.e, t), num(t, k)), e.to, { maybe: v.maybe, lit: v.lit });
        }
        case "label": {
          const v = numeric(expr(e.a), e.a);
          if (!isPlain(v.unit) && !isPlain(e.as)) err(`This is in ${v.unit.name} already.`, e, sameKind(v.unit, e.as) ? `Write \`to ${e.as.name}\` to turn it into the other.` : "Write `as number` first if you mean it.");
          return { ...v, unit: e.as };
        }
        case "otherwise": {
          const a = expr(e.a);
          if (a.kind === "array") {
            if (!a.present) err("This is always there, so the `else` never happens.", e);
            const b = arrayOf(e.b);
            if (b.shape !== "list" || b.elem !== a.elem || !sameUnit(a.unit, b.unit)) err("The other row has to be of the same type.", e.b);
            const p = a.present!;
            return { ...a, ref: keep(sel(p, a.ref, b.ref), "row"), dims: [keep(sel(p, a.dims[0]!, b.dims[0]!), "row_length")], maybe: a.maybe || b.maybe, roots: [...a.roots, ...b.roots], writable: a.writable && b.writable, present: null };
          }
          const v = numeric(a, e.a);
          if (v.no) {
            const [yes, no] = [once(v.e), once(v.no)];
            const b = verdict(e.b);
            const open = once(ir.not(ir.or(yes, no)));
            return told(ir.or(yes, and(open, b.yes)), ir.or(no, and(open, b.no)), b.sure);
          }
          if (!v.maybe) err("This is never missing, so the `else` never happens.", e.a);
          const kept = keep(v.e, "value");
          let maybe = false;
          const r = choose(
            isMissing({ ...v, e: kept }),
            () => {
              const b = expr(e.b);
              if (b.kind === "num") maybe = b.maybe;
              return { v: fit(b, { t: v.t, unit: v.unit, maybe }, e.b, "The other value") };
            },
            () => ({ v: kept }),
            v.t,
          );
          return mk(v.t, r, v.unit, { maybe });
        }
        case "if": {
          const { yes: c, no, sure: known } = verdict(e.cond);
          const { t, unit, maybe, range } = agree(e);
          const side = (s: Expr) => () => ({ v: fit(expr(s), { t, unit, maybe }, s, "This side") });
          if (!known && t === "bool") {
            const [a, b, first, second] = [once(side(e.a)().v), once(side(e.b)().v), once(c), once(no)];
            return told(ir.or(and(first, a), and(second, b)), ir.or(and(first, ir.not(a)), and(second, ir.not(b))), false);
          }
          if (!known) {
            // Which side it is can't always be told, and then there's no number.
            const float: Num = isFloat(t) ? t : "f64";
            const as = (s: Expr) => () => ({ v: cvt(side(s)().v, float) });
            return mk(float, choose(c, as(e.a), () => ({ v: choose(no, as(e.b), () => ({ v: num(float, NaN) }), float) }), float), unit, { maybe: true });
          }
          return mk(t, choose(c, side(e.a), side(e.b), t), unit, { maybe, range });
        }
        case "call": return call(e);
        case "new": return err("`new` makes an array to keep: `let name = new f32[n]`.", e);
      }
    }

    /** What the two sides of an `if` have in common. */
    const agreed = new WeakMap<Expr, Pick<NumVal, "t" | "unit" | "maybe" | "range">>();
    /**
     * Both sides are looked at once to agree on a kind, and later again for
     * real. What they agreed on is remembered, or an `if` in an `if` in an
     * `if` would be looked at twice as often with each one.
     */
    const agree = (e: Expr & { k: "if" }) => {
      const known = agreed.get(e);
      if (known) return known;
      const [a, b] = quietly(() => [expr(e.a), expr(e.b)]);
      const [na, nb] = [a!.kind === "missing" ? null : numeric(a!, e.a), b!.kind === "missing" ? null : numeric(b!, e.b)];
      if (!na && !nb) err("Both sides are missing.", e);
      const [x, y, t] = na && nb ? pair(na, nb, e) : [na ?? nb!, nb ?? na!, (na ?? nb)!.t];
      const unit = oneUnit(x, y, e, "gives %a on one side and %b on the other");
      const range: NumVal["range"] = [Math.min(x.range[0], y.range[0]), Math.max(x.range[1], y.range[1])];
      const both = { t, unit, maybe: !na || !nb || na.maybe || nb.maybe, range };
      agreed.set(e, both);
      return both;
    };

    /** Runs `f` without keeping the steps it takes. */
    function quietly<T>(f: () => T): T {
      const before = out;
      const locals = f_locals();
      out = [];
      try {
        return f();
      } finally {
        out = before;
        restore(locals);
      }
    }
    const f_locals = () => [f.locals.length, f.labels] as const;
    const restore = ([n, l]: readonly [number, number]) => {
      f.locals.length = n;
      f.labels = l;
    };

    function binary(e: Expr & { k: "binary" }): Val {
      if (rules && (e.op === "and" || e.op === "or")) {
        const [a, b] = [verdict(e.a), verdict(e.b)];
        const both = a.sure && b.sure;
        return e.op === "and" ? told(and(a.yes, b.yes), ir.or(a.no, b.no), both) : told(ir.or(a.yes, b.yes), and(a.no, b.no), both);
      }
      if (e.op === "and" || e.op === "or") {
        const a = truth(e.a);
        const wantsB = e.op === "and";
        return mk("bool", choose(a, () => ({ v: wantsB ? truth(e.b) : bool(true) }), () => ({ v: wantsB ? bool(false) : truth(e.b) }), "bool"));
      }
      let [a, b] = evalNums([e.a, e.b], soft) as [NumVal, NumVal];
      const other = OPPOSITE[e.op];
      const known = !a.maybe && !b.maybe;
      if (other && !known) [a, b] = [{ ...a, e: once(a.e) }, { ...b, e: once(b.e) }];
      const r = operate(e.op, a, b, e);
      if (known) return r;
      if (!other) return { ...r, maybe: true };
      // A missing side makes every comparison false, so neither this one nor its opposite is true there.
      const [x, y] = pair(a, b, e);
      const apart = ir.or(bin("lt", x.e, y.e), bin("gt", x.e, y.e));
      return e.op === "==" ? told(r.e, apart, false) : e.op === "!=" ? told(apart, bin("eq", x.e, y.e), false) : told(r.e, bin(other, x.e, y.e), false);
    }

    function operate(op: string, a: NumVal, b: NumVal, e: Expr & { k: "binary" } | (Span & { a: Span; b: Span })): NumVal {
      const lit = a.lit && b.lit;
      const compare = ({ "==": "eq", "!=": "ne", "<": "lt", "<=": "le", ">": "gt", ">=": "ge" } as Record<string, string>)[op];
      if (compare) {
        const [x, y, t] = pair(a, b, e);
        if (t === "bool" && compare !== "eq" && compare !== "ne") err("True and false have no order.", e);
        oneUnit(a, b, e, "compares %a with %b");
        return mk("bool", bin(compare, x.e, y.e), PLAIN, { lit });
      }
      if (a.t === "bool" || b.t === "bool") {
        const both = a.t === b.t && ({ "|": "or", "&": "and", "^": "xor" } as Record<string, string>)[op];
        if (both) return mk("bool", bin(both, a.e, b.e));
        err(`True or false can't take part in \`${op}\`.`, a.t === "bool" ? e.a : e.b);
      }
      const bits = ({ "|": "or", "&": "and", "^": "xor", "<<": "shl", ">>": "shr" } as Record<string, string>)[op];
      if (bits) {
        if (!whole(a.t) || !whole(b.t)) err("Bits are for whole numbers.", whole(a.t) ? e.b : e.a, "Use `i32(...)` or `u32(...)`.");
        if (op === "<<" || op === ">>") return mk(a.t, bin(bits, a.e, cvt(b.e, a.t)), a.unit, { lit, range: rangeAfter(bits, a.t, a.range, b.range) });
        const [x, y, t] = pair(a, b, e);
        return mk(t, bin(bits, x.e, y.e), a.unit, { lit, range: rangeAfter(bits, t, x.range, y.range) });
      }
      switch (op) {
        case "+": case "-": {
          const [x, y, t] = pair(a, b, e);
          const unit = oneUnit(a, b, e, op === "+" ? "adds %b to %a" : "takes %b from %a");
          const name = op === "+" ? "add" : "sub";
          return mk(t, bin(name, x.e, y.e), unit, { lit, range: rangeAfter(name, t, x.range, y.range) });
        }
        case "*": {
          const [x, y, t] = pair(a, b, e);
          return mk(t, bin("mul", x.e, y.e), times(a.unit, b.unit), { lit });
        }
        case "/": {
          let [x, y, t] = pair(a, b, e);
          if (whole(t)) [x, y, t] = [to(x, "f64", e), to(y, "f64", e), "f64"];
          return mk(t, bin("div", x.e, y.e), over(a.unit, b.unit), { lit });
        }
        case "%": case "//": {
          const [x, y, t] = pair(a, b, e);
          const unit = op === "%" ? oneUnit(a, b, e, "divides %a by %b for what's left over") : over(a.unit, b.unit);
          if (whole(t)) {
            if (y.e.op !== "const" || y.e.v === 0) emit({ k: "check", c: bin("ne", y.e, num(t, 0)), why: "zero", line: lineOf(e) });
            return mk(t, bin(op === "%" ? "rem" : "div", x.e, y.e), unit, { lit });
          }
          if (op === "%") {
            // `%` on decimals is JavaScript's own.
            const r = { ...ex("math", "f64", [cvt(x.e, "f64"), cvt(y.e, "f64")], 0, "fmod"), at: { pos: e.pos, end: e.end } };
            return mk(t, cvt(ir.simplify(r), t), unit, { lit });
          }
          return err("`//` divides whole numbers.", e, "Use `/`, then `floor` or `trunc`.");
        }
        default: return err(`Stormy doesn't know \`${op}\` here.`, e);
      }
    }

    const math = (name: string, args: Ex[], at: Span): Ex => ir.simplify({ ...ex("math", "f64", args.map((a) => cvt(a, "f64")), 0, name), at: { pos: at.pos, end: at.end } });

    function call(e: Expr & { k: "call" }): Val {
      const { name, args } = e;
      const count = (n: number, how: string) => {
        if (args.length !== n) err(`\`${name}\` takes ${n === 1 ? "one value" : `${n} values`}.`, e, `Like \`${how}\`.`);
      };
      const float = (v: NumVal): NumVal => (whole(v.t) ? to(v, "f64", e) : v.t === "bool" ? err("This is true or false, not a number.", e) : v);
      if (SAME.has(name)) {
        count(1, `${name}(x)`);
        const v = soft(args[0]!);
        if (v.t === "bool") err("This is true or false, not a number.", args[0]!);
        if (whole(v.t)) return name === "abs" && v.t === "i32" ? mk("i32", un("abs", v.e), v.unit) : v;
        return mk(v.t, un(name, v.e), v.unit, { lit: v.lit, maybe: v.maybe });
      }
      if (CASTS.has(name)) {
        count(1, `${name}(x)`);
        const v = name === "f32" || name === "f64" ? soft(args[0]!) : eval1(args[0]!);
        if (name === "f32" || name === "f64") {
          if (v.t === "bool") err("This is true or false, not a number.", args[0]!);
          return mk(name, cvt(v.e, name), v.unit, { maybe: v.maybe });
        }
        const t: Num = name === "u32" ? "u32" : "i32";
        const i = cvt(v.e, t);
        if (name === "u32" || name === "i32") return mk(t, i, v.unit, v.lit ? {} : { range: whole(v.t) && v.range[0] >= 0 && v.range[1] <= 2147483647 ? v.range : rangeOf(i) });
        const width = name.endsWith("8") ? 8 : 16;
        return mk("i32", name[0] === "u" ? bin("and", i, num("i32", 2 ** width - 1)) : bin("shr", bin("shl", i, num("i32", 32 - width)), num("i32", 32 - width)), v.unit, { range: LIMITS[name as Elem]! });
      }
      if (ANGLE_IN.has(name)) {
        count(1, `${name}(a to rad)`);
        const v = soft(args[0]!);
        if (!sameUnit(v.unit, RAD)) err(`\`${name}\` takes an angle in rad, but this is ${say(v.unit)}.`, args[0]!, v.unit.name === "deg" ? `Write \`${name}(${text(args[0]!)} to rad)\`.` : "Label a plain number with `as rad`.");
        return mk("f64", math(name, [v.e], e), PLAIN, { maybe: v.maybe });
      }
      if (ANGLE_OUT.has(name) || PLAIN_IN.has(name)) {
        count(1, `${name}(x)`);
        const v = soft(args[0]!);
        if (!isPlain(v.unit)) err(`\`${name}\` takes a plain number, but this is in ${v.unit.name}.`, args[0]!, "Divide by a unit first, or write `as number`.");
        return mk("f64", math(name, [v.e], e), ANGLE_OUT.has(name) ? RAD : PLAIN, { maybe: v.maybe });
      }
      switch (name) {
        case "min": case "max": {
          if (args.length < 2) err(`\`${name}\` compares two values or more.`, e);
          const vs = evalNums(args, soft);
          return carry(vs.reduce((a, b) => {
            const [x, y, t] = pair(a, b, e);
            if (t === "bool") err("This is true or false, not a number.", e);
            const r = bin(name, x.e, y.e);
            const f = name === "min" ? Math.min : Math.max;
            return mk(t, r, oneUnit(a, b, e, "compares %a with %b"), { lit: a.lit && b.lit, range: [f(x.range[0], y.range[0]), f(x.range[1], y.range[1])] });
          }), ...vs);
        }
        case "clamp": {
          count(3, "clamp(x, lowest, highest)");
          // As the app writes it: Math.max(lowest, Math.min(highest, x)).
          const [x, lo, hi] = evalNums(args, soft) as [NumVal, NumVal, NumVal];
          const [h, y, t1] = pair(hi, x, e);
          const u1 = oneUnit(hi, x, e, "compares %a with %b");
          const [l, z, t] = pair(lo, mk(t1, bin("min", h.e, y.e), u1), e);
          if (t === "bool") err("This is true or false, not a number.", e);
          return mk(t, bin("max", l.e, z.e), oneUnit(lo, z, e, "compares %a with %b"), { maybe: x.maybe || lo.maybe || hi.maybe, range: [Math.max(l.range[0], Math.min(h.range[0], y.range[0])), Math.max(l.range[1], Math.min(h.range[1], y.range[1]))] });
        }
        case "sqrt": {
          count(1, "sqrt(x)");
          const v = float(soft(args[0]!));
          const unit = root(v.unit) ?? err(`The root of ${v.unit.name} has no unit.`, args[0]!);
          return mk(v.t, un("sqrt", v.e), unit, { lit: v.lit, maybe: v.maybe });
        }
        case "hypot": case "atan2": {
          count(2, name === "hypot" ? "hypot(x, y)" : "atan2(y, x)");
          const [a, b] = evalNums(args, soft) as [NumVal, NumVal];
          const unit = oneUnit(a, b, e, "puts %a and %b together");
          return carry(mk("f64", math(name, [a.e, b.e], e), name === "hypot" ? unit : RAD), a, b);
        }
        case "pow": {
          count(2, "pow(x, 2)");
          const [a, b] = evalNums(args, soft) as [NumVal, NumVal];
          if (!isPlain(a.unit) || !isPlain(b.unit)) err("`pow` takes plain numbers.", e, "Multiply to keep the unit: `x * x`.");
          return carry(mk("f64", math(name, [a.e, b.e], e)), a, b);
        }
        case "clz": {
          count(1, "clz(x)");
          const v = eval1(args[0]!);
          if (!whole(v.t)) err("Only whole numbers have bits to count.", args[0]!);
          return mk("i32", cvt(un("clz", v.e), "i32"), PLAIN, { range: [0, 32] });
        }
        case "pixel": {
          count(1, "pixel(x)");
          const v = float(eval1(args[0]!));
          return mk("i32", un("cvt", un("nearest", bin("max", num(v.t, 0), bin("min", v.e, num(v.t, 255)))), "i32"), PLAIN, { range: [0, 255] });
        }
        case "f32bits": {
          count(1, "f32bits(f32(x))");
          const v = eval1(args[0]!);
          if (v.t !== "f32") err("`f32bits` takes an f32.", args[0]!, "Write `f32bits(f32(x))`.");
          return mk("u32", ex("bits", "u32", [v.e]));
        }
        case "f32from": {
          count(1, "f32from(u32(x))");
          const got = eval1(args[0]!);
          const v = got.lit ? to(got, "u32", args[0]!) : got;
          if (v.t !== "u32") err("`f32from` takes a u32.", args[0]!, "Write `f32from(u32(x))`.");
          return mk("f64", cvt(ex("bits", "f32", [v.e]), "f64"));
        }
        case "grid": case "sweep": {
          count(name === "grid" ? 3 : 5, name === "grid" ? "grid(list, rows, cols)" : "sweep(list, radials, gates, next, prev)");
          const a = arrayOf(args[0]!);
          if (a.shape !== "list") err("This has rows already.", args[0]!);
          const [r, c] = evalNums(args.slice(1, 3)).map((v, i) => keep(to(v, "i32", args[i + 1]!).e, i ? "cols" : "rows")) as [Ex, Ex];
          const zero = num("i32", 0);
          const f64 = (x: Ex) => cvt(x, "f64");
          let ok = and(and(bin("ge", r, zero), bin("ge", c, zero)), bin("le", bin("mul", f64(r), f64(c)), f64(a.dims[0]!)));
          const links = args.slice(3).map((x) => {
            const l = arrayOf(x);
            if (l.shape !== "list" || l.elem !== "i32" || !l.maybe) err("The next and previous radials are lists of `i32?`.", x);
            ok = and(ok, bin("ge", l.dims[0]!, r));
            return l;
          });
          emit({ k: "check", c: ok, why: "size", line: lineOf(e) });
          return { ...a, shape: name, dims: [r, c], links: links.map((l) => l.ref), linkRoots: links.map((l) => l.roots) };
        }
        case "fill": {
          count(2, "fill(list, value)");
          const a = arrayOf(args[0]!);
          writing(a, args[0]!);
          const v = stored(a, expr(args[1]!), args[1]!);
          const n = a.dims.length === 1 ? a.dims[0]! : bin("mul", a.dims[0]!, a.dims[1]!);
          emit({ k: "fill", elem: a.elem, ref: a.ref, n, e: v });
          return { kind: "none" };
        }
        case "copy": {
          count(2, "copy(to, from)");
          const [a, b] = [arrayOf(args[0]!), arrayOf(args[1]!)];
          writing(a, args[0]!);
          if (a.shape !== "list" || b.shape !== "list") err("`copy` takes two lists.", e);
          if (a.elem !== b.elem || !sameUnit(a.unit, b.unit) || (b.maybe && !a.maybe)) err("Both lists have to be of the same type.", e);
          emit({ k: "check", c: bin("eq", a.dims[0]!, b.dims[0]!), why: "size", line: lineOf(e) });
          emit({ k: "copy", elem: a.elem, to: a.ref, from: b.ref, n: a.dims[0]! });
          return { kind: "none" };
        }
        case "tofront": {
          count(2, "tofront(list, i)");
          const a = arrayOf(args[0]!);
          writing(a, args[0]!);
          if (a.shape !== "list" || a.elem !== "u8" || a.maybe) err("`tofront` takes a list of bytes, a `[u8]`.", args[0]!);
          const i = keep(to(eval1(args[1]!), "i32", args[1]!).e, "i");
          emit({ k: "check", c: bin("inside", i, a.dims[0]!), why: "place", line: lineOf(e) });
          const id = local("i32", "front");
          emit({ k: "tofront", id, ref: a.ref, from: num("i32", 0), i });
          return mk("i32", get(id, "i32"), PLAIN, { range: [0, 255] });
        }
      }
      const fn = fns.get(name);
      if (!fn) return err(`Stormy doesn't know the function \`${name}\`.`, e, nearestName(name));
      if (args.length !== fn.params.length) err(`\`${name}\` takes ${fn.params.length === 1 ? "one value" : `${fn.params.length} values`}, but this gives it ${args.length}.`, e, fn.params.length ? `They are ${fn.params.map((p) => `\`${p.name}\``).join(", ")}.` : "");
      const gaps: Ex[] = [];
      const given = evalAll(
        args.map((a, i) => () => {
          const p = fn.params[i]!;
          if (p.type.shape === "value") {
            const v = expr(a);
            // In a layer's rules, a function that needs all its inputs gives nothing back when one is missing.
            const open = rules && !p.type.maybe && isFloat(valueType(p.type)) && v.kind === "num" && v.maybe && isFloat(v.t);
            const given = fit(v, { t: valueType(p.type), unit: p.type.unit, maybe: p.type.maybe || open }, a, `\`${p.name}\``);
            const x = open ? once(given) : given;
            if (open) gaps.push(isMissing({ ...(v as NumVal), t: x.t as Num, e: x }));
            return { exs: [x], array: null as ArrayVal | null };
          }
          const v = arrayOf(a);
          if (v.shape !== p.type.shape) err(`\`${p.name}\` is a ${p.type.shape}, but this is a ${v.shape}.`, a, p.type.shape === "list" ? "" : `Give it rows with \`${p.type.shape}(...)\`.`);
          if (v.elem !== p.type.num) err(`\`${p.name}\` holds ${p.type.num} numbers, but this holds ${v.elem}.`, a);
          if (!sameUnit(v.unit, p.type.unit)) err(`\`${p.name}\` is in ${say(p.type.unit)}, but this is in ${say(v.unit)}.`, a);
          if (v.maybe !== p.type.maybe && (v.maybe || p.out)) err(v.maybe ? `\`${p.name}\` has no missing values, but this can.` : `\`${p.name}\` can get missing values, but this can't hold them.`, a);
          if (p.out) writing(v, a);
          return { exs: [v.ref, ...v.dims, ...v.links], array: v };
        }),
        (g) => g.exs,
        (g, swap) => ({ ...g, exs: g.exs.map(swap) }),
      );
      // A function that writes an array is the only one looking at it.
      given.forEach((g, i) => {
        if (!g.array || !fn.params[i]!.out) return;
        const written = new Set(g.array.roots);
        given.forEach((h, j) => {
          // A sweep comes with its links, and those are only read.
          if (h.array && [...(j === i ? [] : h.array.roots), ...h.array.linkRoots.flat()].some((r) => written.has(r))) err(`\`${name}\` writes into this, so it can't get the same array twice.`, args[j]!);
        });
      });
      const rets = fn.returns.map((r) => local(valueType(r), name));
      emit({ k: "call", fn: name, args: given.flatMap((g) => g.exs), rets, at: { pos: e.pos, end: e.end } });
      const gap = gaps.length ? keep(gaps.reduce(ir.or), "gap") : null;
      const vals = rets.map((id, i): NumVal => {
        const [t, unit, maybe] = [f.locals[id]!.t as Num, fn.returns[i]!.unit, fn.returns[i]!.maybe];
        const v = get(id, t);
        if (!gap) return mk(t, v, unit, { maybe });
        if (t === "bool") return told(and(ir.not(gap), v), and(ir.not(gap), ir.not(v)), false);
        const float: Num = isFloat(t) ? t : "f64";
        return mk(float, sel(gap, num(float, NaN), maybe && !isFloat(t) ? err("In a layer, a whole number can't be missing.", e, "Let the function give back an f64.") : cvt(v, float)), unit, { maybe: true });
      });
      return vals.length === 0 ? { kind: "none" } : vals.length === 1 ? vals[0]! : { kind: "many", vals };
    }

    const writing = (a: ArrayVal, at: Span) => {
      if (!a.writable) err("This array is only for reading.", at, "An input that's written to is marked `out`.");
    };
    /** A value as an array keeps it. */
    const stored = (a: ArrayVal, v: Val, at: Span): Ex => {
      const e = fit(v, { t: a.elem === "f32" ? "f64" : (LOADS[a.elem] as Num), unit: a.unit, maybe: a.maybe }, at, "This array");
      const limit = LIMITS[a.elem];
      if (limit && v.kind === "num" && (v.range[0] < limit[0] || v.range[1] > limit[1]) && !(e.op === "const" && e.v >= limit[0] && e.v <= limit[1]))
        err(`This may not fit in a ${a.elem} (${limit[0]} to ${limit[1]}).`, at, `Say how: \`${a.elem}(x)\` keeps the low bits${a.elem === "u8" ? ", `pixel(x)` rounds and keeps it from 0 to 255" : ""}.`);
      return a.elem === "f32" ? cvt(e, "f32") : e;
    };

    // ── Statements ──
    const step = (s: Stmt) => attempt(() => statement(s));
    const block = (body: Stmt[]): St[] => inside(() => body.forEach(step));
    const goes = (x: Exit): void => {
      switch (x.k) {
        case "skip": {
          const l = loops.at(-1) ?? err("`skip` goes on with the next round of a loop, but there's no loop here.", x);
          return emit({ k: "break", label: l.next, at: { pos: x.pos, end: x.end } });
        }
        case "stop": {
          const l = loops.at(-1) ?? err("`stop` ends a loop, but there's no loop here.", x);
          if (l.each) err("The rounds of an `each` loop run side by side, so it can't stop early.", x, "Use `for`, or `skip`.");
          return emit({ k: "break", label: l.label, at: { pos: x.pos, end: x.end } });
        }
        case "return": {
          if (lanes) err("The rounds of an `each` loop run side by side, so it can't return.", x, "Keep the answer in a variable and return after the loop.");
          if (x.values.length !== returns.length) err(returns.length ? `\`${fnName}\` gives back ${returns.length === 1 ? "one value" : `${returns.length} values`}.` : `\`${fnName}\` doesn't say that it gives anything back.`, x, returns.length ? "" : "Add `-> f64` (or another type) after its inputs.");
          const vals = evalAll(x.values.map((v, i) => () => fit(expr(v), { t: valueType(returns[i]!), unit: returns[i]!.unit, maybe: returns[i]!.maybe }, v, "The result")), (v) => [v], (v, g) => g(v));
          return emit({ k: "return", e: vals });
        }
        case "fail": {
          let msg = program.messages.indexOf(x.text);
          if (msg < 0) msg = program.messages.push(x.text) - 1;
          return emit({ k: "fail", msg });
        }
      }
    };
    const bind = (name: string, v: Val, at: Span, changes: boolean, type: TypeNode | null) => {
      if (type && type.shape !== "value") err("An array's type comes from what makes it.", type, "Leave it out.");
      if (v.kind === "array") {
        if (changes) err("An array can't be swapped for another one.", at, "Use `let`; its elements can still change.");
        declare(name, { ...v, ref: keep(v.ref, name), dims: v.dims.map((d) => keep(d, `${name}_size`)), links: v.links }, at);
        return;
      }
      if (v.kind === "num" && v.no && (!type || type.num === "bool")) {
        declare(name, told(keep(v.e, name), keep(v.no, `${name}_not`), false), at);
        return;
      }
      let t: Num;
      let unit: Unit;
      let maybe: boolean;
      if (type) [t, unit, maybe] = [valueType(type), type.unit, type.maybe];
      else {
        if (v.kind === "missing") err("Stormy can't tell what kind of number is missing here.", at, `Say it: \`${changes ? "var" : "let"} ${name}: f64? = missing\`.`);
        const n = numeric(v, at);
        [t, unit, maybe] = [n.lit && !isPlain(n.unit) && n.t !== "f32" ? "f64" : n.t, n.unit, n.maybe];
      }
      const e = fit(v, { t, unit, maybe }, at, `\`${name}\``);
      const id = local(t, name);
      emit({ k: "set", id, e });
      const range = !changes && v.kind === "num" && whole(v.t) && whole(t) ? v.range : rangeOf(get(id, t));
      declare(name, mk(t, get(id, t), unit, { maybe, range }), at, { changes, id });
    };
    const rangeEnds = (r: Range): [Ex, Ex] => {
      const parts = r.from ? [r.from, r.to] : [r.to];
      const vs = evalNums(parts).map((v, i) => {
        if (!isPlain(v.unit) || !(v.t === "i32" || (v.lit && whole(v.t)))) err(`A loop counts in whole numbers, but this is ${isPlain(v.unit) ? NOUN[v.t] : `in ${v.unit.name}`}.`, parts[i]!, "Use `i32(...)`.");
        return to(v, "i32", parts[i]!).e;
      });
      const lo = r.from ? vs[0]! : num("i32", 0);
      let hi = vs.at(-1)!;
      if (r.through) {
        // The end is one further, and past the last whole number there's nothing.
        if (hi.op === "const" && hi.v === MOST) err(`This counts past the end of the whole numbers: ${MOST} is the last one there is.`, r.to, "Stop one earlier.");
        if (rangeOf(hi)[1] === MOST) emit({ k: "check", c: bin("ne", hi, num("i32", MOST)), why: "size", line: lineOf(r.to) });
        hi = bin("add", hi, num("i32", 1));
      }
      return [keep(lo, "from"), keep(hi, "to")];
    };
    const counter = (name: string, id: number, lo: Ex, hi: Ex, at: Span) => declare(name, mk("i32", get(id, "i32"), PLAIN, { range: [rangeOf(lo)[0], Math.max(rangeOf(lo)[0], rangeOf(hi)[1] - 1)] }), at, { lane: true });
    /** `x = min(x, e)` and its like: a value folded over the rounds of an `each` loop. */
    const folding = (s: Stmt & { k: "set" }, sym: Sym): { op: "add" | "min" | "max" | "or" | "and" | "xor"; value: Expr; negate: boolean } | null => {
      const self = (e: Expr) => e.k === "name" && e.name === sym.name;
      if (s.op) {
        const op = ({ "+": "add", "-": "add", "|": "or", "&": "and", "^": "xor" } as const)[s.op as "+"];
        return op ? { op, value: s.value, negate: s.op === "-" } : null;
      }
      const v = s.value;
      if (v.k === "call" && (v.name === "min" || v.name === "max") && v.args.length === 2) {
        const other = self(v.args[0]!) ? v.args[1]! : self(v.args[1]!) ? v.args[0]! : null;
        return other && { op: v.name, value: other, negate: false };
      }
      if (v.k === "binary" && (v.op === "or" || v.op === "and") && self(v.a)) return { op: v.op, value: v.b, negate: false };
      if (v.k === "binary" && v.op === "+" && self(v.a)) return { op: "add", value: v.b, negate: false };
      return null;
    };

    const assign = (s: Stmt & { k: "set" }) => {
      if (s.target.k === "index") {
        const a = arrayOf(s.target.of);
        writing(a, s.target.of);
        const target = s.target;
        const place = spot(a, target.at, target);
        if (place.there) err("This radial can be missing, so there may be nowhere to write.", target, "Settle it first: `let q = v.next[r] else skip`.");
        const mark = out.length;
        let v = expr(s.value);
        // The place and what was in it come first, whatever the value does.
        if (s.op) {
          const old = sure(element(a, place.i), target);
          v = operate(s.op, { ...old, e: early(mark, old.e, "before") }, sure(v, s.value), { ...span(s), a: target, b: s.value });
        }
        const e = stored(a, v, s.value);
        return emit({ k: "store", elem: a.elem, ref: early(mark, a.ref, "to"), i: early(mark, place.i, "place"), e, at: span(s) });
      }
      const name = (s.target as Expr & { k: "name" }).name;
      const sym = find(name) ?? err(`Stormy doesn't know \`${name}\`.`, s.target, `Make it first: \`var ${name} = ...\`.`);
      if (sym.val.kind === "broken") throw new Reported();
      if (sym.isSum) {
        if (s.op !== "+" && s.op !== "-") err("A `sum` can only be added to.", s, `Write \`${name} += ...\`.`);
        const val = sym.val as NumVal;
        const e = fit(expr(s.value), { t: val.t, unit: val.unit, maybe: false }, s.value, `\`${name}\``);
        if (lanes) lanes.folded.set(sym, s);
        return emit({ k: "sumadd", id: sym.id, e: s.op === "-" ? un("neg", e) : e, at: span(s) });
      }
      if (sym.val.kind === "array") err(`\`${name}\` is an array.`, s.target, `Change a place in it: \`${name}[i] = ...\`.`);
      if (!sym.changes) err(`\`${name}\` can't change.`, s.target, globals.has(name) ? "" : `Make it with \`var\` instead of \`let\`.`);
      const val = sym.val as NumVal;
      const want = { t: val.t, unit: val.unit, maybe: val.maybe };
      if (lanes && !sym.lane) {
        const fold = folding(s, sym);
        if (sym.state || !fold) return err(`Every round of this \`each\` loop would write \`${name}\` at once.`, s, "Only `+=`, `x = min(x, ...)`, `max`, `or` and `and` can gather a value over the rounds.");
        if (fold.op === "add" && isFloat(val.t)) err(`Decimals added up in an \`each\` loop go in lanes, so the order matters.`, s, `Make it a sum: \`sum ${name}\` instead of \`var ${name} = 0.0\`.`);
        if (val.maybe) err("A value that can be missing can't be gathered.", s);
        const e = fold.op === "or" && val.t === "bool" ? truth(fold.value) : fit(expr(fold.value), want, fold.value, `\`${name}\``);
        lanes.folded.set(sym, s);
        return emit({ k: "reduce", op: fold.op, id: sym.id, e: fold.negate ? un("neg", e) : e, at: span(s) });
      }
      let v: Val;
      if (s.op) {
        const [a, b] = evalNums([s.target, s.value]) as [NumVal, NumVal];
        v = operate(s.op, a, b, { ...span(s), a: s.target, b: s.value });
      } else v = expr(s.value);
      if (v.kind === "num" && isFloat(v.t) && whole(val.t) && !v.lit) err(`\`${name}\` is a whole number, but this is a decimal one.`, s.value, `Start it as a decimal: \`var ${name} = 0.0\`, or use \`i32(...)\`.`);
      const e = fit(v, want, s.value, `\`${name}\``);
      emit(sym.state ? { k: "gset", name: sym.state, e } : { k: "set", id: sym.id, e });
    };
    const span = (s: Span): Span => ({ pos: s.pos, end: s.end });

    function statement(s: Stmt): void {
      switch (s.k) {
        case "let": {
          const first = s.names[0]!;
          if (s.value.k === "new") return makeArray(s, s.value);
          let v: Val;
          try {
            v = expr(s.value);
          } catch (x) {
            // The names exist, so later lines aren't blamed for this one.
            for (const n of s.names) attempt(() => declare(n.name, BROKEN, n));
            throw x;
          }
          if (s.names.length > 1) {
            if (v.kind !== "many" || v.vals.length !== s.names.length) return err(`This makes ${s.names.length} names, but there ${v.kind === "many" ? `are ${v.vals.length} values` : "is one value"}.`, s.value);
            if (s.otherwise) err("Each of these needs its own `else`.", s.otherwise);
            v.vals.forEach((x, i) => bind(s.names[i]!.name, x, s.names[i]!, s.changes, null));
            return;
          }
          if (s.otherwise) {
            if (v.kind === "array") {
              if (!v.present) return err("This is always there, so the `else` never happens.", s.otherwise);
              const c = v.present;
              emit({ k: "if", c: ir.not(c), a: inside(() => goes(s.otherwise!)), b: [] });
              v = { ...v, present: null };
            } else {
              const n = numeric(v, s.value);
              if (!n.maybe) err("This is never missing, so the `else` never happens.", s.otherwise);
              const kept = { ...n, e: keep(n.e, first.name) };
              emit({ k: "if", c: isMissing(kept), a: inside(() => goes(s.otherwise!)), b: [] });
              v = { ...kept, maybe: false };
            }
          }
          bind(first.name, v, s.value, s.changes, s.type);
          return;
        }
        case "sum": {
          const t = s.type ? valueType(s.type) : "f64";
          if (!isFloat(t)) err("A `sum` adds up decimals (f64 or f32).", s, "Whole numbers can use `var`.");
          if (lanes) err("Make the sum before the `each` loop.", s);
          const id = local(t, s.name, s.lanes);
          emit({ k: "sumnew", id });
          declare(s.name, mk(t, get(id, t), s.type?.unit ?? PLAIN), s, { changes: true, id, isSum: true });
          return;
        }
        case "set": return assign(s);
        case "do": {
          const v = expr(s.value);
          if (s.value.k !== "call" || BUILTINS.has(s.value.name)) if (v.kind !== "none") err("This works out a value and then forgets it.", s.value, "Keep it with `let`.");
          return;
        }
        case "if": {
          const c = truth(s.cond);
          const a = block(s.then);
          return emit({ k: "if", c, a, b: block(s.else) });
        }
        case "ifLet": {
          const v = expr(s.value);
          let c: Ex;
          let kept: Val;
          if (v.kind === "array") {
            if (!v.present) return err("This is always there.", s.value, "Use `let`.");
            [c, kept] = [v.present, { ...v, present: null }];
          } else {
            const n = numeric(v, s.value);
            if (!n.maybe) err("This is never missing.", s.value, "Use `let`.");
            const e = keep(n.e, s.name);
            [c, kept] = [isFloat(n.t) ? bin("eq", e, e) : bin("ge", e, num("i32", 0)), { ...n, e, maybe: false }];
          }
          const a = inside(() => {
            declare(s.name, kept, s);
            s.then.forEach(step);
          });
          return emit({ k: "if", c, a, b: block(s.else) });
        }
        case "while": {
          const l: Loop = { label: label(), next: label(), each: false };
          loops.push(l);
          const body = inside(() => {
            if (s.cond) {
              const c = truth(s.cond);
              emit({ k: "if", c, a: [], b: [{ k: "break", label: l.label }] });
            }
            const rest = block(s.body);
            emit({ k: "block", label: l.next, body: rest });
          });
          loops.pop();
          return emit({ k: "loop", label: l.label, body });
        }
        case "for": {
          const [lo, hi] = rangeEnds(s.range);
          let by = 1;
          if (s.step) {
            const v = eval1(s.step);
            if (v.e.op !== "const" || !whole(v.t) || v.e.v < 1) err("The step of a `for` is a whole number written out, 1 or more.", s.step, "Use `while` for anything else.");
            by = to(v, "i32", s.step).e.v;
          }
          const l: Loop = { label: label(), next: label(), each: false };
          const id = local("i32", s.name);
          loops.push(l);
          const body = inside(() => {
            counter(s.name, id, lo, hi, s);
            s.body.forEach(step);
          });
          loops.pop();
          return emit({ k: "for", id, lo, hi, step: by, label: l.label, next: l.next, body });
        }
        case "each": {
          if (lanes) err("An `each` loop can't hold another one.", s, "Use `for` for the inner or the outer one.");
          const [lo, hi] = rangeEnds(s.range);
          const l: Loop = { label: -1, next: label(), each: true };
          const id = local("i32", s.name);
          loops.push(l);
          lanes = { folded: new Map(), read: new Map() };
          const mine = lanes;
          let body: St[];
          try {
            body = inside(() => {
              counter(s.name, id, lo, hi, s);
              s.body.forEach(step);
            });
          } finally {
            lanes = null;
            loops.pop();
          }
          for (const [sym, at] of mine.read) {
            if (mine.folded.has(sym)) err(`\`${sym.name}\` is still being gathered here, a different part in each lane.`, at, "Read it after the loop.");
          }
          const sums = [...mine.folded.keys()].filter((x) => x.isSum).map((x) => f.locals[x.id]!.sum!);
          if (new Set([...sums, ...(s.lanes && sums.length ? [s.lanes] : [])]).size > 1) err("The sums in this loop have different numbers of lanes.", s);
          return emit({ k: "each", id, lo, hi, lanes: sums[0] ?? s.lanes, next: l.next, body, at: { pos: s.pos, end: s.end } });
        }
        case "rules": return pick(s);
        default: return goes(s);
      }
    }

    /**
     * A layer's rules for one gate (layer.ts): 0 paints nothing, 1 says that
     * it can't be told, and the first rule that's true gives its number + 2,
     * with `UNSURE` on top when one before it can't be told.
     */
    const pick = (s: Stmt & { k: "rules" }) => {
      rules = true;
      const found: { yes: Ex; no: Ex; code: number }[] = [];
      let n = 0;
      for (const p of s.parts) {
        if (p.k === "let") {
          step(p);
          continue;
        }
        const code = p.color === "none" ? 0 : 2 + n;
        n++;
        attempt(() => {
          const v = verdict(p.where);
          found.push({ yes: keep(v.yes, "yes"), no: keep(v.no, "no"), code });
        });
      }
      rules = false;
      const of = (v: number) => num("i32", v);
      let got = of(0);
      for (const { yes, no, code } of found.reverse()) {
        // Not to be told: a later rule still paints, but it might have been this one. What may have been hidden isn't painted.
        const rest = keep(got, "rest");
        const open = code ? sel(bin("lt", rest, of(2)), of(1), ir.or(rest, of(UNSURE))) : sel(bin("eq", rest, of(0)), of(0), of(1));
        got = sel(yes, of(code), sel(no, rest, open));
      }
      const last = keep(got, "got");
      const quiet = eval1(s.quiet);
      const a = expr(s.out);
      if (a.kind !== "num" || a.e.op !== "load") return;
      // Where there's no echo, nothing is missing either.
      const told = sel(bin("eq", last, of(1)), of(0), and(last, of(UNSURE - 1)));
      emit({ k: "store", elem: "u8", ref: a.e.a[0]!, i: a.e.a[1]!, e: sel(bin("ne", quiet.e, of(0)), told, last), at: span(s) });
    };

    const makeArray = (s: Stmt & { k: "let" }, e: Expr & { k: "new" }) => {
      if (loops.length) err("A new array inside a loop would pile up until the function ends.", e, "Make it before the loop.");
      if (s.changes) err("An array can't be swapped for another one.", s, "Use `let`; its elements can still change.");
      if (s.names.length > 1 || s.type || s.otherwise) err("A new array gets one name and no type: `let name = new f32[n]`.", s);
      const elem = elemType(e.elem);
      const n = keep(to(eval1(e.count), "i32", e.count).e, `${s.names[0]!.name}_size`);
      const id = local("ref", s.names[0]!.name);
      emit({ k: "new", id, elem, count: n, line: lineOf(e) });
      declare(s.names[0]!.name, { kind: "array", shape: "list", elem, unit: e.elem.unit, maybe: e.elem.maybe, ref: get(id, "ref"), dims: [n], links: [], roots: [`${s.names[0]!.name}#${id}`], linkRoots: [], writable: true, present: null }, s.names[0]!);
      if (e.elem.maybe) emit({ k: "fill", elem, ref: get(id, "ref"), n, e: elem === "f32" ? num("f32", NaN) : missingOf(LOADS[elem] as Num) });
    };

    const nearestName = (name: string): string => {
      if (reads.includes(name)) return `A function only sees its own inputs: add one for \`${name}\`, and give it between the \`( )\`.`;
      const all = [...reads, ...scopes.flatMap((s) => [...s.keys()]), ...globals.keys(), ...fns.keys(), ...BUILTINS].filter((n) => !n.includes("$"));
      const close = all.find((n) => n.toLowerCase() === name.toLowerCase()) ?? all.find((n) => Math.abs(n.length - name.length) < 2 && n.length > 2 && distance(n, name) < 2);
      return close ? `Did you mean \`${close}\`?` : "";
    };

    return { f, param, step, expr, eval1, fit, emit, declare, inside, counter, local, label, element, stored, scopes: () => scopes, reset: () => (scopes = [new Map()]) };
  }

  function valueType(t: TypeNode): Num {
    if (t.shape !== "value") return err("An array can't be used here.", t);
    if (LIMITS[t.num as Elem]) return err(`\`${t.num}\` is for keeping numbers in arrays.`, t, "A value on its own is an `i32`.");
    if (t.maybe && (t.num === "bool" || t.num === "u32")) return err(`A ${t.num} can't be missing.`, t, "Use `i32?`, `f32?` or `f64?`.");
    return t.num as Num;
  }
  function elemType(t: TypeNode): Elem {
    if (t.num === "bool") return err("An array can't hold true or false.", t, "Use `u8` with 0 and 1.");
    if (t.maybe && t.num.startsWith("u")) return err(`A ${t.num} can't be missing: all its values are numbers.`, t, "Use a signed kind (missing is kept as -1) or a decimal one.");
    return t.num;
  }

  // ── The whole file ──
  for (const it of items)
    attempt(() => {
      if (it.k !== "fn") return;
      if (BUILTINS.has(it.name)) err(`\`${it.name}\` is one of Stormy's own functions.`, it.nameSpan, "Pick another name.");
      if (it.exported && ["hold", "read", "room"].includes(it.name)) err(`\`${it.name}\` is what a job calls to hold arrays.`, it.nameSpan, "Pick another name.");
      if (fns.has(it.name)) err(`There are two functions called \`${it.name}\`.`, it.nameSpan);
      fns.set(it.name, it);
    });
  const init = context(INIT_NAME, []);
  const global = (name: string, s: Partial<Sym>, val: Val, at: Span) => {
    if (globals.has(name) || fns.has(name)) err(`There's already a ${fns.has(name) ? "function called " : ""}\`${name}\`.`, at, "Pick another name.");
    globals.set(name, { name, val, changes: false, id: -1, state: "", isSum: false, lane: false, ...s });
  };
  for (const [name, v] of [["pi", Math.PI], ["infinity", Infinity]] as const) globals.set(name, { name, val: mk("f64", num("f64", v), PLAIN, { lit: true }), changes: false, id: -1, state: "", isSum: false, lane: false });
  /** A constant: a value that's known before the program runs. */
  const known = (e: Expr, type: TypeNode | null, name: string): NumVal => {
    const c = context(name, []);
    const v = c.expr(e);
    const n = v.kind === "num" ? v : err("A constant is one number.", e);
    const t = type ? valueType(type) : n.t;
    const value = type ? c.fit(v, { t, unit: type.unit, maybe: type.maybe }, e, `\`${name}\``) : n.e;
    if (value.op !== "const") return err("This isn't known before the program runs.", e);
    return mk(t, value, type?.unit ?? n.unit, { lit: true });
  };
  for (const it of items) {
    if (it.k === "fn") continue;
    attempt(() => {
      if (it.k === "const") return global(it.name, {}, known(it.value, it.type, it.name), it);
      if (it.k === "state") {
        const v = { ...known(it.value, it.type, it.name), lit: false };
        program.states.push({ name: it.name, t: v.t, init: v.e.v });
        return global(it.name, { changes: true, state: it.name }, { ...v, range: rangeOf(get(0, v.t)) }, it);
      }
      const elem = elemType(it.type);
      const n = it.values ? it.values.length : known(it.count!, null, it.name).e.v;
      if (n < 1 || n > 1 << 20) err("A table holds from 1 to about a million numbers.", it.count ?? it);
      const array: ArrayVal = { kind: "array", shape: "list", elem, unit: it.type.unit, maybe: it.type.maybe, ref: ex("table", "ref", [], 0, it.name), dims: [num("i32", n)], links: [], roots: [it.name], linkRoots: [], writable: false, present: null };
      program.tables.push({ name: it.name, elem, count: n });
      if (it.values)
        it.values.forEach((v, i) => {
          const e = init.stored(array, init.expr(v), v);
          init.emit({ k: "store", elem, ref: array.ref, i: num("i32", i), e });
        });
      else {
        const id = init.local("i32", it.index);
        const body = init.inside(() => {
          init.counter(it.index, id, num("i32", 0), num("i32", n), it);
          const e = init.stored(array, init.expr(it.value!), it.value!);
          init.emit({ k: "store", elem, ref: array.ref, i: get(id, "i32"), e });
        });
        init.emit({ k: "for", id, lo: num("i32", 0), hi: num("i32", n), step: 1, label: init.label(), next: init.label(), body });
      }
      global(it.name, {}, array, it);
    });
  }
  if (init.f.body.length) program.fns.set(INIT_NAME, init.f);

  for (const fn of fns.values()) {
    const at = errors.length;
    attempt(() => {
      const f = lower({ ...fn, span: fn }, (cx) => fn.body.forEach(cx.step));
      if (fn.returns.length && errors.length === at && canFallOff(f.body)) err(`\`${fn.name}\` can reach its end without giving anything back.`, fn.nameSpan, "Add a `return`.");
      program.fns.set(fn.name, f);
      if (fn.exported)
        signatures.push({
          name: fn.name,
          doc: fn.doc,
          params: fn.params.map((p) => ({ name: p.name, shape: p.type.shape, num: p.type.num, unit: p.type.unit.name, maybe: p.type.maybe, out: p.out })),
          returns: fn.returns.map((r) => ({ num: r.num, unit: r.unit.name, maybe: r.maybe })),
        });
    });
  }
  return { program, signatures };
}

const INIT_NAME = ir.INIT;

/** Whether these steps can change what a value before them read. */
const changesMemory = (body: St[]): boolean => {
  let found = false;
  ir.walk(body, (s) => {
    if (s.k === "call" || s.k === "tofront") found = true;
  });
  return found;
};

const readsMemory = (e: Ex): boolean => e.op === "load" || e.op === "gget" || e.op === "sumget" || e.a.some(readsMemory);

/** Whether running can get past the end of these statements. */
export function canFallOff(body: readonly St[]): boolean {
  const last = body.at(-1);
  if (!last) return true;
  if (last.k === "return" || last.k === "fail" || last.k === "break") return false;
  if (last.k === "if") return canFallOff(last.a) || canFallOff(last.b);
  if (last.k === "loop") return breaksTo(last.body, last.label);
  if (last.k === "block") return canFallOff(last.body) || breaksTo(last.body, last.label);
  return true;
}

export function breaksTo(body: readonly St[], label: number): boolean {
  let found = false;
  ir.walk(body, (s) => {
    if (s.k === "break" && s.label === label) found = true;
  });
  return found;
}

/** How many letters apart two names are. */
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = row[j]!;
      row[j] = Math.min(up + 1, row[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return row[b.length]!;
}
