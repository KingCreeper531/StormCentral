/**
 * The compiler's own form of a program, between the source and the two outputs.
 * Expressions are trees of operations on typed values without units (the checker
 * has done its work by then); statements keep the shape of the source, because
 * both WebAssembly and JavaScript have `if`, blocks and loops too.
 *
 * Every expression is free of side effects except `tee`, which also sets a
 * local, and may be evaluated early or twice. A place in an array is always
 * checked by a `check` statement before the `load` or `store` that uses it.
 */
import type { Elem } from "./ast";
import type { Span } from "./errors";

/** `ref` is where an array starts: an address in WebAssembly, a typed array in JavaScript. */
export type Ty = "i32" | "u32" | "f32" | "f64" | "bool" | "ref" | "v128";

export interface Ex {
  op: string;
  t: Ty;
  a: readonly Ex[];
  /** A constant's value, a local's number, a memory offset or a lane. */
  v: number;
  /** An array's element type, a math function, a global's name, or a vector constant. */
  s: string;
  /** Where it came from, for operations that can turn out impossible later. */
  at?: Span;
}

export type St =
  | { k: "set"; id: number; e: Ex }
  | { k: "gset"; name: string; e: Ex }
  | { k: "store"; elem: Elem; ref: Ex; i: Ex; e: Ex; at?: Span }
  /** Stops the program when `c` is false: a place outside its array, or a division by zero. */
  | { k: "check"; c: Ex; why: Why; line: number }
  | { k: "if"; c: Ex; a: St[]; b: St[] }
  | { k: "block"; label: number; body: St[] }
  | { k: "break"; label: number; at?: Span }
  /** Runs until a `break` out of `label`. */
  | { k: "loop"; label: number; body: St[] }
  /** `id` from `lo` while under `hi`. `break` out of `next` goes on with the next round. */
  | { k: "for"; id: number; lo: Ex; hi: Ex; step: number; label: number; next: number; body: St[] }
  /** The same, several at a time; `lanes` is 4, 8 or 16. */
  | { k: "each"; id: number; lo: Ex; hi: Ex; lanes: number; next: number; body: St[]; at: Span }
  /** Inside `each`: folds a lane's value into a plain local. */
  | { k: "reduce"; op: "add" | "min" | "max" | "or" | "and" | "xor"; id: number; e: Ex; at?: Span }
  /** A `sum`: set to zero, and added to (in the pile of the lane that adds). */
  | { k: "sumnew"; id: number }
  | { k: "sumadd"; id: number; e: Ex; at?: Span }
  | { k: "call"; fn: string; args: Ex[]; rets: number[]; at: Span }
  | { k: "return"; e: Ex[] }
  | { k: "fail"; msg: number }
  | { k: "new"; id: number; elem: Elem; count: Ex; line: number }
  | { k: "fill"; elem: Elem; ref: Ex; n: Ex; e: Ex }
  | { k: "copy"; elem: Elem; to: Ex; from: Ex; n: Ex }
  /** Takes byte `i` out of the list that starts at `from`, moves the ones before it up by one, and puts it in front. `id` gets the byte. */
  | { k: "tofront"; id: number; ref: Ex; from: Ex; i: Ex }
  /** WebAssembly only: an instruction that writes memory. */
  | { k: "mem"; op: string; a: Ex[]; v: number; lane: number };

export type Why = "place" | "zero" | "size";

export interface Local {
  t: Ty;
  name: string;
  /** A sum's number of piles. */
  sum?: number;
}

export interface FnIR {
  name: string;
  exported: boolean;
  /** The locals that hold the inputs, in order. */
  params: number[];
  rets: Ty[];
  locals: Local[];
  body: St[];
  labels: number;
}

export interface StateIR {
  name: string;
  t: Ty;
  init: number;
}

export interface TableIR {
  name: string;
  elem: Elem;
  count: number;
}

export interface ModuleIR {
  fns: Map<string, FnIR>;
  states: StateIR[];
  tables: TableIR[];
  /** The texts after `fail`. */
  messages: string[];
}

/** Fills the tables, once, before anything else runs. */
export const INIT = "$init";

export const SIZE: Record<Elem, number> = { u8: 1, i8: 1, u16: 2, i16: 2, i32: 4, u32: 4, f32: 4, f64: 8 };
/** What reading an element gives. */
export const LOADS: Record<Elem, Ty> = { u8: "i32", i8: "i32", u16: "i32", i16: "i32", i32: "i32", u32: "u32", f32: "f32", f64: "f64" };

/** `inside(i, n)`: 0 ≤ i < n in one comparison, both i32. */
const COMPARISONS = new Set(["eq", "ne", "lt", "le", "gt", "ge", "inside"]);
export const isComparison = (op: string) => COMPARISONS.has(op);
export const isFloat = (t: Ty) => t === "f64" || t === "f32";

export const ex = (op: string, t: Ty, a: readonly Ex[] = [], v = 0, s = ""): Ex => ({ op, t, a, v, s });
export const num = (t: Ty, v: number) => ex("const", t, [], t === "u32" ? v >>> 0 : t === "i32" ? v | 0 : t === "f32" ? Math.fround(v) : v);
export const bool = (v: boolean) => ex("const", "bool", [], v ? 1 : 0);
export const get = (id: number, t: Ty) => ex("get", t, [], id);
export const bin = (op: string, a: Ex, b: Ex, t: Ty = isComparison(op) ? "bool" : a.t) => simplify(ex(op, t, [a, b]));
export const un = (op: string, a: Ex, t: Ty = a.t) => simplify(ex(op, t, [a]));
export const cvt = (a: Ex, t: Ty) => (a.t === t ? a : simplify(ex("cvt", t, [a])));
export const sel = (c: Ex, a: Ex, b: Ex) => simplify(ex("sel", a.t, [c, a, b]));
export const not = (a: Ex) => un("not", a);
export const and = (a: Ex, b: Ex) => bin("and", a, b);
export const or = (a: Ex, b: Ex) => bin("or", a, b);

const isConst = (e: Ex) => e.op === "const";
export const isNum = (e: Ex, v: number) => e.op === "const" && Object.is(e.v, v);

/** Ties go to the even neighbor, as WebAssembly's `nearest` and Uint8ClampedArray do. */
export function nearest(x: number): number {
  if (!Number.isFinite(x) || Math.abs(x) >= 4503599627370496) return x;
  const f = Math.floor(x);
  const d = x - f;
  const r = d < 0.5 ? f : d > 0.5 ? f + 1 : f % 2 === 0 ? f : f + 1;
  return r === 0 && (x < 0 || Object.is(x, -0)) ? -0 : r;
}
/** To a whole number the way WebAssembly's saturating conversion does: cut off, kept in range, "not a number" is 0. */
export const toI32 = (x: number) => (x > 2147483647 ? 2147483647 : x < -2147483648 ? -2147483648 : x | 0);
export const toU32 = (x: number) => (x >= 4294967295 ? 4294967295 : x > 0 ? Math.floor(x) >>> 0 : 0);

const MATH: Record<string, (...x: number[]) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2,
  exp: Math.exp, log: Math.log, log2: Math.log2, log10: Math.log10, pow: Math.pow, hypot: Math.hypot, fmod: (a, b) => a! % b!,
};
export const MATH_NAMES = Object.keys(MATH);

/** One operation on known numbers, or null when it can't be done ahead of time. */
export function evaluate(op: string, t: Ty, from: Ty, s: string, x: number[]): number | null {
  const [a = 0, b = 0, c = 0] = x;
  const whole = (v: number) => (t === "u32" ? v >>> 0 : v | 0);
  const float = (v: number) => (t === "f32" ? Math.fround(v) : v);
  if (isComparison(op)) return Number(op === "eq" ? a === b : op === "ne" ? a !== b : op === "lt" ? a < b : op === "le" ? a <= b : op === "gt" ? a > b : op === "ge" ? a >= b : a >>> 0 < b >>> 0);
  if (op === "sel") return a ? b : c;
  if (op === "cvt") {
    if (t === "bool") return Number(a !== 0);
    if (isFloat(t)) return float(a);
    return isFloat(from) ? (t === "u32" ? toU32(a) : toI32(a)) : whole(a);
  }
  if (t === "bool") return op === "and" ? a & b : op === "or" ? a | b : op === "xor" ? a ^ b : op === "not" ? 1 - a : null;
  if (t === "i32" || t === "u32") {
    switch (op) {
      case "add": return whole(a + b);
      case "sub": return whole(a - b);
      case "mul": return whole(Math.imul(a, b));
      case "div": return b === 0 ? null : whole(Math.trunc(a / b));
      case "rem": return b === 0 ? null : whole(a % b);
      case "and": return whole(a & b);
      case "or": return whole(a | b);
      case "xor": return whole(a ^ b);
      case "shl": return whole(a << b);
      case "shr": return t === "u32" ? a >>> b : a >> b;
      case "neg": return whole(-a);
      case "abs": return whole(Math.abs(a));
      case "min": return Math.min(a, b);
      case "max": return Math.max(a, b);
      case "clz": return Math.clz32(a);
      default: return null;
    }
  }
  if (isFloat(t)) {
    switch (op) {
      case "add": return float(a + b);
      case "sub": return float(a - b);
      case "mul": return float(a * b);
      case "div": return float(a / b);
      case "min": return Math.min(a, b);
      case "max": return Math.max(a, b);
      case "neg": return -a;
      case "abs": return Math.abs(a);
      case "sqrt": return float(Math.sqrt(a));
      case "floor": return Math.floor(a);
      case "ceil": return Math.ceil(a);
      case "trunc": return Math.trunc(a);
      case "nearest": return nearest(a);
      case "round": return Math.round(a);
      case "copysign": return Object.is(Math.sign(b), -0) || b < 0 ? -Math.abs(a) : Math.abs(a);
      case "math": return MATH[s]!(...x);
      default: return null;
    }
  }
  return null;
}

/** The value of a comparison between these ranges, when it's the same everywhere in them. */
function decide(op: string, a: [number, number], b: [number, number]): boolean | null {
  if (op === "lt") return a[1] < b[0] ? true : a[0] >= b[1] ? false : null;
  if (op === "ge") return a[0] >= b[1] ? true : a[1] < b[0] ? false : null;
  if (op === "gt") return decide("lt", b, a);
  if (op === "le") return decide("ge", b, a);
  if (op === "inside") return a[0] >= 0 && b[0] >= 0 && a[1] < b[0] ? true : null;
  return null;
}

type Limits = [number, number];
const ALL: Record<string, Limits> = { u32: [0, 4294967295], i32: [-2147483648, 2147483647] };

/** What `a op b` can be, from what its two sides can be. */
export function rangeAfter(op: string, t: Ty, a: Limits, b: Limits): Limits {
  const all = ALL[t] ?? ALL.i32!;
  const fits = (lo: number, hi: number): Limits => (lo >= all[0] && hi <= all[1] ? [lo, hi] : all);
  switch (op) {
    case "add": return fits(a[0] + b[0], a[1] + b[1]);
    case "sub": return fits(a[0] - b[1], a[1] - b[0]);
    case "min": return [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
    case "max": return [Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    case "and": return a[0] >= 0 && b[0] >= 0 ? [0, Math.min(a[1], b[1])] : a[0] >= 0 ? [0, a[1]] : b[0] >= 0 ? [0, b[1]] : all;
    // The most either side can reach, filled with ones.
    case "or": case "xor": return a[0] >= 0 && b[0] >= 0 ? [0, 2 ** (32 - Math.clz32(Math.max(a[1], b[1]))) - 1] : all;
    case "shr": return a[0] >= 0 && b[0] === b[1] ? [Math.floor(a[0] / 2 ** (b[0] & 31)), Math.floor(a[1] / 2 ** (b[0] & 31))] : a[0] >= 0 ? [0, a[1]] : all;
    case "shl": return a[0] >= 0 && b[0] === b[1] ? fits(a[0] * 2 ** (b[0] & 31), a[1] * 2 ** (b[0] & 31)) : all;
    default: return all;
  }
}

/** What a whole number can be, worked out from how it was made (a byte is 0 to 255). */
export function rangeOf(e: Ex): Limits {
  const all = ALL[e.t] ?? ALL.i32!;
  switch (e.op) {
    case "const": return [e.v, e.v];
    case "load": return e.s === "u8" ? [0, 255] : e.s === "i8" ? [-128, 127] : e.s === "u16" ? [0, 65535] : e.s === "i16" ? [-32768, 32767] : all;
    case "cvt": {
      const from = e.a[0]!;
      if (from.t === "bool") return [0, 1];
      if (from.t !== "i32" && from.t !== "u32") return all;
      const r = rangeOf(from);
      return r[0] >= all[0] && r[1] <= all[1] ? r : all;
    }
    case "sel": {
      const [a, b] = [rangeOf(e.a[1]!), rangeOf(e.a[2]!)];
      return [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
    }
    default: return e.a.length === 2 && !isFloat(e.t) ? rangeAfter(e.op, e.t, rangeOf(e.a[0]!), rangeOf(e.a[1]!)) : all;
  }
}

/** Whether an f64 holds a value an f32 can hold too, and that f32. */
export function asF32(e: Ex): Ex | null {
  if (e.op === "cvt" && e.a[0]!.t === "f32") return e.a[0]!;
  if (isConst(e) && (Object.is(Math.fround(e.v), e.v) || Number.isNaN(e.v))) return num("f32", e.v);
  return null;
}

/** Whether `x` is exactly 2, 4, 8, 0.5 and so on (its logarithm is rounded, so that alone can't tell). */
function isPowerOf2(x: number): boolean {
  const k = Math.round(Math.log2(x));
  return Math.abs(k) < 100 && 2 ** k === x;
}

/** One step of tidying: known numbers worked out, and shapes that have a shorter form with the very same answer. */
export function simplify(e: Ex): Ex {
  const [a, b, c] = e.a as [Ex, Ex, Ex];
  if (e.a.length && e.a.every(isConst) && e.op !== "load" && e.t !== "v128" && e.t !== "ref") {
    const v = evaluate(e.op, e.t, a.t, e.s, e.a.map((x) => x.v));
    if (v !== null) return { ...num(e.t, v), ...(e.at && { at: e.at }) };
  }
  const whole = e.t === "i32" || e.t === "u32";
  switch (e.op) {
    case "add":
      if (whole) {
        if (isConst(a) && !isConst(b)) return simplify(ex("add", e.t, [b, a]));
        if (isNum(b, 0)) return a;
        // 0 - x + y
        if (a.op === "neg" && b.op !== "neg") return ex("sub", e.t, [b, a.a[0]!]);
        if (b.op === "neg") return simplify(ex("sub", e.t, [a, b.a[0]!]));
        // (x + 1) + 2, and x - 1 as x + -1 further down.
        if (isConst(b) && a.op === "add" && isConst(a.a[1]!)) return simplify(ex("add", e.t, [a.a[0]!, num(e.t, a.a[1]!.v + b.v)]));
      } else if (isFloat(e.t)) {
        // A whole number is never -0, so adding zero changes nothing.
        if (isNum(a, 0) && b.op === "cvt" && !isFloat(b.a[0]!.t)) return b;
        if (isNum(b, 0) && a.op === "cvt" && !isFloat(a.a[0]!.t)) return a;
      }
      break;
    case "sub":
      if (whole && isConst(b)) return simplify(ex("add", e.t, [a, num(e.t, -b.v)]));
      if (whole && isNum(a, 0)) return ex("neg", e.t, [b]);
      break;
    case "mul":
      if (whole && isConst(a) && !isConst(b)) return simplify(ex("mul", e.t, [b, a]));
      if (isNum(b, 1)) return a;
      if (isNum(a, 1)) return b;
      if (whole && isNum(b, 0)) return b;
      break;
    case "div":
      if (isNum(b, 1)) return a;
      // The lowest i32 has no opposite: it stays as it is, in both outputs.
      if (e.t === "i32" && isNum(b, -1)) return un("neg", a);
      // Halving is exact, and so is multiplying by the exact inverse.
      if (!whole && isConst(b) && isPowerOf2(Math.abs(b.v))) return simplify(ex("mul", e.t, [a, num(e.t, 1 / b.v)]));
      break;
    case "rem":
      if (e.t === "i32" && isNum(b, -1)) return num("i32", 0);
      break;
    case "shl":
    case "shr":
      if (isNum(b, 0)) return a;
      break;
    case "and":
      if (e.t === "bool") {
        if (isConst(a)) return a.v ? b : a;
        if (isConst(b)) return b.v ? a : b;
      } else if (whole && isConst(b)) {
        const r = rangeOf(a);
        if (r[0] >= 0 && b.v >= 0 && Number.isInteger(Math.log2(b.v + 1)) && r[1] <= b.v) return a;
      }
      break;
    case "or":
      if (e.t === "bool") {
        if (isConst(a)) return a.v ? a : b;
        if (isConst(b)) return b.v ? b : a;
      } else if (whole && isNum(b, 0)) return a;
      break;
    case "not":
      if (a.op === "not") return a.a[0]!;
      // Not for order comparisons of floats: they're all false with "not a number".
      if (a.op === "eq" || a.op === "ne") return { ...a, op: a.op === "eq" ? "ne" : "eq" };
      if (isComparison(a.op) && a.op !== "inside" && !isFloat(a.a[0]!.t)) return { ...a, op: ({ lt: "ge", ge: "lt", gt: "le", le: "gt" } as Record<string, string>)[a.op]! };
      break;
    case "sel":
      if (isConst(a)) return a.v ? b : c;
      // Between two f32s: chosen as f32s, which take half the room.
      if (e.t === "f64" && !(isConst(b) && isConst(c)) && asF32(b) && asF32(c)) return ex("cvt", "f64", [simplify(ex("sel", "f32", [a, asF32(b)!, asF32(c)!]))]);
      break;
    case "cvt":
      if (a.t === e.t) return a;
      // f32(f64 sum of two f32s) is the f32 sum: rounding twice gives the same (53 bits are more than 2 × 24 + 1).
      if (e.t === "f32" && a.t === "f64") {
        const parts = a.a.map(asF32);
        if (a.op === "cvt" && a.a[0]!.t === "f32") return a.a[0]!;
        if (["add", "sub", "mul", "div", "sqrt", "min", "max", "abs", "neg", "floor", "ceil", "trunc", "nearest", "round", "copysign"].includes(a.op) && parts.every((x) => x)) return simplify(ex(a.op, "f32", parts as Ex[]));
        if (a.op === "sel" && asF32(a.a[1]!) && asF32(a.a[2]!)) return simplify(ex("sel", "f32", [a.a[0]!, asF32(a.a[1]!)!, asF32(a.a[2]!)!]));
      }
      break;
    default:
      if (isComparison(e.op)) {
        // n - 1 < n, for a whole number: the last place of a list is inside it.
        if (e.op === "lt" && a.op === "sub" && isConst(a.a[1]!) && a.a[1]!.v >= 1 && b.t === "f64" && b.op === "cvt" && !isFloat(b.a[0]!.t) && keyOf(a.a[0]!) === keyOf(b)) return bool(true);
        if (a.t === "f64" && !(isConst(a) && isConst(b))) {
          const [x, y] = [asF32(a), asF32(b)];
          if (x && y) return ex(e.op, "bool", [x, y]);
        }
        if (a.t === "i32" || a.t === "u32") {
          const known = decide(e.op, rangeOf(a), rangeOf(b));
          if (known !== null) return bool(known);
        }
      }
  }
  return e;
}

/** `e` with each part of it replaced from the inside out. */
export function mapEx(e: Ex, f: (e: Ex) => Ex): Ex {
  let changed = false;
  const a = e.a.map((x) => {
    const y = mapEx(x, f);
    if (y !== x) changed = true;
    return y;
  });
  return f(changed ? simplify({ ...e, a }) : e);
}

/** The name an expression has when it's the same as another. */
const keys = new WeakMap<Ex, string>();
export function keyOf(e: Ex): string {
  let k = keys.get(e);
  if (k === undefined) {
    k = `${e.op}|${e.t}|${Object.is(e.v, -0) ? "-0" : e.v}|${e.s}(${e.a.map(keyOf).join(",")})`;
    keys.set(e, k);
  }
  return k;
}

export function walkEx(e: Ex, f: (e: Ex) => void) {
  f(e);
  for (const x of e.a) walkEx(x, f);
}

/** The expressions right in a statement (not those in the statements inside it). */
export function exprsOf(s: St): readonly Ex[] {
  switch (s.k) {
    case "set": case "gset": case "reduce": case "sumadd": return [s.e];
    case "store": return [s.ref, s.i, s.e];
    case "check": case "if": return [s.c];
    case "for": case "each": return [s.lo, s.hi];
    case "call": return s.args;
    case "return": return s.e;
    case "new": return [s.count];
    case "fill": return [s.ref, s.n, s.e];
    case "copy": return [s.to, s.from, s.n];
    case "tofront": return [s.ref, s.from, s.i];
    case "mem": return s.a;
    default: return [];
  }
}

/** The statement with its own expressions replaced. */
export function withExprs(s: St, f: (e: Ex) => Ex): St {
  switch (s.k) {
    case "set": case "gset": case "reduce": case "sumadd": return { ...s, e: f(s.e) };
    case "store": return { ...s, ref: f(s.ref), i: f(s.i), e: f(s.e) };
    case "check": case "if": return { ...s, c: f(s.c) };
    case "for": case "each": return { ...s, lo: f(s.lo), hi: f(s.hi) };
    case "call": return { ...s, args: s.args.map(f) };
    case "return": return { ...s, e: s.e.map(f) };
    case "new": return { ...s, count: f(s.count) };
    case "fill": return { ...s, ref: f(s.ref), n: f(s.n), e: f(s.e) };
    case "copy": return { ...s, to: f(s.to), from: f(s.from), n: f(s.n) };
    case "tofront": return { ...s, ref: f(s.ref), from: f(s.from), i: f(s.i) };
    case "mem": return { ...s, a: s.a.map(f) };
    default: return s;
  }
}

/** The lists of statements inside a statement. */
export const bodiesOf = (s: St): St[][] => (s.k === "if" ? [s.a, s.b] : s.k === "block" || s.k === "loop" || s.k === "for" || s.k === "each" ? [s.body] : []);

export function withBodies(s: St, f: (body: St[]) => St[]): St {
  if (s.k === "if") return { ...s, a: f(s.a), b: f(s.b) };
  if (s.k === "block" || s.k === "loop" || s.k === "for" || s.k === "each") return { ...s, body: f(s.body) };
  return s;
}

export function walk(body: readonly St[], f: (s: St) => void) {
  for (const s of body) {
    f(s);
    for (const b of bodiesOf(s)) walk(b, f);
  }
}

/** The locals a statement itself writes (`tee` in its expressions included). */
export function writes(s: St): number[] {
  const out: number[] = s.k === "set" || s.k === "reduce" || s.k === "new" || s.k === "for" || s.k === "each" || s.k === "sumnew" || s.k === "sumadd" || s.k === "tofront" ? [s.id] : s.k === "call" ? [...s.rets] : [];
  for (const e of exprsOf(s)) walkEx(e, (x) => x.op === "tee" && out.push(x.v));
  return out;
}

/** How many parts these steps have. Counting ends soon after `most`. */
export function sizeOf(body: readonly St[], most = Infinity): number {
  let n = 0;
  const count = (e: Ex) => {
    n++;
    for (const x of e.a) if (n <= most) count(x);
  };
  walk(body, (s) => {
    n++;
    for (const e of exprsOf(s)) if (n <= most) count(e);
  });
  return n;
}
