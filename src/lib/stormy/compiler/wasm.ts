/**
 * The WebAssembly output: places in arrays become addresses, and the steps
 * become a binary program.
 *
 * Memory, from the start: padding, the tables, then the arena, where the
 * loader puts the inputs and `new` its arrays. `top` is the first free byte.
 * PAD bytes stay free after it, because a loop's last lanes may read and write
 * back a little past the end of an array (lanes.ts).
 */
import type { Elem } from "./ast";
import { canFallOff } from "./check";
import { bin, exprsOf, get, INIT, isComparison, isFloat, mapEx, not, num, SIZE, sizeOf, walk, walkEx, withBodies, withExprs, type Ex, type FnIR, type ModuleIR, type St, type Ty, type Why } from "./ir";
import { MAX_BYTES } from "./js";
import { vconst, vectorize } from "./lanes";
import { finish } from "./optimize";

export const PAD = 1024;
const PAGE = 65536;
/** Pages a memory may grow to (2 GB), so that no address ever wraps around. */
const MOST = 32768;
/** What the loader reads after a program stopped: a `fail` text's number + 1, or -(line × 4 + this) for a check. Line 0 is a memory that couldn't grow. */
export const WHY: readonly Why[] = ["place", "zero", "size"];

// ── Places to addresses ─────────────────────────────────────────────────────

/** `i` elements as bytes, multiplied out so that the parts that don't change in a loop can move in front of it. */
function terms(e: Ex, k: number, out: { e: Ex; k: number }[]): number {
  if (e.op === "const") return Math.imul(e.v, k);
  if (e.op === "add") return (terms(e.a[0]!, k, out) + terms(e.a[1]!, k, out)) | 0;
  if (e.op === "sub") return (terms(e.a[0]!, k, out) + terms(e.a[1]!, -k, out)) | 0;
  if (e.op === "mul" && e.a[1]!.op === "const") return terms(e.a[0]!, Math.imul(k, e.a[1]!.v), out);
  out.push({ e, k });
  return 0;
}

function lowerRefs(f: FnIR, tables: ReadonlyMap<string, number>) {
  const address = (ref: Ex, i: Ex, elem: Elem): Ex => {
    const parts: { e: Ex; k: number }[] = [];
    const c = (terms(ref, 1, parts) + terms(i, SIZE[elem], parts)) | 0;
    const sum = parts.map(({ e, k }) => (k === 1 ? e : bin("mul", e, num("i32", k)))).reduce<Ex | null>((a, b) => (a ? bin("add", a, b) : b), null);
    return sum ? bin("add", sum, num("i32", c)) : num("i32", c);
  };
  const one = (e: Ex): Ex => {
    switch (e.op) {
      case "table": return num("i32", tables.get(e.s)!);
      case "part": case "at": return address(e.a[0]!, e.a[1]!, e.s as Elem);
      case "load": return { ...e, op: "load", a: [address(e.a[0]!, e.a[1]!, e.s as Elem)] };
      default: return e.t === "ref" ? { ...e, t: "i32" } : e;
    }
  };
  const low = (e: Ex) => mapEx(e, one);
  const visit = (body: St[]): St[] =>
    body.map((s): St => {
      const x = withBodies(withExprs(s, low), visit);
      if (x.k === "store") return { k: "mem", op: STORES[x.elem], a: [address(x.ref, x.i, x.elem), x.e], v: 0, lane: 0 };
      return x;
    });
  f.body = visit(f.body);
  for (const l of f.locals) if (l.t === "ref") l.t = "i32";
}

/** `fill` with anything but zero bytes, as an `each` loop. */
function fills(f: FnIR) {
  const visit = (body: St[]): St[] =>
    body.flatMap((s): St[] => {
      if (s.k !== "fill") return [withBodies(s, visit)];
      if (SIZE[s.elem] === 1 || (s.e.op === "const" && Object.is(s.e.v, 0))) return [s];
      const id = f.locals.push({ t: "i32", name: "i" }) - 1;
      const value = f.locals.push({ t: s.e.t, name: "value" }) - 1;
      return [
        { k: "set", id: value, e: s.e },
        { k: "each", id, lo: num("i32", 0), hi: s.n, lanes: s.elem === "f64" ? 4 : 8, next: -1, body: [{ k: "store", elem: s.elem, ref: s.ref, i: get(id, "i32"), e: get(value, s.e.t) }], at: { pos: 0, end: 0 } },
      ];
    });
  f.body = visit(f.body);
}

/**
 * `tofront` in blocks of 16 bytes: each block moves up by one byte and takes in
 * the last one of the block before. How far the byte comes from is hard to
 * guess for a processor, and a wrong guess costs more than moving a few blocks
 * too many, so there are only four cases. In a block, only the bytes up to the
 * empty place move; the others (also those behind a short list) are written
 * back as they were.
 */
function fronts(f: FnIR) {
  const v = (op: string, a: Ex[], more: Partial<Ex> = {}): Ex => ({ op, t: "v128", a, v: 0, s: "", ...more });
  const up = Array.from({ length: 16 }, (_, k) => 15 + k).join();
  const one = (s: St & { k: "tofront" }): St[] => {
    const local = (t: Ty, name: string, e: Ex): [St, Ex] => {
      const id = f.locals.push({ t, name }) - 1;
      return [{ k: "set", id, e }, get(id, t)];
    };
    const [setPlace, place] = local("i32", "place", s.i);
    const [setStart, start] = local("i32", "start", { op: "at", t: "i32", a: [s.ref, s.from], v: 0, s: "u8" });
    const taken = get(s.id, "i32");
    const blocks = (n: number): St[] => {
      const was = Array.from({ length: n }, (_, i) => local("v128", "block", v("v128.load", [start], { v: 16 * i })));
      const [setLast, last] = local("v128", "last", v("i8x16.splat", [place]));
      return [
        ...was.map(([set]) => set),
        setLast,
        ...was.map(([, block], i): St => {
          const moved = v("i8x16.shuffle", [i ? was[i - 1]![1] : v("i8x16.splat", [taken]), block], { s: up });
          const places = Array.from({ length: 4 }, (_, q) => Math.imul(16 * i + 4 * q, 0x01010101) + 0x03020100).join();
          return { k: "mem", op: "v128.store", a: [start, v("v128.bitselect", [moved, block, v("i8x16.le_u", [vconst(`i32x4:${places}`), last])])], v: 16 * i, lane: 0 };
        }),
      ];
    };
    const under = (n: number, a: St[], b: St[]): St[] => [{ k: "if", c: bin("lt", place, num("i32", n)), a, b }];
    const far: St[] = [
      { k: "copy", elem: "u8", to: bin("add", start, num("i32", 1)), from: start, n: place },
      { k: "mem", op: "i32.store8", a: [start, taken], v: 0, lane: 0 },
    ];
    return [setPlace, setStart, { k: "set", id: s.id, e: { op: "load", t: "i32", a: [s.ref, place], v: 0, s: "u8" } }, ...under(32, blocks(2), under(128, blocks(8), under(256, blocks(16), far)))];
  };
  const visit = (body: St[]): St[] => body.flatMap((s) => (s.k === "tofront" ? one(s) : [withBodies(s, visit)]));
  f.body = visit(f.body);
}

// ── Operations ──────────────────────────────────────────────────────────────

const STORES: Record<Elem, string> = { u8: "i32.store8", i8: "i32.store8", u16: "i32.store16", i16: "i32.store16", i32: "i32.store", u32: "i32.store", f32: "f32.store", f64: "f64.store" };
const READS: Record<Elem, string> = { u8: "i32.load8_u", i8: "i32.load8_s", u16: "i32.load16_u", i16: "i32.load16_s", i32: "i32.load", u32: "i32.load", f32: "f32.load", f64: "f64.load" };

const table = (first: number, names: string) => names.split(" ").map((n, i) => [n, first + i] as const).filter(([n]) => n !== ".");
/** One-byte operations. A dot skips a number. */
const OPS = new Map<string, number>([
  ...table(0x28, "i32.load . f32.load f64.load i32.load8_s i32.load8_u i32.load16_s i32.load16_u"),
  ...table(0x36, "i32.store . f32.store f64.store i32.store8 i32.store16"),
  ...table(0x45, "i32.eqz i32.eq i32.ne i32.lt_s i32.lt_u i32.gt_s i32.gt_u i32.le_s i32.le_u i32.ge_s i32.ge_u"),
  ...table(0x5b, "f32.eq f32.ne f32.lt f32.gt f32.le f32.ge f64.eq f64.ne f64.lt f64.gt f64.le f64.ge i32.clz"),
  ...table(0x6a, "i32.add i32.sub i32.mul i32.div_s i32.div_u i32.rem_s i32.rem_u i32.and i32.or i32.xor i32.shl i32.shr_s i32.shr_u"),
  ...["f32", "f64"].flatMap((t, i) => table(0x8b + i * 14, "abs neg ceil floor trunc nearest sqrt add sub mul div min max copysign").map(([n, c]) => [`${t}.${n}`, c] as const)),
  ...table(0xb2, "f32.convert_i32_s f32.convert_i32_u . . f32.demote_f64 f64.convert_i32_s f64.convert_i32_u . . f64.promote_f32 i32.reinterpret_f32 . f32.reinterpret_i32"),
]);
/** Operations behind the 0xfc byte. */
const MISC = new Map<string, number>(table(0, "i32.trunc_sat_f32_s i32.trunc_sat_f32_u i32.trunc_sat_f64_s i32.trunc_sat_f64_u"));
/** SIMD operations, behind the 0xfd byte. */
const SIMD = new Map<string, number>([
  ...table(0, "v128.load v128.load8x8_s v128.load8x8_u v128.load16x4_s v128.load16x4_u . . . . . . v128.store . i8x16.shuffle . i8x16.splat . i32x4.splat . f32x4.splat f64x2.splat"),
  ...table(27, "i32x4.extract_lane i32x4.replace_lane . . f32x4.extract_lane f32x4.replace_lane f64x2.extract_lane f64x2.replace_lane"),
  ["i8x16.le_u", 42],
  ...table(55, "i32x4.eq i32x4.ne i32x4.lt_s i32x4.lt_u i32x4.gt_s i32x4.gt_u i32x4.le_s i32x4.le_u i32x4.ge_s i32x4.ge_u"),
  ...table(65, "f32x4.eq f32x4.ne f32x4.lt f32x4.gt f32x4.le f32x4.ge f64x2.eq f64x2.ne f64x2.lt f64x2.gt f64x2.le f64x2.ge"),
  ...table(77, "v128.not v128.and v128.andnot v128.or v128.xor v128.bitselect v128.any_true"),
  ...table(84, "v128.load8_lane v128.load16_lane v128.load32_lane v128.load64_lane v128.store8_lane v128.store16_lane v128.store32_lane v128.store64_lane v128.load32_zero v128.load64_zero f32x4.demote_f64x2_zero f64x2.promote_low_f32x4"),
  ...table(103, "f32x4.ceil f32x4.floor f32x4.trunc f32x4.nearest"),
  ...table(116, "f64x2.ceil f64x2.floor . . . . f64x2.trunc"),
  ...table(135, "i16x8.extend_low_i8x16_s . i16x8.extend_low_i8x16_u"),
  ["f64x2.nearest", 148],
  ...table(160, "i32x4.abs i32x4.neg"),
  ...table(167, "i32x4.extend_low_i16x8_s i32x4.extend_high_i16x8_s i32x4.extend_low_i16x8_u i32x4.extend_high_i16x8_u i32x4.shl i32x4.shr_s i32x4.shr_u i32x4.add . . i32x4.sub . . . i32x4.mul i32x4.min_s i32x4.min_u i32x4.max_s i32x4.max_u"),
  ...table(199, "i64x2.extend_low_i32x4_s i64x2.extend_high_i32x4_s"),
  ...table(224, "f32x4.abs f32x4.neg . f32x4.sqrt f32x4.add f32x4.sub f32x4.mul f32x4.div f32x4.min f32x4.max"),
  ...table(236, "f64x2.abs f64x2.neg . f64x2.sqrt f64x2.add f64x2.sub f64x2.mul f64x2.div f64x2.min f64x2.max"),
  ...table(248, "i32x4.trunc_sat_f32x4_s i32x4.trunc_sat_f32x4_u f32x4.convert_i32x4_s f32x4.convert_i32x4_u i32x4.trunc_sat_f64x2_s_zero i32x4.trunc_sat_f64x2_u_zero f64x2.convert_low_i32x4_s f64x2.convert_low_i32x4_u"),
]);

const TYPE: Record<Ty, number> = { i32: 0x7f, u32: 0x7f, bool: 0x7f, ref: 0x7f, f32: 0x7d, f64: 0x7c, v128: 0x7b };
const VOID = 0x40;
/** Functions the compiler adds; the `$` keeps them apart from the source's names. */
const ALLOC = "$alloc";
const RESET = "$reset";

const leb = (n: number): number[] => {
  const out: number[] = [];
  let v = n >>> 0;
  do {
    out.push((v & 127) | (v > 127 ? 128 : 0));
    v >>>= 7;
  } while (v);
  return out;
};
const sleb = (n: number): number[] => {
  const out: number[] = [];
  let v = n | 0;
  for (;;) {
    const b = v & 127;
    v >>= 7;
    const last = (v === 0 && !(b & 64)) || (v === -1 && !!(b & 64));
    out.push(last ? b : b | 128);
    if (last) return out;
  }
};
const float = (v: number, size: 4 | 8): number[] => {
  const d = new DataView(new ArrayBuffer(8));
  if (size === 4) d.setFloat32(0, v, true);
  else d.setFloat64(0, v, true);
  return Array.from(new Uint8Array(d.buffer, 0, size));
};
const text = (s: string): number[] => {
  const b = Array.from(new TextEncoder().encode(s));
  return [...leb(b.length), ...b];
};
const list = (items: number[][]): number[] => [...leb(items.length), ...items.flat()];

/** A vector constant's 16 bytes, from `f64x2:1,2`. */
export function lanesOf(s: string): number[] {
  const [shape, values] = s.split(":") as [string, string];
  return values.split(",").flatMap((x) => {
    const v = Number(x);
    if (shape === "f64x2") return float(v, 8);
    if (shape === "f32x4") return float(v, 4);
    return [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
  });
}

// ── The module ──────────────────────────────────────────────────────────────

/** For programs that come from anyone: what they may use before they're stopped. */
export interface Bounds {
  /** The pages of 64 kB the memory may grow to. */
  pages: number;
  /** About how many operations a job may take, in STEPs. After that it stops with this one of the program's `fail` texts. */
  steps: number;
  message: number;
}
/** Operations that count as one: work is counted at the start of every function and of every round of a loop. */
export const STEP = 8;
/** A function that comes from JavaScript takes about as long as this many operations. */
const FAR = 40;
/** The global that holds what's left of a job's steps. */
const LEFT = "$left";

/** Every function in the form both WebAssembly and native code are printed from: arrays as addresses, `each` as lanes. Gives the first free byte behind the tables. */
export function lower(program: ModuleIR) {
  // Tables first, each on a 16-byte step.
  const tables = new Map<string, number>();
  let top = PAD;
  for (const t of program.tables) {
    tables.set(t.name, top);
    top = (top + t.count * SIZE[t.elem] + 15) & ~15;
  }
  for (const f of program.fns.values()) {
    fills(f);
    fronts(f);
    vectorize(f);
    lowerRefs(f, tables);
    finish(f);
  }
  return { top };
}

export function printWasm(program: ModuleIR, bounds?: Bounds): Uint8Array<ArrayBuffer> {
  if (bounds) program.states.push({ name: LEFT, t: "i32", init: bounds.steps });
  const { top } = lower(program);

  const types: number[][] = [];
  const typeOf = (from: Ty[], to: Ty[]): number => {
    const t = [0x60, ...list(from.map((x) => [TYPE[x]])), ...list(to.map((x) => [TYPE[x]]))];
    const at = types.findIndex((x) => x.join() === t.join());
    return at >= 0 ? at : types.push(t) - 1;
  };
  // Math functions come from JavaScript, so both outputs use the same ones.
  const math: { name: string; type: number }[] = [];
  let allocates = false;
  for (const f of program.fns.values())
    walk(f.body, (s) => {
      if (s.k === "new") allocates = true;
      for (const e of exprsOf(s)) walkEx(e, (x) => {
        if (x.op === "math" && !math.some((m) => m.name === x.s)) math.push({ name: x.s, type: typeOf(x.a.map(() => "f64"), ["f64"]) });
      });
    });
  const index = new Map<string, number>();
  math.forEach((m, i) => index.set(`math ${m.name}`, i));
  const all = [...program.fns.values()];
  all.forEach((f, i) => index.set(f.name, math.length + i));
  if (allocates) index.set(ALLOC, math.length + all.length);
  index.set(RESET, index.size);
  // Globals: top, oops, then the states.
  const globals = new Map(program.states.map((s, i) => [s.name, i + 2]));

  const bodies = all.map((f) => printFn(f, index, globals, bounds));
  const kinds = all.map((f) => leb(typeOf(f.params.map((p) => f.locals[p]!.t), f.rets)));
  if (allocates) {
    bodies.push(allocator());
    kinds.push(leb(typeOf(["i32"], ["i32"])));
  }
  const constant = (t: Ty, v: number) => (t === "f64" ? [0x44, ...float(v, 8)] : t === "f32" ? [0x43, ...float(v, 4)] : [0x41, ...sleb(v)]);
  // Every job starts from the states' first values.
  bodies.push([0, ...program.states.flatMap((s) => [...constant(s.t, s.init), 0x24, ...leb(globals.get(s.name)!)]), 0x0b]);
  kinds.push(leb(typeOf([], [])));
  const section = (id: number, body: number[]) => [id, ...leb(body.length), ...body];
  const init = index.get(INIT);
  return Uint8Array.from([
    0, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
    ...section(1, list(types)),
    ...section(2, list(math.map((m) => [...text("math"), ...text(m.name), 0, ...leb(m.type)]))),
    ...section(3, list(kinds)),
    ...section(5, list([[1, ...leb(Math.ceil((top + PAD) / PAGE)), ...leb(bounds?.pages ?? MOST)]])),
    ...section(6, list([[0x7f, 1, 0x41, ...sleb(top), 0x0b], [0x7f, 1, 0x41, 0, 0x0b], ...program.states.map((s) => [TYPE[s.t], 1, ...constant(s.t, s.init), 0x0b])])),
    ...section(7, list([[...text("$memory"), 2, 0], [...text("$top"), 3, 0], [...text("$oops"), 3, 1], [...text(RESET), 0, ...leb(index.get(RESET)!)], ...all.filter((f) => f.exported).map((f) => [...text(f.name), 0, ...leb(index.get(f.name)!)])])),
    ...(init === undefined ? [] : section(8, leb(init))),
    ...section(10, list(bodies.map((b) => [...leb(b.length), ...b]))),
  ]);
}

/** Takes zeroed bytes from the arena, making the memory larger when it's full. */
function allocator(): number[] {
  // (bytes) with locals start = 1 and pages = 2
  return [
    ...list([[...leb(2), 0x7f]]),
    0x23, 0, 0x22, 1, 0x20, 0, 0x6a, 0x41, ...sleb(PAD + PAGE - 1), 0x6a, 0x41, 16, 0x76, 0x3f, 0, 0x6b, 0x22, 2, // pages still needed
    0x41, 0, 0x4a, 0x04, VOID, 0x20, 2, 0x40, 0, 0x41, ...sleb(-1), 0x46, 0x04, VOID,
    0x41, ...sleb(-WHY.indexOf("size")), 0x24, 1, 0x00, 0x0b, 0x0b,
    0x20, 1, 0x20, 0, 0x6a, 0x41, 15, 0x6a, 0x41, ...sleb(-16), 0x71, 0x24, 0,
    0x20, 1, 0x41, 0, 0x20, 0, 0xfc, 11, 0,
    0x20, 1, 0x0b,
  ];
}

function printFn(f: FnIR, index: ReadonlyMap<string, number>, globals: ReadonlyMap<string, number>, bounds?: Bounds): number[] {
  const code: number[] = [];
  const put = (...b: number[]) => void code.push(...b);
  // Inputs first, then the locals in use, by type.
  const used = new Set<number>();
  let allocates = false;
  walk(f.body, (s) => {
    if ("id" in s) used.add(s.id);
    if (s.k === "call") s.rets.forEach((r) => used.add(r));
    if (s.k === "new") allocates = true;
    for (const e of exprsOf(s)) walkEx(e, (x) => (x.op === "get" || x.op === "tee") && used.add(x.v));
  });
  const spare: { t: Ty; at: number }[] = [];
  /** Places in `code` that hold a local's number, filled in at the end when all are known. */
  const local = (op: number, id: number) => put(op, -1 - id);
  const temps = new Map<string, number>();
  /** A local for a value needed twice within one operation. `deep` keeps nested ones apart. */
  const temp = (t: Ty, deep: string): number => {
    const k = `${TYPE[t]} ${deep}`;
    let id = temps.get(k);
    if (id === undefined) {
      id = f.locals.length + spare.push({ t, at: 0 }) - 1;
      temps.set(k, id);
    }
    return id;
  };
  const op = (name: string) => {
    const one = OPS.get(name);
    if (one !== undefined) return put(one);
    const misc = MISC.get(name);
    if (misc !== undefined) return put(0xfc, ...leb(misc));
    const simd = SIMD.get(name);
    if (simd === undefined) throw new Error(`No WebAssembly for ${name}`);
    put(0xfd, ...leb(simd));
  };
  const memory = (offset: number) => put(0, ...leb(offset));

  let depth = 0;
  const ex = (e: Ex): void => {
    depth++;
    value(e);
    depth--;
  };
  const value = (e: Ex): void => {
    const [a, b, c] = e.a as [Ex, Ex, Ex];
    const t = a?.t ?? e.t;
    switch (e.op) {
      case "const":
        if (e.t === "f64") return put(0x44, ...float(e.v, 8));
        if (e.t === "f32") return put(0x43, ...float(e.v, 4));
        return put(0x41, ...sleb(e.v));
      case "vconst": return put(0xfd, 12, ...lanesOf(e.s));
      case "get": return local(0x20, e.v);
      case "tee":
        ex(a);
        return local(0x22, e.v);
      case "gget": return put(0x23, ...leb(globals.get(e.s)!));
      case "load":
        ex(a);
        op(READS[e.s as Elem]);
        return memory(e.v);
      case "sel":
        ex(b);
        ex(c);
        ex(a);
        return e.t === "v128" ? put(0x1c, 1, 0x7b) : put(0x1b);
      case "math":
        e.a.forEach(ex);
        return put(0x10, ...leb(index.get(`math ${e.s}`)!));
      case "bits":
        ex(a);
        return op(e.t === "f32" ? "f32.reinterpret_i32" : "i32.reinterpret_f32");
      case "not":
        ex(a);
        return put(0x45);
      case "inside":
        ex(a);
        ex(b);
        return put(0x49);
      case "cvt": {
        ex(a);
        if (e.t === "bool") {
          if (a.t === "f64") return put(0x44, ...float(0, 8), 0x62);
          if (a.t === "f32") return put(0x43, ...float(0, 4), 0x5c);
          return put(0x41, 0, 0x47);
        }
        if (isFloat(e.t)) {
          if (isFloat(a.t)) return op(e.t === "f64" ? "f64.promote_f32" : "f32.demote_f64");
          return op(`${e.t}.convert_i32_${a.t === "i32" ? "s" : "u"}`);
        }
        if (isFloat(a.t)) return op(`i32.trunc_sat_${a.t}_${e.t === "u32" ? "u" : "s"}`);
        return;
      }
    }
    if (e.op.includes(".")) {
      // A single instruction, with an offset, a lane or bytes after it.
      e.a.forEach(ex);
      op(e.op);
      if (e.op.includes("load")) {
        memory(e.v);
        if (e.op.endsWith("_lane")) put(Number(e.s));
      } else if (e.op.endsWith("_lane")) put(e.v);
      else if (e.op === "i8x16.shuffle") put(...e.s.split(",").map(Number));
      return;
    }
    const sign = t === "u32" ? "u" : "s";
    if (isComparison(e.op)) {
      if (!isFloat(t) && e.op === "eq" && b.op === "const" && b.v === 0) {
        ex(a);
        return put(0x45);
      }
      ex(a);
      ex(b);
      return op(isFloat(t) ? `${t}.${e.op}` : e.op === "eq" || e.op === "ne" ? `i32.${e.op}` : `i32.${e.op}_${sign}`);
    }
    if (isFloat(e.t)) {
      if (e.op === "round") {
        // Math.round: halves go up, and what rounds to zero from below is -0.
        const [x, down] = [temp(e.t, `x${depth}`), temp(e.t, `d${depth}`)];
        ex(a);
        local(0x22, x);
        op(`${e.t}.floor`);
        local(0x22, down);
        const k = (v: number) => (e.t === "f64" ? put(0x44, ...float(v, 8)) : put(0x43, ...float(v, 4)));
        k(1);
        op(`${e.t}.add`);
        local(0x20, down);
        local(0x20, x);
        local(0x20, down);
        op(`${e.t}.sub`);
        k(0.5);
        op(`${e.t}.ge`);
        put(0x1b);
        local(0x20, x);
        return op(`${e.t}.copysign`);
      }
      e.a.forEach(ex);
      return op(`${e.t}.${e.op}`);
    }
    switch (e.op) {
      case "neg":
        put(0x41, 0);
        ex(a);
        return put(0x6b);
      case "abs": {
        const x = temp("i32", `x${depth}`);
        put(0x41, 0);
        ex(a);
        local(0x22, x);
        put(0x6b);
        local(0x20, x);
        local(0x20, x);
        put(0x41, 0, 0x48);
        return put(0x1b);
      }
      case "min": case "max": {
        const [x, y] = [temp("i32", `x${depth}`), temp("i32", `d${depth}`)];
        ex(a);
        local(0x22, x);
        ex(b);
        local(0x22, y);
        local(0x20, x);
        local(0x20, y);
        op(`i32.${e.op === "min" ? "lt" : "gt"}_${sign}`);
        return put(0x1b);
      }
      case "div": {
        // The lowest number over -1 would stop WebAssembly; JavaScript's | 0 wraps it around.
        if (e.t === "i32" && b.op !== "const") {
          const [x, y] = [temp("i32", `x${depth}`), temp("i32", `d${depth}`)];
          ex(a);
          local(0x21, x);
          ex(b);
          local(0x22, y);
          put(0x41, ...sleb(-1), 0x46, 0x04, 0x7f, 0x41, 0);
          local(0x20, x);
          put(0x6b, 0x05);
          local(0x20, x);
          local(0x20, y);
          return put(0x6d, 0x0b);
        }
        ex(a);
        if (e.t === "i32" && b.v === -1) return put(0x41, ...sleb(-1), 0x6c);
        ex(b);
        return op(`i32.div_${sign}`);
      }
      case "mul": {
        const shift = b.op === "const" ? Math.log2(b.v) : NaN;
        ex(a);
        if (Number.isInteger(shift)) return put(0x41, ...sleb(shift), 0x74);
        ex(b);
        return put(0x6c);
      }
    }
    e.a.forEach(ex);
    op(e.op === "rem" || e.op === "shr" ? `i32.${e.op}_${sign}` : `i32.${e.op}`);
  };

  /** What's open around the current step, innermost last: a label, or -1. */
  const open: number[] = [];
  const nest = (label: number, body: () => void) => {
    open.push(label);
    body();
    open.pop();
    put(0x0b);
  };
  const jumped = new Set<number>();
  walk(f.body, (s) => {
    if (s.k === "break") jumped.add(s.label);
  });
  const saved = allocates ? temp("i32", "arena") : -1;
  const leave = () => {
    if (!allocates) return;
    local(0x20, saved);
    put(0x24, 0);
  };
  const stop = (code: number) => put(0x41, ...sleb(code), 0x24, 1, 0x00);
  /** Takes what these steps cost from what's left, and stops when there's nothing left. */
  const pay = (body: readonly St[]) => {
    if (!bounds) return;
    let cost = sizeOf(body);
    walk(body, (s) => exprsOf(s).forEach((e) => walkEx(e, (x) => void (x.op === "math" && (cost += FAR)))));
    const left = leb(globals.get(LEFT)!);
    put(0x23, ...left, 0x41, ...sleb(1 + Math.ceil(cost / STEP)), 0x6b, 0x24, ...left, 0x23, ...left, 0x41, 0, 0x48, 0x04, VOID);
    stop(bounds.message + 1);
    put(0x0b);
  };
  const block = (body: readonly St[]) => body.forEach(st);
  const within = (label: number, body: () => void) => {
    if (!jumped.has(label)) return body();
    put(0x02, VOID);
    nest(label, body);
  };
  const st = (s: St): void => {
    switch (s.k) {
      case "set":
        ex(s.e);
        return local(0x21, s.id);
      case "gset":
        ex(s.e);
        return put(0x24, ...leb(globals.get(s.name)!));
      case "mem":
        s.a.forEach(ex);
        op(s.op);
        memory(s.v);
        if (s.op.endsWith("_lane")) put(s.lane);
        return;
      case "check":
        ex(s.c);
        put(0x45, 0x04, VOID);
        stop(-(s.line * 4 + WHY.indexOf(s.why)));
        return put(0x0b);
      case "if":
        ex(s.c);
        put(0x04, VOID);
        return nest(-1, () => {
          block(s.a);
          if (!s.b.length) return;
          put(0x05);
          block(s.b);
        });
      case "block": return within(s.label, () => block(s.body));
      case "break": {
        const at = open.lastIndexOf(s.label);
        if (at < 0) throw new Error("A jump to a place that isn't around it");
        return put(0x0c, ...leb(open.length - 1 - at));
      }
      case "loop":
        return within(s.label, () => {
          put(0x03, VOID);
          pay(s.body);
          nest(-1, () => {
            const last = s.body.at(-1);
            if (last?.k === "if" && !last.b.length && last.a.length === 1 && last.a[0]!.k === "break" && last.a[0]!.label === s.label) {
              // Ends when `c`: once more when not.
              block(s.body.slice(0, -1));
              ex(not(last.c));
              return put(0x0d, 0);
            }
            block(s.body);
            if (canFallOff(s.body)) put(0x0c, 0);
          });
          // Only a `break` gets past a loop.
          if (!jumped.has(s.label)) put(0x00);
        });
      case "for": {
        const i = get(s.id, "i32");
        ex(s.lo);
        local(0x21, s.id);
        return within(s.label, () => {
          ex(bin("lt", s.lo, s.hi));
          put(0x04, VOID);
          nest(-1, () => {
            put(0x03, VOID);
            pay(s.body);
            nest(-1, () => {
              within(s.next, () => block(s.body));
              if (s.step === 1) {
                ex(bin("lt", { ...bin("add", i, num("i32", 1)), op: "tee", a: [bin("add", i, num("i32", 1))], v: s.id }, s.hi));
                return put(0x0d, 0);
              }
              // A big step could wrap around past the end, so what's left is looked at first.
              ex(s.hi);
              ex(i);
              put(0x6b, 0x41, ...sleb(s.step), 0x4b, 0x04, VOID);
              nest(-1, () => {
                ex(bin("add", i, num("i32", s.step)));
                local(0x21, s.id);
                put(0x0c, 1);
              });
            });
          });
        });
      }
      case "call":
        s.args.forEach(ex);
        put(0x10, ...leb(index.get(s.fn)!));
        return [...s.rets].reverse().forEach((r) => local(0x21, r));
      case "return":
        s.e.forEach(ex);
        leave();
        return put(0x0f);
      case "fail": return stop(s.msg + 1);
      case "new": {
        const size = SIZE[s.elem];
        ex(s.count);
        put(0x41, ...sleb(MAX_BYTES / size), 0x4b, 0x04, VOID);
        stop(-(s.line * 4 + WHY.indexOf("size")));
        put(0x0b);
        ex(bin("mul", s.count, num("i32", size)));
        put(0x10, ...leb(index.get(ALLOC)!));
        return local(0x21, s.id);
      }
      case "fill": {
        ex(s.ref);
        // Zero, or a byte (see `fills`).
        ex(s.e.op === "const" && s.e.v === 0 ? num("i32", 0) : s.e);
        ex(bin("mul", s.n, num("i32", SIZE[s.elem])));
        return put(0xfc, 11, 0);
      }
      case "copy":
        ex(s.to);
        ex(s.from);
        ex(bin("mul", s.n, num("i32", SIZE[s.elem])));
        return put(0xfc, 10, 0, 0);
      default: throw new Error(`No WebAssembly for ${s.k}`);
    }
  };

  if (allocates) {
    put(0x23, 0);
    local(0x21, saved);
  }
  pay(f.body);
  block(f.body);
  if (canFallOff(f.body)) {
    leave();
    if (f.rets.length) put(0x00);
  } else put(0x00);
  put(0x0b);

  // Now every local is known: number them, inputs first.
  const slot = new Map<number, number>();
  f.params.forEach((p, i) => slot.set(p, i));
  const everything = [...f.locals.map((l, id) => ({ t: l.t, id })).filter((l) => used.has(l.id) && !slot.has(l.id)), ...spare.map((s, i) => ({ t: s.t, id: f.locals.length + i }))];
  const groups: number[][] = [];
  for (const t of [0x7f, 0x7d, 0x7c, 0x7b]) {
    const mine = everything.filter((l) => TYPE[l.t] === t);
    for (const l of mine) slot.set(l.id, slot.size);
    if (mine.length) groups.push([...leb(mine.length), t]);
  }
  return [...list(groups), ...code.flatMap((b) => (b < 0 ? leb(slot.get(-1 - b)!) : [b]))];
}
