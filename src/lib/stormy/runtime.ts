/**
 * Runs what the Stormy compiler made: WebAssembly where it's allowed and has
 * SIMD, else the same program as plain JavaScript. Both give the same answers.
 * This is the only part of Stormy the app loads.
 */

export type Numbers = Uint8Array | Uint8ClampedArray | Int8Array | Uint16Array | Int16Array | Int32Array | Uint32Array | Float32Array | Float64Array;

/** An array kept in the program's memory for as long as a job runs, so several calls can use it without copying it each time. */
export interface Held<A extends Numbers = Numbers> {
  readonly array: A;
  /** Where it is in WebAssembly's memory; -1 in plain JavaScript. */
  readonly at: number;
}
export type Input<A extends Numbers> = A | Held<A>;
/** Rows of a picture, one after another. */
export interface Grid<A extends Numbers> {
  data: Input<A>;
  rows: number;
  cols: number;
}
/** Radials around the radar; `next` and `prev` give the neighbor clockwise and the one before, or -1. */
export interface Sweep<A extends Numbers> {
  data: Input<A>;
  radials: number;
  gates: number;
  next: Input<Int32Array>;
  prev: Input<Int32Array>;
}

type Kind = "u8" | "i8" | "u16" | "i16" | "i32" | "u32" | "f32" | "f64" | "bool";
/** An exported function: its inputs and results. `out` inputs are written to. */
export interface Shape {
  params: { name: string; shape: "value" | "list" | "grid" | "sweep"; num: Kind; out: boolean }[];
  returns: Kind[];
}

/** What the plain JavaScript version needs from here. */
export interface Helpers {
  i32(x: number): number;
  u32(x: number): number;
  nearest(x: number): number;
  copysign(x: number, y: number): number;
  bits(x: number): number;
  fromBits(x: number): number;
  stop(why: Why, line: number): Error;
  fail(text: string): Error;
}

export interface Source {
  name: string;
  /** The WebAssembly module in base64. */
  wasm: string;
  js: ($: Helpers) => { $reset: () => void } & Record<string, (...args: never[]) => unknown>;
  shapes: Record<string, Shape>;
  /** The texts after `fail`. */
  messages: string[];
}

export type Why = "place" | "zero" | "size";
export type Engine = "wasm" | "js";

/** A program did something it may not: read outside an array, for one. The kernel has a mistake, or its inputs don't fit together. */
export class StormyStop extends Error {
  constructor(program: string, why: Why, line: number) {
    super(`${program}.stormy, line ${line}: ${why === "place" ? "outside the array" : why === "zero" ? "divided by zero" : "this size doesn't fit"}`);
    this.name = "StormyStop";
  }
}

/** What a job gets: the program's functions, and a way to hold arrays. */
export type Job<F> = F & {
  hold<A extends Numbers>(array: A): Held<A>;
  /**
   * Room for `length` numbers (all 0) that the program writes: nothing is copied in or out, which counts for a big
   * output. Take what's needed from `array` with `slice` before the job ends; after that it's gone.
   */
  room<A extends Numbers>(kind: new (length: number) => A, length: number): Held<A>;
  /** Brings what the program wrote into a held array back into it. */
  read(held: Held): void;
};

export interface Program<F> {
  /**
   * Runs a job, with every `state` at its first value. It may run twice (once more in plain JavaScript when
   * WebAssembly gives out), so it starts from its inputs and keeps nothing.
   */
  run<T>(job: (program: Job<F>) => T, engine?: Engine): T;
  /** What the next `run` will use. */
  engine(): Engine;
}

let forced: Engine | undefined;
/** For tests and measuring: every program runs on this one until it's called again without one. */
export const useEngine = (engine?: Engine) => {
  forced = engine;
};

const NAMES: Record<Kind, string[]> = { u8: ["Uint8Array", "Uint8ClampedArray"], i8: ["Int8Array"], u16: ["Uint16Array"], i16: ["Int16Array"], i32: ["Int32Array"], u32: ["Uint32Array"], f32: ["Float32Array"], f64: ["Float64Array"], bool: [] };
/** Free bytes kept after the last array; the same as in the compiler (wasm.ts). */
const PAD = 1024;
/** WebAssembly's memory never shrinks, so one that grew past this is let go after its job. */
const KEEP = 16 * 1024 * 1024;
/** And a smaller one when nothing ran in it for this long: several programs in one worker would hold tens of megabytes for nothing. The compiled program stays, so starting again takes no time to speak of. */
const REST_MS = 5000;

const view = new DataView(new ArrayBuffer(8));
const helpers = (name: string): Helpers => ({
  i32: (x) => (x > 2147483647 ? 2147483647 : x < -2147483648 ? -2147483648 : x | 0),
  u32: (x) => (x >= 4294967295 ? 4294967295 : x > 0 ? x >>> 0 : 0),
  nearest: (x) => {
    if (!(Math.abs(x) < 4503599627370496)) return x;
    const f = Math.floor(x);
    const d = x - f;
    const r = d < 0.5 || (d === 0.5 && f % 2 === 0) ? f : f + 1;
    return r === 0 && x < 0 ? -0 : r === 0 ? x * 0 : r;
  },
  copysign: (x, y) => {
    view.setFloat64(0, y);
    return view.getUint8(0) > 127 ? -Math.abs(x) : Math.abs(x);
  },
  bits: (x) => {
    view.setFloat32(0, x);
    return view.getUint32(0);
  },
  fromBits: (x) => {
    view.setUint32(0, x);
    return view.getFloat32(0);
  },
  stop: (why, line) => new StormyStop(name, why, line),
  fail: (text) => new Error(text),
});

interface Exports {
  $memory: WebAssembly.Memory;
  $top: WebAssembly.Global<"i32">;
  $oops: WebAssembly.Global<"i32">;
  $reset: () => void;
  [name: string]: unknown;
}

const isHeld = (x: unknown): x is Held => typeof (x as Held).at === "number" && ArrayBuffer.isView((x as Held).array);
const arrayOf = (x: Input<Numbers>): Numbers => (isHeld(x) ? x.array : x);

function number(kind: Kind, v: unknown): number | boolean {
  const x = Number(v);
  return kind === "bool" ? !!v : kind === "i32" ? x | 0 : kind === "u32" ? x >>> 0 : kind === "f32" ? Math.fround(x) : x;
}

/** The arrays and numbers of a call in the order the program takes them, checked against each other. */
function unpack(program: string, fn: string, shape: Shape, args: readonly unknown[]) {
  const arrays: { from: Input<Numbers>; out: boolean; name: string }[] = [];
  const flat: (number | boolean | { array: number })[] = [];
  const bad = (text: string) => new TypeError(`${program}.${fn}: ${text}`);
  const take = (from: Input<Numbers>, kind: Kind, out: boolean, name: string, need = 0) => {
    const a = arrayOf(from);
    if (!NAMES[kind].includes(a.constructor.name)) throw bad(`${name} should be a ${NAMES[kind][0]}`);
    if (!(a.length >= need)) throw bad(`${name} is too short`);
    flat.push({ array: arrays.push({ from, out, name }) - 1 });
  };
  const count = (n: number, name: string) => {
    if (!Number.isInteger(n) || n < 0 || n > 2147483647) throw bad(`${name} should be a whole number`);
    flat.push(n);
  };
  shape.params.forEach((p, i) => {
    const v = args[i];
    if (p.shape === "value") return void flat.push(number(p.num, v));
    if (p.shape === "list") {
      take(v as Input<Numbers>, p.num, p.out, p.name);
      return void flat.push(arrayOf(v as Input<Numbers>).length);
    }
    const g = v as Grid<Numbers> & Sweep<Numbers>;
    const [rows, cols] = p.shape === "grid" ? [g.rows, g.cols] : [g.radials, g.gates];
    take(g.data, p.num, p.out, p.name, rows * cols);
    count(rows, `${p.name}'s ${p.shape === "grid" ? "rows" : "radials"}`);
    count(cols, `${p.name}'s ${p.shape === "grid" ? "cols" : "gates"}`);
    if (p.shape === "sweep") {
      take(g.next, "i32", false, `${p.name}.next`, rows);
      take(g.prev, "i32", false, `${p.name}.prev`, rows);
    }
  });
  // An array that's written to can't be a part of another one too.
  arrays.forEach((a, i) => {
    if (!a.out) return;
    const x = arrayOf(a.from);
    arrays.forEach((b, j) => {
      const y = arrayOf(b.from);
      if (i !== j && x.buffer === y.buffer && x.byteOffset < y.byteOffset + y.byteLength && y.byteOffset < x.byteOffset + x.byteLength) throw bad(`${a.name} is written to, so ${b.name} can't be the same array`);
    });
  });
  return { arrays, flat };
}

const result = (shape: Shape, got: unknown) => {
  if (!shape.returns.length) return undefined;
  const fix = (kind: Kind, v: unknown) => (kind === "bool" ? !!v : kind === "u32" ? (v as number) >>> 0 : v);
  return shape.returns.length === 1 ? fix(shape.returns[0]!, got) : shape.returns.map((k, i) => fix(k, (got as unknown[])[i]));
};

/** With a plain loop where the browser can't do it itself: `Uint8Array.from` takes 9 ms for a large program the first time. */
function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const own = (Uint8Array as { fromBase64?: (text: string) => Uint8Array<ArrayBuffer> }).fromBase64;
  if (own) return own.call(Uint8Array, text);
  const chars = atob(text);
  const bytes = new Uint8Array(chars.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = chars.charCodeAt(i);
  return bytes;
}

export function program<F>(source: Source): Program<F> {
  const { name, shapes } = source;
  let compiled: WebAssembly.Module | null | undefined;
  let kept: Exports | null = null;
  let rest: ReturnType<typeof setTimeout> | undefined;
  let plain: { job: Job<F>; reset: () => void } | null = null;

  const bytes = () => fromBase64(source.wasm);
  const imports = { math: { ...Object.fromEntries(["sin", "cos", "tan", "asin", "acos", "atan", "atan2", "exp", "log", "log2", "log10", "pow", "hypot"].map((n) => [n, Math[n as "sin"]])), fmod: (a: number, b: number) => a % b } };
  const start = (): Exports | null => {
    if (kept) return kept;
    try {
      // Throws where WebAssembly is missing, blocked by the page's rules, or without SIMD.
      if (compiled === undefined) compiled = new WebAssembly.Module(bytes());
      if (compiled) return (kept = new WebAssembly.Instance(compiled, imports).exports as Exports);
    } catch {
      compiled = null;
    }
    return null;
  };

  const inJs = (): Job<F> => {
    if (plain) {
      plain.reset();
      return plain.job;
    }
    const made = source.js(helpers(name));
    const fns = made as unknown as Record<string, (...args: unknown[]) => unknown>;
    const job: Record<string, unknown> = { hold: (array: Numbers): Held => ({ array, at: -1 }), read: () => {}, room: (kind: new (n: number) => Numbers, n: number): Held => ({ array: new kind(n), at: -1 }) };
    for (const [fn, shape] of Object.entries(shapes))
      job[fn] = (...args: unknown[]) => {
        const { arrays, flat } = unpack(name, fn, shape, args);
        return result(shape, fns[fn]!(...flat.map((x) => (typeof x === "object" ? arrayOf(arrays[x.array]!.from) : x))));
      };
    plain = { job: job as Job<F>, reset: made.$reset };
    return plain.job;
  };

  const inWasm = (x: Exports): Job<F> => {
    const memory = x.$memory;
    const room = (n: number): number => {
      const at = x.$top.value;
      const end = at + n + PAD;
      if (end > memory.buffer.byteLength)
        try {
          memory.grow(Math.ceil((end - memory.buffer.byteLength) / 65536));
        } catch (e) {
          throw new GaveOut(e as Error);
        }
      x.$top.value = (at + n + 15) & ~15;
      return at;
    };
    const raw = (a: Numbers) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    const place = (a: Numbers) => {
      const at = room(a.byteLength);
      new Uint8Array(memory.buffer, at, a.byteLength).set(raw(a));
      return at;
    };
    const back = (a: Numbers, at: number) => raw(a).set(new Uint8Array(memory.buffer, at, a.byteLength));
    const space = (kind: { new (buffer: ArrayBuffer, at: number, n: number): Numbers; BYTES_PER_ELEMENT: number }, n: number): Held => {
      const at = room(n * kind.BYTES_PER_ELEMENT);
      new Uint8Array(memory.buffer, at, n * kind.BYTES_PER_ELEMENT).fill(0);
      // Made again each time: when the memory grows, arrays that looked into it are cut off.
      return { get array() { return new kind(memory.buffer, at, n); }, at };
    };
    const job: Record<string, unknown> = { hold: (array: Numbers): Held => ({ array, at: place(array) }), read: (h: Held) => back(h.array, h.at), room: space };
    for (const [fn, shape] of Object.entries(shapes))
      job[fn] = (...args: unknown[]) => {
        const { arrays, flat } = unpack(name, fn, shape, args);
        const top = x.$top.value;
        try {
          const at = arrays.map((a) => (isHeld(a.from) ? a.from.at : place(a.from)));
          x.$oops.value = 0;
          const got = (x[fn] as (...a: unknown[]) => unknown)(...flat.map((v) => (typeof v === "object" ? at[v.array] : v)));
          arrays.forEach((a, i) => {
            if (a.out && !isHeld(a.from)) back(a.from, at[i]!);
          });
          return result(shape, got);
        } catch (e) {
          const code = x.$oops.value;
          if (code > 0) throw new Error(source.messages[code - 1]);
          if (code < -3) throw new StormyStop(name, (["place", "zero", "size"] as const)[-code % 4]!, Math.floor(-code / 4));
          throw e instanceof Error && !(e instanceof GaveOut) ? new GaveOut(e) : e;
        } finally {
          x.$top.value = top;
        }
      };
    return job as Job<F>;
  };

  return {
    run(job, engine = forced) {
      const x = engine === "js" ? null : start();
      if (!x) {
        if (engine === "wasm") throw new Error(`${name}: no WebAssembly here`);
        return job(inJs());
      }
      const top = x.$top.value;
      x.$reset();
      try {
        return job(inWasm(x));
      } catch (e) {
        if (!(e instanceof GaveOut)) throw e;
        kept = null;
        if (engine === "wasm") throw e.why;
        return job(inJs());
      } finally {
        x.$top.value = top;
        if (kept && kept.$memory.buffer.byteLength > KEEP) kept = null;
        clearTimeout(rest);
        rest = setTimeout(() => (kept = null), REST_MS);
        // In Node (tests, a server) this must not keep the process going.
        if (typeof rest === "object") rest.unref();
      }
    },
    engine: () => forced ?? (start() ? "wasm" : "js"),
  };
}

/** WebAssembly itself failed (out of memory, too deep a recursion): the job runs again in plain JavaScript. */
class GaveOut extends Error {
  constructor(readonly why: Error) {
    super(why.message);
  }
}
