/**
 * `each` loops to WebAssembly SIMD: 4, 8 or 16 rounds side by side. A value
 * that differs between rounds becomes one or more 128-bit registers (8 lanes of
 * f64 are four of them); an `if` becomes a mask over the lanes; `skip` and
 * `stop` take lanes out of the mask; the last few rounds run once more with the
 * lanes past the end masked off. Reading past the end of an array for such a
 * lane is harmless: the arena is padded at both ends (wasm.ts), and its value
 * is never used.
 */
import { SIZE, bin, cvt, ex, exprsOf, get, isComparison, isFloat, LOADS, not, num, sel, simplify, sizeOf, un, walk, walkEx, withBodies, withExprs, writes, mapEx, type Ex, type FnIR, type St, type Ty } from "./ir";
import type { Elem } from "./ast";
import { definitions, variance } from "./each";
import { StormyError } from "./errors";
import { foldPiles } from "./js";
import { linear } from "./optimize";
import { rowsIn, splitRefs } from "./rows";

/** Strides up to this many elements are read lane by lane at fixed distances. */
const NEAR = 8;
/** An `if` with more in it than this is jumped over when no lane needs it. */
const HEAVY = 30;
/** A division or a root takes about as long as this many other steps. */
const SLOW = 10;
/** How much work these steps are, about. */
const workOf = (list: readonly St[]): number => {
  let n = sizeOf(list);
  walk(list, (s) => exprsOf(s).forEach((e) => walkEx(e, (x) => void (isFloat(x.t) && (x.op === "div" || x.op === "sqrt") && (n += SLOW)))));
  return n;
};

const v = (op: string, a: Ex[], imm = 0, s = ""): Ex => ex(op, "v128", a, imm, s);
export const vconst = (lanes: string): Ex => ex("vconst", "v128", [], 0, lanes);
const ZERO = vconst("i32x4:0,0,0,0");
const ONES = vconst("i32x4:-1,-1,-1,-1");
const shuffle = (a: Ex, b: Ex, bytes: number[]): Ex => v("i8x16.shuffle", [a, b], 0, bytes.join(","));
const HIGH = [8, 9, 10, 11, 12, 13, 14, 15, 0, 1, 2, 3, 4, 5, 6, 7];
const high = (a: Ex) => shuffle(a, a, HIGH);
/** The low halves of two registers, side by side. */
const lows = (a: Ex, b: Ex) => shuffle(a, b, [0, 1, 2, 3, 4, 5, 6, 7, 16, 17, 18, 19, 20, 21, 22, 23]);
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const at = (ref: Ex, i: Ex, elem: Elem): Ex => ex("at", "i32", [ref, i], 0, elem);
const anyOf = (regs: Ex[]): Ex => ex("cvt", "bool", [ex("v128.any_true", "i32", [regs.reduce((a, b) => v("v128.or", [a, b]))])]);

/** Which lanes take part: all ones or all zeros in each lane, 32 or 64 bits wide. */
interface Mask {
  w: 32 | 64;
  regs: Ex[];
}

/** Lanes for a loop that doesn't say: two registers for each of its widest numbers. */
function pickLanes(loop: St & { k: "each" }, differs: (e: Ex) => boolean): number {
  let wide = false;
  walk(loop.body, (s) => {
    for (const e of exprsOf(s)) walkEx(e, (x) => {
      if (x.t === "f64" && x.op !== "const" && differs(x)) wide = true;
    });
  });
  return wide ? 4 : 8;
}

/** Rows that move with their `each` loop (`g[i]`), as places that move in the whole array. */
function placeRows(f: FnIR) {
  const { counts, defs } = definitions(f.body);
  const visit = (body: St[]): St[] =>
    body.map((s) => {
      if (s.k !== "each") return withBodies(s, visit);
      const { differs } = variance(s, counts);
      let move = false;
      walk(s.body, (x) => exprsOf(x).forEach((e) => walkEx(e, (y) => void (y.t === "ref" && differs(y) && (move = true)))));
      const rows = rowsIn(s.body, defs);
      return move ? { ...s, body: splitRefs(f, s.body, rows.keys(), rows) } : s;
    });
  f.body = visit(f.body);
}

export function vectorize(f: FnIR) {
  placeRows(f);
  /** Each sum's registers. */
  const piles = new Map<number, number[]>();
  f.locals.forEach((l, id) => {
    if (!l.sum) return;
    const regs = l.sum / (l.t === "f64" ? 2 : 4);
    piles.set(id, range(regs).map(() => f.locals.push({ t: "v128", name: l.name }) - 1));
  });
  const { counts, defs } = definitions(f.body);
  const fresh = (t: Ty, name: string) => f.locals.push({ t, name }) - 1;

  const total = (id: number): Ex => {
    const t = f.locals[id]!.t;
    const shape = t === "f64" ? "f64x2" : "f32x4";
    let regs = piles.get(id)!.map((r) => get(r, "v128"));
    while (regs.length > 1) regs = foldPiles(regs, (a, b) => v(`${shape}.add`, [a, b]));
    let r = regs[0]!;
    if (t === "f32") r = v("f32x4.add", [r, high(r)]);
    return ex("add", t, [ex(`${shape}.extract_lane`, t, [r], 0), ex(`${shape}.extract_lane`, t, [r], 1)]);
  };
  const sums = (e: Ex) => mapEx(e, (x) => (x.op === "sumget" ? total(x.v) : x));

  const plain = (body: St[]): St[] =>
    body.flatMap((raw): St[] => {
      if (raw.k === "each") return loop({ ...raw, lo: sums(raw.lo), hi: sums(raw.hi) });
      const s = withBodies(withExprs(raw, sums), plain);
      if (s.k === "sumnew") return piles.get(s.id)!.map((id): St => ({ k: "set", id, e: ZERO }));
      if (s.k === "sumadd") {
        const t = f.locals[s.id]!.t;
        const shape = t === "f64" ? "f64x2" : "f32x4";
        const id = piles.get(s.id)![0]!;
        const old = get(id, "v128");
        return [{ k: "set", id, e: v(`${shape}.replace_lane`, [old, ex("add", t, [ex(`${shape}.extract_lane`, t, [old], 0), s.e])], 0) }];
      }
      return [s];
    });

  function loop(s: St & { k: "each" }): St[] {
    const { differs, locals: varying } = variance(s, counts);
    const L = s.lanes || pickLanes(s, differs);
    const i = get(s.id, "i32");
    const lanes = num("u32", L);
    const left = cvt(bin("sub", s.hi, i), "u32");
    const gathered = new Map<number, { op: string; regs: number[] }>();
    walk(s.body, (x) => {
      if (x.k !== "reduce" || gathered.has(x.id)) return;
      gathered.set(x.id, { op: x.op, regs: range(regsOf(f.locals[x.id]!.t, L)).map(() => fresh("v128", f.locals[x.id]!.name)) });
    });
    const start: St[] = [];
    const finish: St[] = [];
    for (const [id, { op, regs }] of gathered) {
      const t = f.locals[id]!.t;
      for (const r of regs) start.push({ k: "set", id: r, e: identity(op, t) });
      finish.push(...foldLanes(id, t, op, regs.map((r) => get(r, "v128"))));
    }
    const main = body(s, L, null, varying, differs, gathered);
    const tailRegs = range(L / 4).map(() => fresh("v128", "tail"));
    const tail = body(s, L, { w: 32, regs: tailRegs.map((r) => get(r, "v128")) }, varying, differs, gathered);
    const out = f.labels++;
    // A `skip` that all lanes take together ends the round, and only that.
    const round = (steps: St[]): St => ({ k: "block", label: s.next, body: steps });
    return [
      { k: "set", id: s.id, e: s.lo },
      {
        k: "if",
        c: bin("lt", s.lo, s.hi),
        a: [
          ...start,
          { k: "if", c: bin("ge", left, lanes), a: [{ k: "loop", label: out, body: [round(main), { k: "set", id: s.id, e: bin("add", i, num("i32", L)) }, { k: "if", c: bin("lt", left, lanes), a: [{ k: "break", label: out }], b: [] }] }], b: [] },
          {
            k: "if",
            c: bin("lt", i, s.hi),
            a: [...tailRegs.map((id, r): St => ({ k: "set", id, e: v("i32x4.gt_s", [v("i32x4.splat", [bin("sub", s.hi, i)]), vconst(`i32x4:${range(4).map((k) => r * 4 + k).join(",")}`)]) })), round(tail)],
            b: [],
          },
          ...finish,
        ],
        b: [],
      },
    ];
  }

  function regsOf(t: Ty, L: number) {
    return t === "f64" ? L / 2 : L / 4;
  }

  /** A fold's lanes put together into the plain local. */
  function foldLanes(id: number, t: Ty, op: string, regs: Ex[]): St[] {
    const self = get(id, t);
    if (t === "bool") return [{ k: "set", id, e: bin(op, self, op === "or" ? anyOf(regs) : op === "and" ? not(anyOf(regs.map((r) => v("v128.not", [r])))) : parity(regs)) }];
    const together = (a: Ex, b: Ex) => arith(op, t, a, b);
    let all = regs;
    while (all.length > 1) all = foldPiles(all, together);
    const one = fresh("v128", "lanes");
    const shape = shapeOf(t);
    const per = t === "f64" ? 2 : 4;
    const got = range(per).map((k) => ex(`${shape}.extract_lane`, t, [get(one, "v128")], k));
    return [{ k: "set", id: one, e: all[0]! }, { k: "set", id, e: got.reduce((a, b) => ex(op, t, [a, b]), self) }];
  }
  /** Whether an odd number of lanes is on. */
  function parity(regs: Ex[]): Ex {
    const x = regs.reduce((a, b) => v("v128.xor", [a, b]));
    const y = v("v128.xor", [x, high(x)]);
    return bin("ne", ex("i32x4.extract_lane", "i32", [y], 0), ex("i32x4.extract_lane", "i32", [y], 1));
  }

  function identity(op: string, t: Ty): Ex {
    if (t === "bool") return op === "and" ? ONES : ZERO;
    if (op === "and") return ONES;
    if (op === "min" || op === "max") {
      const best = isFloat(t) ? (op === "min" ? Infinity : -Infinity) : t === "u32" ? (op === "min" ? 4294967295 : 0) : op === "min" ? 2147483647 : -2147483648;
      return splat(num(t, best));
    }
    return ZERO;
  }

  /** One copy of the body, for full registers (`base` null) or the last rounds. */
  function body(s: St & { k: "each" }, L: number, base: Mask | null, varying: ReadonlySet<number>, differs: (e: Ex) => boolean, gathered: ReadonlyMap<number, { op: string; regs: number[] }>): St[] {
    let out: St[] = [];
    let mask = base;
    /** At least one lane takes part. */
    let some = true;
    /** Lanes that have left a block or loop, by its label. */
    const left = new Map<number, number[]>();
    /** This copy's own locals: registers for what differs, a new local for what doesn't. */
    const regs = new Map<number, { w: 32 | 64; ids: number[] }>();
    const own = new Map<number, number>();
    walk(s.body, (x) => {
      const ids = x.k === "set" || x.k === "for" ? [x.id] : [];
      for (const id of ids) {
        if (regs.has(id) || own.has(id)) continue;
        const { t, name } = f.locals[id]!;
        if (varying.has(id)) {
          const w = t === "f64" || (t === "bool" && counts.get(id) === 1 && x.k === "set" && natural(x.e) === 64) ? 64 : 32;
          regs.set(id, { w, ids: range(L / (w === 64 ? 2 : 4)).map(() => fresh("v128", name)) });
        } else own.set(id, fresh(t, name));
      }
    });
    /** What a local was made from can be used in its place only while its own parts stand still. */
    const steady = (e: Ex): boolean => !differs(e) && firm(e);
    const inside = new Set<number>([s.id]);
    walk(s.body, (x) => {
      if (x.k === "set" || x.k === "for") inside.add(x.id);
    });
    const firm = (e: Ex): boolean => (e.op === "get" ? !inside.has(e.v) || counts.get(e.v) === 1 : e.op !== "load" && e.a.every(firm));

    const emit = (x: St) => void out.push(x);
    const keep = (e: Ex): Ex => {
      return e.op === "get" || e.op === "vconst" || e.op === "const" ? e : copy(e);
    };
    /** The same for a variable that's about to change. */
    const copy = (e: Ex): Ex => {
      const id = fresh(e.t, "part");
      emit({ k: "set", id, e });
      return get(id, e.t);
    };
    const within = (g: () => void, m: Mask | null, sure: boolean): St[] => {
      const before = [out, mask, some] as const;
      out = [];
      [mask, some] = [m, sure];
      g();
      const mine = out;
      [out, mask, some] = before;
      return mine;
    };

    // ── Values that are the same in every lane ──
    /** Such a value as it is; a read in it is only good when some lane takes part. */
    const scalar = (e: Ex): Ex =>
      mapEx(e, (x) => {
        if (x.op === "get" && own.has(x.v)) return { ...x, v: own.get(x.v)! };
        if (x.op === "load" && mask && !some) return { ...x, a: [x.a[0]!, safe(x.a[1]!)] };
        return x;
      });
    /** A place that's only good when some lane takes part. */
    const safe = (i: Ex): Ex => (some || !mask ? i : sel(anyOf(mask.regs), i, num("i32", 0)));
    const place = (e: Ex) => linear(e, s.id, (x) => !differs(x), defs, steady);
    /** The first lane's place. */
    const first = (l: { k: number; base: Ex }): Ex => bin("add", scalar(l.base), bin("mul", get(s.id, "i32"), num("i32", l.k)));

    // ── Masks ──
    function natural(e: Ex): 32 | 64 {
      if (isComparison(e.op)) return e.a[0]!.t === "f64" ? 64 : e.a[0]!.t === "bool" ? natural(e.a[0]!) : 32;
      if (e.op === "get") return regs.get(e.v)?.w ?? 32;
      if (e.op === "not" || ((e.op === "and" || e.op === "or" || e.op === "xor") && e.t === "bool")) return e.a.some((x) => differs(x) && natural(x) === 64) ? 64 : 32;
      if (e.op === "sel") return natural(e.a[1]!);
      return 32;
    }
    const resize = (m: Ex[], from: 32 | 64, to: 32 | 64): Ex[] => {
      if (from === to) return m;
      if (from === 32) return m.flatMap((r) => [v("i64x2.extend_low_i32x4_s", [r]), v("i64x2.extend_high_i32x4_s", [r])]);
      return range(m.length / 2).map((k) => shuffle(m[2 * k]!, m[2 * k + 1]!, [0, 1, 2, 3, 8, 9, 10, 11, 16, 17, 18, 19, 24, 25, 26, 27]));
    };
    const maskOf = (m: Mask, w: 32 | 64) => resize(m.regs, m.w, w);
    /** A yes or no per lane as a mask. */
    const truth = (e: Ex, w: 32 | 64): Ex[] => {
      const n = L / (w === 64 ? 2 : 4);
      if (!differs(e)) {
        const x = scalar(e);
        return range(n).map(() => (x.op === "const" ? (x.v ? ONES : ZERO) : v("i32x4.splat", [un("neg", cvt(x, "i32"))])));
      }
      const [a, b, c] = e.a as [Ex, Ex, Ex];
      const zip = (op: string, x: Ex[], y: Ex[]) => x.map((r, k) => v(op, [r, y[k]!]));
      if (e.op === "get") return resize(regs.get(e.v)!.ids.map((id) => get(id, "v128")), regs.get(e.v)!.w, w);
      if (e.op === "not") return truth(a, w).map((r) => v("v128.not", [r]));
      if (e.op === "and" || e.op === "or" || e.op === "xor") return zip(`v128.${e.op}`, truth(a, w), truth(b, w));
      if (e.op === "sel") {
        const m = truth(a, w).map(keep);
        const [x, y] = [truth(b, w), truth(c, w)];
        return m.map((r, k) => v("v128.bitselect", [x[k]!, y[k]!, r]));
      }
      if (isComparison(e.op)) {
        if (a.t === "bool") return zip("v128.xor", truth(a, w), truth(b, w)).map((r) => (e.op === "ne" ? r : v("v128.not", [r])));
        const [x, y] = [vec(a), vec(b)];
        const shape = shapeOf(a.t);
        const op = e.op === "inside" ? "lt_u" : a.t === "u32" && e.op !== "eq" && e.op !== "ne" ? `${e.op}_u` : a.t === "i32" && e.op !== "eq" && e.op !== "ne" ? `${e.op}_s` : e.op;
        return resize(x.map((r, k) => v(`${shape}.${op}`, [r, y[k]!])), a.t === "f64" ? 64 : 32, w);
      }
      if (e.op === "cvt") {
        const x = vec(a);
        const shape = shapeOf(a.t);
        return resize(x.map((r) => v(`${shape}.ne`, [r, splat(num(a.t, 0))])), a.t === "f64" ? 64 : 32, w);
      }
      throw new Error(`No lanes for ${e.op} bool`);
    };

    /** Puts registers in a local: this lane's, when it takes part. */
    const assign = (id: number, values: Ex[]) => {
      const { ids, w } = regs.get(id)!;
      const blend = mask && counts.get(id) !== 1 ? maskOf(mask, w).map(keep) : null;
      const now = values.map(keep);
      ids.forEach((r, k) => emit({ k: "set", id: r, e: blend ? v("v128.bitselect", [now[k]!, get(r, "v128"), blend[k]!]) : now[k]! }));
    };

    // ── Values that differ ──
    const vec = (e: Ex): Ex[] => {
      const n = regsOf(e.t, L);
      if (!differs(e)) {
        const one = splat(scalar(e));
        const all = one.op === "vconst" ? one : keep(one);
        return range(n).map(() => all);
      }
      const [a, b, c] = e.a as [Ex, Ex, Ex];
      const shape = shapeOf(e.t);
      const map = (x: Ex[], op: string) => x.map((r) => v(op, [r]));
      switch (e.op) {
        case "get":
          if (e.v === s.id) return range(n).map((r) => v("i32x4.add", [v("i32x4.splat", [get(s.id, "i32")]), vconst(`i32x4:${range(4).map((k) => r * 4 + k).join(",")}`)]));
          return regs.get(e.v)!.ids.map((id) => get(id, "v128"));
        case "load": return load(e.s as Elem, a, b);
        case "sel": {
          const m = truth(a, e.t === "f64" ? 64 : 32);
          const [x, y] = [vec(b), vec(c)];
          return x.map((r, k) => v("v128.bitselect", [r, y[k]!, m[k]!]));
        }
        case "cvt": return convert(e, a);
        case "bits": return vec(a);
        case "round": {
          return vec(a).map((r) => {
            const x = keep(r);
            const down = keep(v(`${shape}.floor`, [x]));
            const up = v("v128.and", [v(`${shape}.ge`, [v(`${shape}.sub`, [x, down]), splat(num(e.t, 0.5))]), splat(num(e.t, 1))]);
            return v("v128.bitselect", [v(`${shape}.add`, [down, up]), x, signless(e.t)]);
          });
        }
        case "copysign": {
          const [x, y] = [vec(a), vec(b)];
          return x.map((r, k) => v("v128.bitselect", [r, y[k]!, signless(e.t)]));
        }
        case "abs": case "neg": case "sqrt": case "floor": case "ceil": case "trunc": case "nearest": return map(vec(a), `${shape}.${e.op}`);
        case "shl": case "shr": {
          if (differs(b)) return lanewise(e);
          const by = cvt(scalar(b), "i32");
          return vec(a).map((r) => v(`i32x4.${e.op}${e.op === "shl" ? "" : e.t === "u32" ? "_u" : "_s"}`, [r, by]));
        }
        case "clz": return lanewise(e);
        case "div": case "rem":
          if (!isFloat(e.t)) return divide(e);
      }
      const [x, y] = [vec(a), vec(b)];
      return x.map((r, k) => arith(e.op, e.t, r, y[k]!));
    };

    const convert = (e: Ex, a: Ex): Ex[] => {
      const n = regsOf(e.t, L);
      if (a.t === "bool") return truth(a, e.t === "f64" ? 64 : 32).map((r) => v("v128.and", [r, splat(num(e.t, 1))]));
      if (e.t === "f64") {
        const l = a.t === "f32" && a.op === "load" ? place(a.a[1]!) : null;
        // Two f32s at a time, straight from memory.
        if (l?.k === 1) {
          const from = keep(at(one(a.a[0]!), safe(first(l)), "f32"));
          return range(n).map((r) => v("f64x2.promote_low_f32x4", [v("v128.load64_zero", [from], r * 8)]));
        }
        const op = a.t === "f32" ? "f64x2.promote_low_f32x4" : a.t === "u32" ? "f64x2.convert_low_i32x4_u" : "f64x2.convert_low_i32x4_s";
        return vec(a).flatMap((r) => {
          const x = keep(r);
          return [v(op, [x]), v(op, [high(x)])];
        });
      }
      const x = vec(a);
      if (e.t === "f32") {
        if (a.t === "f64") return range(n).map((k) => lows(v("f32x4.demote_f64x2_zero", [x[2 * k]!]), v("f32x4.demote_f64x2_zero", [x[2 * k + 1]!])));
        return x.map((r) => v(`f32x4.convert_i32x4_${a.t === "u32" ? "u" : "s"}`, [r]));
      }
      const sign = e.t === "u32" ? "u" : "s";
      if (a.t === "f64") return range(n).map((k) => lows(v(`i32x4.trunc_sat_f64x2_${sign}_zero`, [x[2 * k]!]), v(`i32x4.trunc_sat_f64x2_${sign}_zero`, [x[2 * k + 1]!])));
      if (a.t === "f32") return x.map((r) => v(`i32x4.trunc_sat_f32x4_${sign}`, [r]));
      return x;
    };

    /** Whole-number division, by way of f64 (which holds every quotient exactly enough). */
    const divide = (e: Ex): Ex[] => {
      const [x, y] = [vec(e.a[0]!).map(keep), vec(e.a[1]!).map(keep)];
      const sign = e.t === "u32" ? "u" : "s";
      return x.map((a, k) => {
        const b = y[k]!;
        const half = (p: Ex, q: Ex) => v(`i32x4.trunc_sat_f64x2_${sign}_zero`, [v("f64x2.div", [v(`f64x2.convert_low_i32x4_${sign}`, [p]), v(`f64x2.convert_low_i32x4_${sign}`, [q])])]);
        let q = lows(half(a, b), half(high(a), high(b)));
        // The lowest i32 over -1 doesn't fit and comes back as itself.
        if (e.t === "i32" && !(e.a[1]!.op === "const")) q = v("v128.bitselect", [a, q, v("i32x4.eq", [b, ONES])].map((r, j) => (j === 0 ? v("i32x4.neg", [r]) : r)));
        return e.op === "div" ? q : v("i32x4.sub", [a, v("i32x4.mul", [q, b])]);
      });
    };

    /** An operation SIMD doesn't have, one lane after another. */
    const lanewise = (e: Ex): Ex[] => {
      const args = e.a.map((x) => vec(x).map(keep));
      return range(L / 4).map((r) =>
        range(4).reduce<Ex>((got, k) => {
          const one = ex(e.op, e.t, args.map((x, j) => ex("i32x4.extract_lane", e.a[j]!.t, [x[r]!], k)));
          return k ? v("i32x4.replace_lane", [got, one], k) : v("i32x4.splat", [one]);
        }, ZERO),
      );
    };

    // ── Memory ──
    /** The array of a read or a write: one for all lanes, each `placeRows` has seen to that. */
    const one = (ref: Ex): Ex => {
      if (differs(ref)) throw new Error("Lanes in different arrays");
      return scalar(ref);
    };
    const load = (elem: Elem, ref: Ex, i: Ex): Ex[] => {
      const l = place(i);
      const n = regsOf(LOADS[elem], L);
      const to = one(ref);
      const size = SIZE[elem];
      const small = size < 4;
      const sign = elem[0] === "u" ? "u" : "s";
      if (l && l.k === 1) {
        const from = keep(at(to, safe(first(l)), elem));
        if (!small) return range(n).map((r) => v("v128.load", [from], r * 16));
        if (size === 2) return range(n).map((r) => v(`v128.load16x4_${sign}`, [from], r * 8));
        if (L === 4) return [v(`i32x4.extend_low_i16x8_${sign}`, [v(`i16x8.extend_low_i8x16_${sign}`, [v("v128.load32_zero", [from])])])];
        return range(n / 2).flatMap((r) => {
          const eight = keep(v(`v128.load8x8_${sign}`, [from], r * 8));
          return [v(`i32x4.extend_low_i16x8_${sign}`, [eight]), v(`i32x4.extend_high_i16x8_${sign}`, [eight])];
        });
      }
      // One byte of every four (a color of every pixel), or one of every two halves: a register holds four.
      if (l && small && l.k === 4 / size) {
        const from = keep(at(to, safe(first(l)), elem));
        const off = num("i32", 32 - size * 8);
        return range(n).map((r) => {
          const x = v("v128.load", [from], r * 16);
          return sign === "u" ? v("v128.and", [x, splat(num("i32", 2 ** (size * 8) - 1))]) : v("i32x4.shr_s", [v("i32x4.shl", [x, off]), off]);
        });
      }
      let from: (lane: number) => [Ex, number];
      if (l && Math.abs(l.k) <= NEAR && l.k > 0) {
        const start = keep(at(to, safe(first(l)), elem));
        from = (k) => [start, k * l.k * size];
      } else {
        // Each lane its own place. A lane that doesn't take part reads the first one.
        const m = mask && maskOf(mask, 32);
        const places = vec(i).map((r, k) => keep(m ? v("v128.and", [r, m[k]!]) : r));
        from = (k) => [at(to, ex("i32x4.extract_lane", "i32", [places[k >> 2]!], k & 3), elem), 0];
      }
      const per = elem === "f64" ? 2 : 4;
      return range(n).map((r) =>
        range(per).reduce<Ex>((got, k) => {
          const [a, off] = from(r * per + k);
          if (!small) return k ? v(`v128.load${size * 8}_lane`, [a, got], off, String(k)) : v(`v128.load${size * 8}_zero`, [a], off);
          const one = ex(`i32.load${size * 8}_${sign}`, "i32", [a], off);
          return k ? v("i32x4.replace_lane", [got, one], k) : v("i32x4.splat", [one]);
        }, ZERO),
      );
    };

    const store = (x: St & { k: "store" }) => {
      const l = place(x.i)!;
      const to = one(x.ref);
      const size = SIZE[x.elem];
      let value = vec(x.e);
      if (l.k !== 1) {
        const m = mask && maskOf(mask, 32).map(keep);
        const now = value.map(keep);
        const start = keep(at(to, safe(first(l)), x.elem));
        const per = size === 8 ? 2 : 4;
        for (let k = 0; k < L; k++) {
          const write: St = { k: "mem", op: `v128.store${size * 8}_lane`, a: [bin("add", start, num("i32", k * l.k * size)), now[(k / per) | 0]!], v: 0, lane: size === 1 ? (k % per) * 4 : size === 2 ? (k % per) * 2 : k % per };
          emit(m ? { k: "if", c: cvt(ex("i32x4.extract_lane", "i32", [m[k >> 2]!], k & 3), "bool"), a: [write], b: [] } : write);
        }
        return;
      }
      if (mask) {
        // What's there already stays where a lane doesn't take part.
        const m = maskOf(mask, x.elem === "f64" ? 64 : 32);
        const old = load(x.elem, x.ref, x.i);
        value = value.map((r, k) => v("v128.bitselect", [r, old[k]!, m[k]!]));
      }
      const start = keep(at(to, safe(first(l)), x.elem));
      const put = (op: string, r: Ex, off: number) => emit({ k: "mem", op, a: [start, r], v: off, lane: 0 });
      if (size >= 4) return value.forEach((r, k) => put("v128.store", r, k * 16));
      const bytes = (base: number) => range(4).flatMap((k) => range(size).map((j) => base + k * 4 + j));
      const pack = (a: Ex, b: Ex) => {
        const got = [...bytes(0), ...bytes(16)];
        return shuffle(a, b, [...got, ...range(16 - got.length).map(() => 0)]);
      };
      if (L === 4) return put(size === 1 ? "v128.store32_lane" : "v128.store64_lane", pack(value[0]!, value[0]!), 0);
      const halves = range(value.length / 2).map((k) => pack(value[2 * k]!, value[2 * k + 1]!));
      if (size === 2) return halves.forEach((r, k) => put("v128.store", r, k * 16));
      if (L === 8) return put("v128.store64_lane", halves[0]!, 0);
      put("v128.store", lows(halves[0]!, halves[1]!), 0);
    };

    // ── Steps ──
    const leave = (label: number) => left.get(label) ?? left.set(label, range(L / 4).map(() => fresh("v128", "left"))).get(label)!;
    /** The labels some lanes may leave for in these steps, of blocks and loops around them. */
    const exits = (list: readonly St[]): number[] => {
      const own = new Set<number>();
      const found = new Set<number>();
      walk(list, (x) => {
        if (x.k === "block" || x.k === "loop") own.add(x.label);
        if (x.k === "for") own.add(x.label).add(x.next);
        if (x.k === "break") found.add(x.label);
      });
      return [...found].filter((l) => !own.has(l) && left.has(l));
    };
    const without = (m: Mask | null, labels: number[]): Mask | null => {
      if (!labels.length) return m;
      const gone = range(L / 4).map((k) => labels.map((l) => get(leave(l)[k]!, "v128")).reduce((a, b) => v("v128.or", [a, b])));
      const here = m ? maskOf(m, 32) : null;
      return { w: 32, regs: gone.map((g, k) => keep(here ? v("v128.andnot", [here[k]!, g]) : v("v128.not", [g]))) };
    };
    /**
     * Whether lanes can part ways here: then a jump out of `label` takes lanes
     * away instead of jumping. They do inside an `if`, and also when others
     * have left a block or loop in here early and wait at its end.
     */
    const partsWays = (list: readonly St[], label: number, split: boolean): boolean => {
      let found = false;
      const look = (steps: readonly St[], split: boolean, waiting: ReadonlySet<number>): ReadonlySet<number> => {
        for (const x of steps) {
          if (x.k === "break" && (split || waiting.size)) {
            if (x.label === label) found = true;
            else waiting = new Set(waiting).add(x.label);
          } else if (x.k === "if") {
            const s2 = split || differs(x.c);
            waiting = new Set([...look(x.a, s2, waiting), ...look(x.b, s2, waiting)]);
          } else if (x.k === "block" || x.k === "loop" || x.k === "for") {
            // Who left a loop in one round is still away in the next.
            for (let before = -1; before !== waiting.size; ) {
              before = waiting.size;
              waiting = new Set([...waiting, ...look(x.body, split, waiting)].filter((l) => x.k !== "for" || l !== x.next));
            }
            waiting = new Set([...waiting].filter((l) => l !== x.label));
          }
        }
        return waiting;
      };
      look(list, split, new Set());
      return found;
    };
    const open = (label: number, list: readonly St[]) => {
      if (label < 0 || !partsWays(list, label, !!mask && mask !== base)) return;
      for (const id of leave(label)) emit({ k: "set", id, e: ZERO });
    };

    const run = (list: readonly St[]) => {
      for (const x of list) {
        step(x);
        const gone = exits([x]);
        if (gone.length) {
          mask = without(mask, gone);
          some = false;
        }
      }
    };
    /** The labels that lanes left for in earlier rounds of a loop: its own, and those of places around it. */
    const goneFrom = (x: St & { k: "loop" | "for" }): number[] => [...(left.has(x.label) ? [x.label] : []), ...exits([x])];
    const step = (x: St): void => {
      switch (x.k) {
        case "set":
          if (!varying.has(x.id)) return emit({ k: "set", id: own.get(x.id)!, e: scalar(x.e) });
          assign(x.id, f.locals[x.id]!.t === "bool" ? truth(x.e, regs.get(x.id)!.w) : vec(x.e));
          return;
        case "check": {
          if (!differs(x.c)) return emit({ ...x, c: mask && !some ? bin("or", not(anyOf(mask.regs)), scalar(x.c)) : scalar(x.c) });
          // The whole register at once: the first and the last lane are in, so all are.
          const l = x.c.op === "inside" && (!mask || mask === base) && !differs(x.c.a[1]!) ? place(x.c.a[0]!) : null;
          if (l && l.k > 0) {
            const from = keep(first(l));
            const last = base ? bin("mul", bin("sub", bin("sub", s.hi, get(s.id, "i32")), num("i32", 1)), num("i32", l.k)) : num("i32", l.k * (L - 1));
            return emit({ ...x, c: bin("and", bin("ge", from, num("i32", 0)), bin("lt", from, bin("sub", scalar(x.c.a[1]!), last))) });
          }
          const w = natural(x.c);
          const m = mask && maskOf(mask, w);
          return emit({ ...x, c: not(anyOf(truth(x.c, w).map((r, k) => (m ? v("v128.andnot", [m[k]!, r]) : v("v128.not", [r]))))) });
        }
        case "store": return store(x);
        case "if": {
          if (!differs(x.c)) return emit({ k: "if", c: scalar(x.c), a: within(() => run(x.a), mask, some), b: within(() => run(x.b), mask, some) });
          const w = natural(x.c);
          // Decided once: a branch may change the very variable that was asked.
          const asked = x.c;
          let changes = false;
          walk([...x.a, ...x.b], (y) => void (asked.op === "get" && writes(y).includes(asked.v) && (changes = true)));
          const c = truth(asked, w).map(changes ? copy : keep);
          const m = mask && maskOf(mask, w);
          const side = (list: St[], yes: boolean) => {
            if (!list.length) return;
            const mine: Mask = { w, regs: c.map((r, k) => keep(yes ? (m ? v("v128.and", [m[k]!, r]) : r) : m ? v("v128.andnot", [m[k]!, r]) : v("v128.not", [r]))) };
            const heavy = workOf(list) > HEAVY || list.some((y) => y.k === "loop" || y.k === "for");
            const got = within(() => run(list), mine, heavy);
            if (heavy) emit({ k: "if", c: anyOf(mine.regs), a: got, b: [] });
            else out.push(...got);
          };
          side(x.a, true);
          side(x.b, false);
          return;
        }
        case "block": {
          open(x.label, x.body);
          const got = within(() => run(x.body), mask, some);
          return emit({ k: "block", label: x.label, body: got });
        }
        case "break":
          if (left.has(x.label)) {
            const m = mask ? maskOf(mask, 32) : null;
            return leave(x.label).forEach((id, k) => emit({ k: "set", id, e: m ? v("v128.or", [get(id, "v128"), m[k]!]) : ONES }));
          }
          return emit(x);
        case "loop": {
          open(x.label, x.body);
          const gone = goneFrom(x);
          const got = within(() => {
            if (gone.length) {
              mask = without(mask, gone);
              some = true;
              emit({ k: "if", c: not(anyOf(mask!.regs)), a: [{ k: "break", label: x.label }], b: [] });
            }
            run(x.body);
          }, mask, some);
          return emit({ k: "loop", label: x.label, body: got });
        }
        case "for": {
          if (differs(x.lo) || differs(x.hi)) throw new StormyError("This inner loop runs a different number of times in each lane.", s.at, "Give it the same range in every round of the `each` loop, and `skip` what doesn't belong.");
          open(x.label, x.body);
          const gone = goneFrom(x);
          const got = within(() => {
            if (gone.length) {
              mask = without(mask, gone);
              some = true;
              emit({ k: "if", c: not(anyOf(mask!.regs)), a: [{ k: "break", label: x.label }], b: [] });
            }
            open(x.next, x.body);
            run(x.body);
          }, mask, some);
          return emit({ ...x, id: own.get(x.id)!, lo: scalar(x.lo), hi: scalar(x.hi), body: got });
        }
        case "reduce": {
          const { op, regs: acc } = gathered.get(x.id)!;
          const t = f.locals[x.id]!.t;
          if (t === "bool") {
            const m = mask && maskOf(mask, 32);
            const now = truth(x.e, 32);
            return acc.forEach((id, k) => {
              const r = m ? (op === "and" ? v("v128.or", [now[k]!, v("v128.not", [m[k]!])]) : v("v128.and", [now[k]!, m[k]!])) : now[k]!;
              emit({ k: "set", id, e: v(`v128.${op}`, [get(id, "v128"), r]) });
            });
          }
          const now = vec(x.e).map(keep);
          const m = mask && maskOf(mask, t === "f64" ? 64 : 32);
          return acc.forEach((id, k) => {
            const old = get(id, "v128");
            const next = arith(op, t, old, m && op === "add" ? v("v128.and", [now[k]!, m[k]!]) : now[k]!);
            emit({ k: "set", id, e: m && op !== "add" ? v("v128.bitselect", [next, old, m[k]!]) : next });
          });
        }
        case "sumadd": {
          const t = f.locals[x.id]!.t;
          const now = vec(x.e);
          const m = mask && maskOf(mask, t === "f64" ? 64 : 32);
          return piles.get(x.id)!.forEach((id, k) => emit({ k: "set", id, e: v(`${shapeOf(t)}.add`, [get(id, "v128"), m ? v("v128.and", [now[k]!, m[k]!]) : now[k]!]) }));
        }
        case "fail": return emit(mask && !some ? { k: "if", c: anyOf(mask.regs), a: [x], b: [] } : x);
        default: throw new StormyError("An `each` loop can't do this.", s.at);
      }
    };
    open(s.next, s.body);
    run(s.body);
    return out;
  }

  f.body = plain(f.body);
}

const shapeOf = (t: Ty) => (t === "f64" ? "f64x2" : t === "f32" ? "f32x4" : "i32x4");
/** Every bit but the sign. */
const signless = (t: Ty): Ex => vconst(t === "f64" ? "i32x4:-1,2147483647,-1,2147483647" : "i32x4:2147483647,2147483647,2147483647,2147483647");

function splat(e: Ex): Ex {
  const shape = shapeOf(e.t);
  if (e.op === "const") return vconst(`${shape}:${range(e.t === "f64" ? 2 : 4).map(() => (Object.is(e.v, -0) ? "-0" : e.v)).join(",")}`);
  return v(`${shape}.splat`, [e]);
}

function arith(op: string, t: Ty, a: Ex, b: Ex): Ex {
  if (op === "and" || op === "or" || op === "xor") return v(`v128.${op}`, [a, b]);
  if (!isFloat(t) && (op === "min" || op === "max")) return v(`i32x4.${op}_${t === "u32" ? "u" : "s"}`, [a, b]);
  return simplify(v(`${shapeOf(t)}.${op}`, [a, b]));
}
