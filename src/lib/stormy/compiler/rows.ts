/**
 * Rows and parts of arrays, taken apart into the whole array and how far in
 * they start. Plain JavaScript needs it because a `subarray` for each row would
 * cost more than the row's own work, and an `each` loop because its lanes read
 * from one array at places of their own, never from several arrays.
 */
import { bin, ex, get, keyOf, mapEx, num, sel, walk, withBodies, withExprs, type Ex, type FnIR, type St } from "./ir";

type Rows = ReadonlyMap<number, Ex>;
/** The locals that hold a row or a part, set in these steps, and what each is made from. */
export function rowsIn(body: readonly St[], defs: Rows): Map<number, Ex> {
  const rows = new Map<number, Ex>();
  walk(body, (s) => {
    if (s.k === "set" && s.e.t === "ref" && defs.has(s.id)) rows.set(s.id, s.e);
  });
  return rows;
}

/** The whole array a reference is a part of. With `rows`, also through their names. */
export function whole(e: Ex, rows?: Rows): Ex {
  if (e.op === "part") return whole(e.a[0]!, rows);
  if (e.op === "get") {
    const row = rows?.get(e.v);
    const from = row && whole(row, rows);
    return from && from.op !== "sel" ? from : e;
  }
  if (e.op !== "sel") return e;
  const [a, b] = [whole(e.a[1]!, rows), whole(e.a[2]!, rows)];
  return keyOf(a) === keyOf(b) ? a : { ...e, a: [e.a[0]!, a, b] };
}

/** `body` with only whole arrays in the locals `ids` (all set in it), and each start in a local of its own. */
export function splitRefs(f: FnIR, body: St[], ids: Iterable<number>, rows?: Rows): St[] {
  const starts = new Map<number, number>();
  for (const id of ids) starts.set(id, f.locals.push({ t: "i32", name: `${f.locals[id]!.name}_at` }) - 1);
  const zero = num("i32", 0);
  const start = (e: Ex): Ex => (e.op === "part" ? bin("add", start(e.a[0]!), e.a[1]!) : e.op === "sel" ? sel(e.a[0]!, start(e.a[1]!), start(e.a[2]!)) : e.op === "get" && starts.has(e.v) ? get(starts.get(e.v)!, "i32") : zero);
  const loads = (e: Ex) => mapEx(e, (x) => (x.op === "load" ? { ...x, a: [whole(x.a[0]!, rows), bin("add", start(x.a[0]!), x.a[1]!)] } : x));
  const visit = (list: St[]): St[] =>
    list.flatMap((raw): St[] => {
      const s = withBodies(withExprs(raw, loads), visit);
      if (s.k === "set" && starts.has(s.id)) return [{ ...s, e: whole(s.e, rows) }, { k: "set", id: starts.get(s.id)!, e: start(s.e) }];
      if (s.k === "new") return [s, { k: "set", id: starts.get(s.id)!, e: zero }];
      if (s.k === "store") return [{ ...s, ref: whole(s.ref, rows), i: bin("add", start(s.ref), s.i) }];
      if (s.k === "tofront") return [{ ...s, ref: whole(s.ref, rows), from: bin("add", start(s.ref), s.from), i: bin("add", start(s.ref), s.i) }];
      if (s.k === "call" || s.k === "fill" || s.k === "copy") return [withExprs(s, (e) => (e.t !== "ref" ? e : ex("part", "ref", [whole(e, rows), start(e)], 0, e.s)))];
      return [s];
    });
  return visit(body);
}
