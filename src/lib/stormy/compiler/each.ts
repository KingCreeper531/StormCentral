/**
 * The rule that lets the rounds of an `each` loop run side by side: no round
 * may write a place that another round reads or writes. Checked here, for both
 * outputs, once small functions are written out in place.
 */
import { StormyError, type Span } from "./errors";
import { bin, bodiesOf, exprsOf, keyOf, num, walk, walkEx, writes, type Ex, type FnIR, type St } from "./ir";
import { linear } from "./optimize";
import { rowsIn, whole } from "./rows";

/** The arrays a reference can point into, and how far in when there's only one. */
export function rootOf(ref: Ex, defs: ReadonlyMap<number, Ex>): { roots: string[]; offset: Ex | null } {
  switch (ref.op) {
    case "get": {
      const d = defs.get(ref.v);
      return d ? rootOf(d, defs) : { roots: [`local ${ref.v}`], offset: num("i32", 0) };
    }
    case "part": {
      const inner = rootOf(ref.a[0]!, defs);
      return { ...inner, offset: inner.offset && bin("add", inner.offset, ref.a[1]!) };
    }
    case "sel": return { roots: [...rootOf(ref.a[1]!, defs).roots, ...rootOf(ref.a[2]!, defs).roots], offset: null };
    case "tee": return rootOf(ref.a[0]!, defs);
    default: return { roots: [`${ref.op} ${ref.s}`], offset: num("i32", 0) };
  }
}

/** How often each local is written, and what those written once are made from. */
export function definitions(body: readonly St[]): { counts: Map<number, number>; defs: Map<number, Ex> } {
  const counts = new Map<number, number>();
  const defs = new Map<number, Ex>();
  walk(body, (s) => {
    for (const id of writes(s)) counts.set(id, (counts.get(id) ?? 0) + 1);
  });
  walk(body, (s) => {
    if (s.k === "set" && counts.get(s.id) === 1) defs.set(s.id, s.e);
    for (const e of exprsOf(s)) walkEx(e, (x) => x.op === "tee" && counts.get(x.v) === 1 && defs.set(x.v, x.a[0]!));
  });
  return { counts, defs };
}

/** Which values differ between the rounds of an `each` loop. */
export function variance(loop: St & { k: "each" }, counts: ReadonlyMap<number, number>): { differs: (e: Ex) => boolean; locals: Set<number>; jumps: boolean } {
  const locals = new Set([loop.id]);
  const differs = (e: Ex): boolean => (e.op === "get" && locals.has(e.v)) || e.a.some(differs);
  /** Some rounds may leave a block or loop before others do. */
  let jumps = false;
  let size = -1;
  const look = (body: readonly St[], split: boolean) => {
    for (const s of body) {
      if (s.k === "set" && (differs(s.e) || ((split || jumps) && counts.get(s.id) !== 1))) locals.add(s.id);
      if (s.k === "break" && split) jumps = true;
      for (const e of exprsOf(s)) walkEx(e, (x) => x.op === "tee" && differs(x.a[0]!) && locals.add(x.v));
      const inner = split || (s.k === "if" && differs(s.c));
      for (const b of bodiesOf(s)) look(b, inner);
    }
  };
  while (locals.size + Number(jumps) !== size) {
    size = locals.size + Number(jumps);
    look(loop.body, false);
  }
  return { differs, locals, jumps };
}

export function checkEach(f: FnIR) {
  const { counts, defs } = definitions(f.body);
  walk(f.body, (s) => {
    if (s.k === "each") one(s, counts, defs);
  });
}

function one(loop: St & { k: "each" }, counts: ReadonlyMap<number, number>, defs: ReadonlyMap<number, Ex>) {
  const { differs } = variance(loop, counts);
  const written = new Set([loop.id]);
  walk(loop.body, (s) => writes(s).forEach((id) => written.add(id)));
  const still = (e: Ex): boolean => (e.op === "get" ? !written.has(e.v) : e.op !== "load" && e.a.every(still));
  interface Use {
    ref: Ex;
    i: Ex;
    at: Span;
    write: boolean;
  }
  const uses: Use[] = [];
  const rows = rowsIn(loop.body, defs);
  const look = (body: St[]) => {
    for (const s of body) {
      if (s.k === "call") throw new StormyError("An `each` loop can't call this.", s.at);
      if (s.k === "tofront") throw new StormyError("`tofront` can't run inside an `each` loop.", loop.at, "Each round changes the list for the next one, so this takes a `for`.");
      if (s.k === "fill" || s.k === "copy") throw new StormyError("`fill` and `copy` can't run inside an `each` loop.", loop.at, "Write the elements one by one: `out[i] = ...`.");
      for (const e of exprsOf(s)) walkEx(e, (x) => {
        if (x.op === "sel" && x.t === "ref" && differs(x.a[0]!) && keyOf(whole(x.a[1]!, rows)) !== keyOf(whole(x.a[2]!, rows))) throw new StormyError("This `each` loop reads another array in some rounds than in others.", (s.k === "store" && s.at) || loop.at, "Read a value from each of them and pick one, or use a plain `for`.");
        if (x.op === "load") uses.push({ ref: x.a[0]!, i: x.a[1]!, at: loop.at, write: false });
        if (x.op === "math" && differs(x)) throw new StormyError(`\`${x.s === "fmod" ? "%" : x.s}\` has no form that works on several numbers at a time.`, x.at ?? loop.at, x.s === "fmod" ? "Bring the numbers into range with `if` or `floor` instead, or use a plain `for`." : "Work it out before the loop when it's the same for every round (once per radial, say), or use a plain `for`.");
      });
      if (s.k === "store") uses.push({ ref: s.ref, i: s.i, at: s.at ?? loop.at, write: true });
      bodiesOf(s).forEach(look);
    }
  };
  look(loop.body);
  const placeOf = (u: Use) => {
    const { roots, offset } = rootOf(u.ref, defs);
    const l = offset && linear(bin("add", offset, u.i), loop.id, still, defs);
    // The constant part apart, so that i * 4 and i * 4 + 3 can be told apart.
    const base = l?.base;
    const shift = base?.op === "const" ? base.v : base?.op === "add" && base.a[1]!.op === "const" ? base.a[1]!.v : 0;
    const core = base ? (base.op === "const" ? "" : keyOf(shift ? base.a[0]! : base)) : "";
    return { roots, k: l?.k ?? null, core, shift };
  };
  const places = uses.map((u) => ({ ...u, ...placeOf(u) }));
  for (const w of places) {
    if (!w.write) continue;
    if (w.k === null) throw new StormyError("The rounds of this `each` loop could write the same place.", w.at, "The place has to move with the loop, like `out[i]` or `out[r, g]`. Use `for` when it depends on something else.");
    if (w.k === 0) throw new StormyError("Every round of this `each` loop writes the same place.", w.at, "Gather into a `sum` or a variable, and write it after the loop.");
    for (const o of places) {
      if (o === w || !o.roots.some((r) => w.roots.includes(r))) continue;
      const apart = o.k === w.k && o.core === w.core && (o.shift === w.shift || Math.abs(o.shift - w.shift) < Math.abs(w.k));
      if (!apart) throw new StormyError(`This \`each\` loop writes a place that another round ${o.write ? "writes" : "reads"}.`, w.at, "Rounds run side by side, so the answer would depend on which comes first. Write into another array, or use `for`.");
    }
  }
}
