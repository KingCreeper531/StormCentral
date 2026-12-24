/**
 * What makes a program shorter without changing its answers: small functions
 * written out where they're called, known numbers worked out, checks and sums
 * that stay the same moved in front of their loop, and nothing worked out twice.
 */
import { breaksTo, canFallOff } from "./check";
import { StormyError } from "./errors";
import { and, asF32, bin, bodiesOf, cvt, exprsOf, get, keyOf, mapEx, not, num, or, rangeOf, sel, sizeOf, un, walk, walkEx, withBodies, withExprs, writes, type Ex, type FnIR, type ModuleIR, type St } from "./ir";

/** Functions up to this size (parts of expressions and statements) are written out where they're called. */
const SMALL = 40;

const mapBody = (body: St[], f: (e: Ex) => Ex): St[] => body.map((s) => withBodies(withExprs(s, (e) => mapEx(e, f)), (b) => mapBody(b, f)));

// ── Functions written out in place ──────────────────────────────────────────

export function inline(module: ModuleIR, most = Infinity) {
  /** How much was written out so far. Functions that call each other twice double it each time. */
  let size = 0;
  const done = new Set<string>();
  const open = new Set<string>();
  const visit = (name: string) => {
    if (done.has(name)) return;
    open.add(name);
    const f = module.fns.get(name)!;
    walk(f.body, (s) => {
      if (s.k === "call" && !open.has(s.fn)) visit(s.fn);
    });
    f.body = tidy(expand(f, f.body, false), f);
    open.delete(name);
    done.add(name);
  };
  /** Each call replaced by the function's own steps, on fresh locals. */
  const expand = (f: FnIR, body: St[], lanes: boolean, inside: readonly string[] = []): St[] =>
    body.flatMap((s): St[] => {
      if (s.k !== "call") return [withBodies(s, (b) => expand(f, b, lanes || s.k === "each", inside))];
      const callee = module.fns.get(s.fn)!;
      let loops = false;
      walk(callee.body, (x) => {
        if (x.k === "loop" || x.k === "for" || x.k === "each" || x.k === "new") loops = true;
      });
      if (open.has(s.fn) || inside.includes(s.fn)) {
        if (lanes) throw new StormyError(`\`${s.fn}\` calls itself, so an \`each\` loop can't use it.`, s.at);
        return [s];
      }
      if (!lanes && (loops || sizeOf(callee.body) > SMALL)) return [s];
      if (lanes) walk(callee.body, (x) => {
        if (x.k === "each" || x.k === "new" || x.k === "gset") throw new StormyError(`\`${s.fn}\` ${x.k === "each" ? "has an `each` loop of its own" : x.k === "new" ? "makes an array" : "changes a `state`"}, so an \`each\` loop can't use it.`, s.at);
      });
      size += sizeOf(callee.body);
      if (size > most) throw new StormyError("Written out in place, the functions used here get too long.", s.at, "Call fewer of them inside each other.");
      const copy = copyOf(f, callee, s);
      // A long function keeps the calls it makes, but an `each` loop can't.
      return lanes ? expand(f, copy, true, [...inside, s.fn]) : copy;
    });
  for (const name of module.fns.keys()) visit(name);
}

function copyOf(f: FnIR, callee: FnIR, call: St & { k: "call" }): St[] {
  const locals = callee.locals.map((l) => f.locals.push({ ...l }) - 1);
  const labels = Array.from({ length: callee.labels }, () => f.labels++);
  const out = f.labels++;
  const id = (n: number) => locals[n]!;
  const label = (n: number) => (n < 0 ? n : labels[n]!);
  const fix = (e: Ex) => (e.op === "get" || e.op === "tee" || e.op === "sumget" ? { ...e, v: id(e.v) } : e);
  const copy = (body: St[]): St[] =>
    body.flatMap((x): St[] => {
      const s = withBodies(withExprs(x, (e) => mapEx(e, fix)), copy);
      switch (s.k) {
        case "set": case "reduce": case "sumnew": case "sumadd": case "new": case "tofront": return [{ ...s, id: id(s.id) }];
        case "for": return [{ ...s, id: id(s.id), label: label(s.label), next: label(s.next) }];
        case "each": return [{ ...s, id: id(s.id), next: label(s.next) }];
        case "block": case "break": case "loop": return [{ ...s, label: label(s.label) }];
        case "call": return [{ ...s, rets: s.rets.map(id) }];
        case "return": return [...s.e.map((e, i): St => ({ k: "set", id: call.rets[i]!, e })), { k: "break", label: out }];
        default: return [s];
      }
    });
  // A `return` in a loop comes at another time for each lane of an `each`, so the answer has a value before.
  const inLoop = (body: readonly St[], loop: boolean): boolean => body.some((s) => (s.k === "return" && loop) || bodiesOf(s).some((b) => inLoop(b, loop || s.k === "loop" || s.k === "for")));
  const before = inLoop(callee.body, false) ? call.rets.map((r): St => ({ k: "set", id: r, e: num(f.locals[r]!.t, 0) })) : [];
  return [...before, ...call.args.map((e, i): St => ({ k: "set", id: id(callee.params[i]!), e })), { k: "block", label: out, body: copy(callee.body) }];
}

// ── Shape ───────────────────────────────────────────────────────────────────

/** `if a { ...; skip }` and what follows, as `if a { ... } else { what follows }`: the same steps with fewer jumps. */
function nest(body: St[], label: number): St[] {
  for (let i = 0; i < body.length; i++) {
    const s = body[i]!;
    if (s.k !== "if" || i === body.length - 1) continue;
    const rest = body.slice(i + 1);
    if (!canFallOff(s.a) && breaksTo(s.a, label) && canFallOff(s.b)) return [...body.slice(0, i), { ...s, a: nest(s.a, label), b: nest([...s.b, ...rest], label) }];
    if (!canFallOff(s.b) && breaksTo(s.b, label) && canFallOff(s.a)) return [...body.slice(0, i), { ...s, a: nest([...s.a, ...rest], label), b: nest(s.b, label) }];
  }
  const last = body.at(-1);
  if (last?.k === "break" && last.label === label) return body.slice(0, -1);
  if (last?.k === "if") return [...body.slice(0, -1), { ...last, a: nest(last.a, label), b: nest(last.b, label) }];
  return body;
}

/** Without what can't run or does nothing, and with single names for single things. */
export function tidy(body: St[], f: FnIR): St[] {
  let cur = body;
  for (let round = 0; round < 12; round++) {
    const next = prune(names(reshape(cur), f));
    if (JSON.stringify(next) === JSON.stringify(cur)) break;
    cur = next;
  }
  return cur;
}

function reshape(body: St[]): St[] {
  const out: St[] = [];
  for (const raw of body) {
    const s = withBodies(raw, reshape);
    if (s.k === "if") {
      if (s.c.op === "const") out.push(...(s.c.v ? s.a : s.b));
      else if (!s.a.length && s.b.length) out.push({ ...s, c: not(s.c), a: s.b, b: [] });
      else out.push(s);
    } else if (s.k === "check") {
      if (s.c.op === "and") out.push(...reshape([{ ...s, c: s.c.a[0]! }, { ...s, c: s.c.a[1]! }]));
      else if (s.c.op !== "const" || !s.c.v) out.push(s);
    } else if (s.k === "block") {
      const b = nest(s.body, s.label);
      if (breaksTo(b, s.label)) out.push({ ...s, body: b });
      else out.push(...b);
    } else if (s.k === "for" || s.k === "each") out.push({ ...s, body: nest(s.body, s.next) });
    else out.push(s);
    // What follows a jump never runs.
    if (!canFallOff([s])) break;
  }
  return out;
}

/** How often each local is written, inputs counting as one. */
function writeCounts(f: FnIR, body: St[]): number[] {
  const n = f.locals.map(() => 0);
  for (const p of f.params) n[p]!++;
  walk(body, (s) => {
    for (const id of writes(s)) n[id]!++;
  });
  return n;
}

/** Locals that only pass on a constant or another local are left out. */
function names(body: St[], f: FnIR): St[] {
  const n = writeCounts(f, body);
  const same = new Map<number, Ex>();
  walk(body, (s) => {
    if (s.k !== "set" || n[s.id] !== 1) return;
    if (s.e.op === "const" || s.e.op === "table" || (s.e.op === "get" && n[s.e.v] === 1)) same.set(s.id, s.e);
  });
  if (!same.size) return body;
  const real = (e: Ex): Ex => (e.op === "get" && same.has(e.v) ? real(same.get(e.v)!) : e);
  return mapBody(body, real);
}

/**
 * An f64 that only ever gets f32 values is kept as an f32: the same numbers,
 * and twice as many of them side by side.
 */
export function narrow(f: FnIR): boolean {
  const wide = new Set(f.locals.flatMap((l, id) => (l.t === "f64" && !l.sum && !f.params.includes(id) ? [id] : [])));
  /** The same value as an f32, when it surely is one. */
  const small = (e: Ex): Ex | null => {
    if (e.op === "get" && wide.has(e.v)) return get(e.v, "f32");
    if (e.op !== "sel") return asF32(e);
    const [a, b] = [small(e.a[1]!), small(e.a[2]!)];
    return a && b && sel(e.a[0]!, a, b);
  };
  for (let size = -1; size !== wide.size; ) {
    size = wide.size;
    walk(f.body, (s) => {
      for (const id of writes(s)) if (s.k !== "set" || s.id !== id || !small(s.e)) wide.delete(id);
    });
  }
  if (!wide.size) return false;
  for (const id of wide) f.locals[id] = { ...f.locals[id]!, t: "f32" };
  const visit = (body: St[]): St[] => body.map((s) => withBodies(s.k === "set" && wide.has(s.id) ? { ...s, e: small(s.e)! } : s, visit));
  f.body = mapBody(visit(f.body), (e) => (e.op === "get" && e.t === "f64" && wide.has(e.v) ? cvt(get(e.v, "f32"), "f64") : e));
  return true;
}

const keeps = (e: Ex): boolean => e.op === "tee" || e.a.some(keeps);

/** Without locals nobody reads. */
function prune(body: St[]): St[] {
  const read = new Set<number>();
  walk(body, (s) => {
    for (const e of exprsOf(s)) walkEx(e, (x) => (x.op === "get" || x.op === "sumget" || x.op === "tee") && read.add(x.v));
  });
  const keep = (b: St[]): St[] =>
    b.flatMap((s): St[] => {
      if ((s.k === "set" || s.k === "reduce" || s.k === "sumnew" || s.k === "sumadd") && !read.has(s.id) && !exprsOf(s).some(keeps)) return [];
      const t = withBodies(s, keep);
      if (t.k === "if" && !t.a.length && !t.b.length && !keeps(t.c)) return [];
      if ((t.k === "for" || t.k === "each") && !t.body.length) return [];
      return [t];
    });
  return keep(body);
}

/**
 * Each `tee` as a step of its own before the one it's in. The outputs start
 * with this: their own changes may drop a part of an expression, and a `tee` in
 * it would go missing. What reads it is always later, so early is fine.
 */
export function untee(body: readonly St[]): St[] {
  return body.flatMap((s): St[] => {
    const before: St[] = [];
    const one = withExprs(s, (e) =>
      mapEx(e, (x) => {
        if (x.op !== "tee") return x;
        before.push({ k: "set", id: x.v, e: x.a[0]! });
        return get(x.v, x.t);
      }),
    );
    return [...before, withBodies(one, untee)];
  });
}

// ── In front of loops ───────────────────────────────────────────────────────

/** What can be worked out early or for nothing: no memory reads, nothing that can stop the program. */
function movable(e: Ex): boolean {
  if (e.op === "load" || e.op === "tee" || e.op === "gget" || e.op === "sumget" || e.op.includes("load")) return false;
  if ((e.op === "div" || e.op === "rem") && (e.t === "i32" || e.t === "u32") && (e.a[1]!.op !== "const" || e.a[1]!.v === 0)) return false;
  return e.a.every(movable);
}
const trivial = (e: Ex): boolean => e.op === "const" || e.op === "get" || e.op === "table" || e.op === "vconst" || e.op === "sumget" || e.op === "gget" || (e.op === "cvt" && (e.t === "i32" || e.t === "u32") && (e.a[0]!.t === "i32" || e.a[0]!.t === "u32") && trivial(e.a[0]!));

/** Whether these steps can jump out of themselves (past `next`, a loop's own next round, when given). A call may stop the program. */
function leaves(body: readonly St[], next = -1): boolean {
  const own = new Set([next]);
  let out = false;
  walk(body, (s) => {
    if (s.k === "block" || s.k === "loop") own.add(s.label);
    if (s.k === "for") own.add(s.label).add(s.next);
    if (s.k === "return" || s.k === "fail" || s.k === "call" || (s.k === "break" && !own.has(s.label))) out = true;
  });
  return out;
}

/** The parts of a whole-number sum. Whole numbers wrap around, so any order gives the same. */
const addends = (e: Ex): Ex[] => (e.t !== "i32" ? [e] : e.op === "add" ? e.a.flatMap(addends) : e.op === "sub" ? [...addends(e.a[0]!), ...addends(e.a[1]!).map((x) => un("neg", x))] : [e]);

const sumOf = (parts: readonly Ex[]): Ex => parts.reduce((a, b) => bin("add", a, b));

/** Moves what stays the same in a loop in front of it; with `checks`, also one check of a whole range instead of one per round. */
export function hoist(body: St[], f: FnIR, checks: boolean): St[] {
  const counts = writeCounts(f, body);
  const defs = new Map<number, Ex>();
  walk(body, (s) => {
    if (s.k === "set" && counts[s.id] === 1) defs.set(s.id, s.e);
  });

  const visit = (list: St[]): St[] => list.flatMap((s) => (s.k === "loop" || s.k === "for" || s.k === "each" ? loop(s) : [withBodies(s, visit)]));

  const loop = (raw: St & { k: "loop" | "for" | "each" }): St[] => {
    const s = withBodies(raw, visit) as typeof raw;
    const written = new Set<number>(s.k === "loop" ? [] : [s.id]);
    walk(s.body, (x) => writes(x).forEach((id) => written.add(id)));
    const still = (e: Ex): boolean => (e.op === "get" ? !written.has(e.v) : e.a.every(still));
    const pre: St[] = [];
    const moved = new Map<string, Ex>();
    const lift = (e: Ex): Ex => {
      if (trivial(e)) return e;
      if (still(e) && movable(e)) {
        const k = keyOf(e);
        let g = moved.get(k);
        if (!g) {
          const id = f.locals.push({ t: e.t, name: "still" }) - 1;
          counts[id] = 1;
          pre.push({ k: "set", id, e });
          defs.set(id, e);
          moved.set(k, (g = get(id, e.t)));
        }
        return g;
      }
      // (x + y) + z as x + (y + z), when only x changes in the loop.
      if ((e.op === "add" || e.op === "sub") && e.t === "i32") {
        const all = addends(e);
        const calm = all.filter((x) => still(x) && movable(x));
        if (calm.length > 1 && calm.length < all.length) return bin("add", lift(sumOf(all.filter((x) => !calm.includes(x)))), lift(sumOf(calm)));
      }
      let changed = false;
      const a = e.a.map((x) => {
        const y = lift(x);
        if (y !== x) changed = true;
        return y;
      });
      return changed ? { ...e, a } : e;
    };
    // Values first, whole statements before parts so they keep their names.
    const values = (list: St[]): St[] =>
      list.flatMap((x): St[] => {
        if (x.k === "set" && counts[x.id] === 1 && still(x.e) && movable(x.e)) {
          written.delete(x.id);
          pre.push(x);
          return [];
        }
        return [withBodies(withExprs(x, lift), values)];
      });
    let rest = values(s.body);
    // Then checks that hold for the whole loop at once.
    if (checks && s.k !== "loop") {
      // The loop itself keeps its counter from `lo` to under `hi`: a place in a list that ends at `hi` needs no check at all.
      const proven = (c: Ex) => c.op === "inside" && c.a[0]!.op === "get" && c.a[0]!.v === s.id && still(c.a[1]!) && keyOf(c.a[1]!) === keyOf(s.hi) && rangeOf(s.lo)[0] >= 0;
      const without = (list: St[]): St[] => list.flatMap((x) => (x.k === "check" && proven(x.c) ? [] : [withBodies(x, without)]));
      rest = without(rest);
      const none = bin("ge", s.lo, s.hi);
      // A loop that can stop early never gets to its last places.
      const full = !leaves(rest, s.next);
      const after: St[] = [];
      let certain = true;
      for (const x of rest) {
        const c = certain && x.k === "check" ? wholeRange(s, x.c, still, full) : null;
        if (c) pre.push({ ...(x as St & { k: "check" }), c: or(none, c) });
        else after.push(x);
        if (leaves([x])) certain = false;
      }
      rest = after;
    }
    // Checks that only some rounds get to stay where they are, but nobody has to look when they hold for the whole range.
    if (checks && s.k === "each") {
      const safe = new Map<string, Ex>();
      const quick = (list: St[]): St[] =>
        list.map((x) => {
          const c = x.k === "check" ? wholeRange(s, x.c, still, true) : null;
          if (!c) return withBodies(x, quick);
          const k = keyOf(c);
          if (!safe.has(k)) {
            const id = f.locals.push({ t: "bool", name: "safe" }) - 1;
            counts[id] = 1;
            pre.push({ k: "set", id, e: c });
            safe.set(k, get(id, "bool"));
          }
          return { k: "if", c: not(safe.get(k)!), a: [x], b: [] };
        });
      rest = quick(rest);
    }
    return [...pre, { ...s, body: rest }];
  };

  /** One check that covers every round, or null. */
  const wholeRange = (s: St & { k: "for" | "each" }, c: Ex, still: (e: Ex) => boolean, full: boolean): Ex | null => {
    if (still(c) && movable(c)) return c;
    if (c.t === "bool" && (c.op === "and" || c.op === "or")) {
      // Every round has `a or b`: `a` for the whole loop when it doesn't change, else `b` in every round.
      if (c.op === "or" && !(still(c.a[0]!) && movable(c.a[0]!))) return null;
      const [a, b] = [wholeRange(s, c.a[0]!, still, full), wholeRange(s, c.a[1]!, still, full)];
      return a && b && bin(c.op, a, b);
    }
    if (!full || c.op !== "inside") return null;
    const [i, n] = c.a as [Ex, Ex];
    if (!still(n) || !movable(n)) return null;
    const l = linear(i, s.id, still, defs);
    if (!l || l.k <= 0 || !movable(l.base)) return null;
    // In f64, where nothing overflows: base + k·lo ≥ 0 and base + k·(the last round's counter) < n.
    const at = (x: Ex) => bin("add", cvt(l.base, "f64"), bin("mul", x, num("f64", l.k)));
    const [lo, hi] = [cvt(s.lo, "f64"), cvt(s.hi, "f64")];
    const step = s.k === "for" ? s.step : 1;
    const below = step === 1 ? bin("sub", at(hi), num("f64", l.k)) : at(bin("add", lo, bin("mul", un("floor", bin("div", bin("sub", bin("sub", hi, num("f64", 1)), lo), num("f64", step))), num("f64", step))));
    return and(bin("ge", at(lo), num("f64", 0)), bin("lt", below, cvt(n, "f64")));
  };
  return visit(body);
}

/**
 * `e` as base + k·counter, with a base that stays the same in the loop; null
 * when it isn't. `deep` is asked instead of `still` for what a local was made
 * from, which may have changed since.
 */
export function linear(e: Ex, counter: number, still: (e: Ex) => boolean, defs: ReadonlyMap<number, Ex>, deep = still): { k: number; base: Ex } | null {
  if (e.op === "get" && e.v === counter) return { k: 1, base: num("i32", 0) };
  if (still(e)) return { k: 0, base: e };
  if (e.t !== "i32") return null;
  if (e.op === "get") {
    const d = defs.get(e.v);
    return d ? linear(d, counter, deep, defs) : null;
  }
  const [x, y] = e.a as [Ex, Ex];
  if (e.op === "add" || e.op === "sub") {
    const a = linear(x, counter, still, defs, deep);
    const b = a && linear(y, counter, still, defs, deep);
    return a && b ? { k: e.op === "add" ? a.k + b.k : a.k - b.k, base: bin(e.op, a.base, b.base) } : null;
  }
  if ((e.op === "mul" || e.op === "shl") && y.op === "const") {
    const by = e.op === "mul" ? y.v : 2 ** (y.v & 31);
    const a = linear(x, counter, still, defs, deep);
    return a && Math.abs(a.k * by) < 65536 ? { k: a.k * by, base: bin("mul", a.base, num("i32", by)) } : null;
  }
  return null;
}

// ── Once instead of twice ───────────────────────────────────────────────────

interface Known {
  /** The first time it's worked out: this node becomes a `tee` when it's needed again. */
  node: Ex | null;
  id: number;
  reads: Set<number>;
  memory: boolean;
}

/** Works each value out once where the same one is needed again. */
export function share(body: St[], f: FnIR, checks: boolean): St[] {
  type Seen = Map<string, Known>;
  const facts = (e: Ex) => {
    const reads = new Set<number>();
    let memory = false;
    walkEx(e, (x) => {
      if (x.op === "get" || x.op === "sumget") reads.add(x.v);
      if (x.op === "gget" || x.op.includes("load")) memory = true;
    });
    return { reads, memory };
  };
  const forget = (seen: Seen, ids: Iterable<number>, memory: boolean) => {
    const gone = new Set(ids);
    if (!gone.size && !memory) return;
    for (const [k, v] of seen) if ((memory && v.memory) || gone.has(v.id) || [...v.reads].some((r) => gone.has(r))) seen.delete(k);
  };
  const touchesMemory = (s: St): boolean => s.k === "store" || s.k === "call" || s.k === "fill" || s.k === "copy" || s.k === "tofront" || s.k === "mem" || s.k === "new" || s.k === "gset" || bodiesOf(s).some((b) => b.some(touchesMemory));
  const allWrites = (s: St): number[] => {
    const out: number[] = [];
    walk([s], (x) => out.push(...writes(x)));
    return out;
  };
  const visit = (e: Ex, seen: Seen): Ex => {
    if (trivial(e)) return e;
    // Where an array starts: the outputs have their own form for it.
    if (e.t === "ref") return { ...e, a: e.a.map((x) => visit(x, seen)) };
    const k = keyOf(e);
    const known = seen.get(k);
    if (known) {
      if (known.id < 0) {
        known.id = f.locals.push({ t: e.t, name: "once" }) - 1;
        const node = known.node!;
        const first = { ...node };
        Object.assign(node, { op: "tee", a: [first], v: known.id, s: "" });
      }
      return get(known.id, e.t);
    }
    // One side of a choice may not run (JavaScript's `?:` and `&&`), so what it works out stays its own.
    const a = e.a.map((x, i) => visit(x, i > 0 && (e.op === "sel" || (e.t === "bool" && (e.op === "and" || e.op === "or"))) ? new Map(seen) : seen));
    const node: Ex = { ...e, a };
    if (e.op !== "tee") seen.set(k, { node, id: -1, ...facts(e) });
    return node;
  };
  const list = (stmts: St[], seen: Seen): St[] =>
    stmts.flatMap((raw): St[] => {
      if (raw.k === "check" && checks) {
        const k = `check ${keyOf(raw.c)}`;
        if (seen.has(k)) return [];
        const s = withExprs(raw, (e) => visit(e, seen));
        seen.set(k, { node: null, id: -1, ...facts(raw.c) });
        return [s];
      }
      const inLoop = raw.k === "loop" || raw.k === "for" || raw.k === "each";
      const s = withExprs(raw, (e) => visit(e, seen));
      const ids = allWrites(raw);
      const memory = touchesMemory(raw);
      if (inLoop) forget(seen, ids, memory);
      const t = withBodies(s, (b) => list(b, new Map(seen)));
      if (!inLoop) forget(seen, ids, memory);
      // The value a local was just given is known under that name.
      if (raw.k === "set" && t.k === "set" && !trivial(raw.e)) {
        const k = keyOf(raw.e);
        const fact = facts(raw.e);
        if (!fact.reads.has(raw.id)) {
          const had = seen.get(k);
          if (!had) seen.set(k, { node: null, id: raw.id, ...fact });
          else if (had.id < 0) had.id = raw.id;
        }
      }
      return [t];
    });
  return list(body, new Map());
}

/** All of it, in an order where each step feeds the next. */
export function optimize(f: FnIR, checked: boolean) {
  f.body = tidy(f.body, f);
  // What became an f32 can make others f32s too.
  while (narrow(f)) f.body = tidy(f.body, f);
  f.body = tidy(hoist(f.body, f, !checked), f);
  f.body = untee(prune(share(f.body, f, !checked)));
}

/** The last round, on an output's own form of the program. */
export function finish(f: FnIR) {
  f.body = tidy(f.body, f);
  f.body = tidy(hoist(f.body, f, false), f);
  f.body = prune(share(f.body, f, false));
}
