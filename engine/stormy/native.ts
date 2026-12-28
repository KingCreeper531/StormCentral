/**
 * Runs Stormy programs as machine code inside Node, in the place of WebAssembly: everything that uses a program (the app's
 * code, its tests) goes on as it is. Only for tests and measuring on Linux and Mac; it needs clang.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { compile, compiled, type CompileOptions } from "@/lib/stormy/compiler/compile";
import { printNative } from "@/lib/stormy/compiler/native";

const ROOT = path.join(process.cwd(), "engine/stormy");
const HERE = path.join(ROOT, "native");
const BUILD = path.join(ROOT, "build");
const CC = process.env.CC ?? "clang";
/** v2 is every x86-64 PC since about 2009, v3 since about 2013 to 2015 (AVX2). The numbers are the same on both. */
export const LEVEL = process.env.STORMY_LEVEL ?? (process.arch === "x64" ? "x86-64-v3" : "armv8-a");
export const FLAGS = ["-std=gnu11", "-O2", `-march=${LEVEL}`, "-ffp-contract=off", "-fno-strict-aliasing", "-fwrapv", "-fno-math-errno", "-fvisibility=hidden", "-fPIC", "-Wall", "-Wno-unused", "-Wno-unknown-pragmas", "-Wno-unknown-warning-option"];

const run = (args: string[]) => execFileSync(CC, args, { stdio: ["ignore", "inherit", "inherit"] });
/** Makes a file once for each content of `from` and set of flags; several processes may ask at once. */
function made(name: string, from: string[], args: (to: string) => string[]): string {
  const h = createHash("sha256").update([CC, ...args("")].join(" "));
  for (const f of from) h.update(readFileSync(f));
  mkdirSync(BUILD, { recursive: true });
  const to = path.join(BUILD, `${name}-${h.digest("hex").slice(0, 16)}`);
  if (!existsSync(to)) {
    const part = `${to}.${process.pid}`;
    run(args(part));
    renameSync(part, to);
  }
  return to;
}

const c = (f: string) => path.join(HERE, f);
let host: { open(library: string, symbol: string): Opened; math(which: number, x: number, y: number): number } | undefined;
const math = () => readdirSync(c("core-math")).filter((f) => f.endsWith(".c")).map((f) => path.join(c("core-math"), f));
interface Opened {
  vm: unknown;
  fns: { name: string; rets: number }[];
  call(vm: unknown, k: number, args: Float64Array, rets: Float64Array): boolean;
  memory(): ArrayBuffer;
  state(vm: unknown): ArrayBuffer;
  grow(bytes: number): void;
  size(): number;
  top(): number;
  setTop(n: number): void;
  oops(): number;
  setOops(n: number): void;
}
const library = () => made("libstormy.so", [c("stormy.c"), c("stormy.h")], (to) => [...FLAGS, "-shared", "-fvisibility=default", c("stormy.c"), "-o", to]);
function hosted() {
  if (host) return host;
  const include = path.join(path.dirname(path.dirname(process.execPath)), "include/node");
  const lib = library();
  const file = made("host.node", [c("host.c"), c("stormy.h"), ...math()], (to) => [...FLAGS, "-shared", "-I", include, c("host.c"), ...math(), lib, `-Wl,-rpath,${BUILD}`, "-o", to, ...(process.platform === "darwin" ? ["-undefined", "dynamic_lookup"] : [])]);
  const loaded = { exports: {} };
  process.dlopen(loaded, file);
  return (host = loaded.exports as typeof host & object);
}

/** The machine code of a program written in Stormy: a library's path. */
export function nativeOf(name: string, source: string, options?: CompileOptions): string {
  const text = compiled(source, options, (program) => printNative(name, program));
  mkdirSync(BUILD, { recursive: true });
  const file = path.join(BUILD, `${name}-${createHash("sha256").update(text).digest("hex").slice(0, 16)}.c`);
  if (!existsSync(file)) {
    writeFileSync(`${file}.${process.pid}`, text);
    renameSync(`${file}.${process.pid}`, file);
  }
  const wants = math().filter((f) => text.includes(`cr_${path.basename(f, ".c")}(`));
  return made(`${name}.so`, [file, c("stormy.h"), ...wants], (to) => [...FLAGS, "-shared", "-I", HERE, file, ...wants, library(), `-Wl,-rpath,${BUILD}`, "-lm", "-o", to]);
}

/** Whether every math function a program uses has a native version. */
export function nativeHas(source: string, options?: CompileOptions): boolean {
  try {
    compiled(source, options, (program) => printNative("test", program));
    return true;
  } catch (e) {
    if (String(e).includes("no native version of")) return false;
    throw e;
  }
}

/** One call of a program, for comparing engines and for running it again (native/replay.c). */
export interface Called {
  program: string;
  fn: string;
  /** Where WebAssembly, given the same memory, left another byte or gave another result; empty when it's all the same. */
  different: string;
  /** As replay.c reads it. */
  bytes(chain: number): Buffer[];
}
let listen: ((look: () => Called) => void) | null = null;
/** From the next job on, `f` hears of every call. */
export const onCall = (f: typeof listen) => void (listen = f);
/** The sum replay.c works out. */
function fnv(parts: Uint8Array[]): bigint {
  // In two halves: numbers of 64 bits are far too slow here.
  let [hi, lo] = [0xcbf29ce4, 0x84222325];
  for (const p of parts)
    for (let i = 0; i < p.length; i++) {
      lo = (lo ^ p[i]!) >>> 0;
      // Times 2^40 + 0x1b3.
      const low = (lo & 0xffff) * 0x1b3;
      const mid = (lo >>> 16) * 0x1b3 + (low >>> 16);
      hi = (Math.imul(hi, 0x1b3) + (mid >>> 16) + (lo << 8)) >>> 0;
      lo = ((mid << 16) | (low & 0xffff)) >>> 0;
    }
  return (BigInt(hi) << 32n) | BigInt(lo);
}
const padded = (b: Uint8Array) => Buffer.concat([b, new Uint8Array(-b.length & 7)]);

/** Something that looks to runtime.ts like the exports of a WebAssembly program. */
function exportsOf(file: string, name: string, wasm: Uint8Array) {
  const x = hosted()!.open(file, `st_${name.replace(/\W/g, "_")}`);
  let buffer: ArrayBuffer | null = null;
  /** The same program in WebAssembly, which goes along while somebody listens. */
  let twin: (Record<string, (...a: number[]) => unknown> & { $memory: WebAssembly.Memory; $top: WebAssembly.Global<"i32">; $reset: () => void }) | null = null;
  const args = new Float64Array(64);
  const rets = new Float64Array(16);
  const out: Record<string, unknown> = {
    $memory: {
      get buffer() {
        if (!buffer || buffer.byteLength !== x.size()) buffer = x.memory();
        return buffer;
      },
      grow: (pages: number) => x.grow(x.size() + pages * 65536),
    },
    $top: { get value() { return x.top(); }, set value(n: number) { x.setTop(n); } },
    $oops: { get value() { return x.oops(); }, set value(n: number) { x.setOops(n); } },
    $reset: () => {
      x.call(x.vm, -1, args, rets);
      twin = !listen ? null : (twin ?? (new real!.Instance(new real!.Module(wasm as BufferSource), { math: { ...Object.fromEntries(Object.getOwnPropertyNames(Math).map((n) => [n, Math[n as "sin"]])), fmod: (a: number, b: number) => a % b } }).exports as unknown as typeof twin));
      twin?.$reset();
    },
  };
  x.fns.forEach((f, k) => {
    out[f.name] = (...a: (number | boolean)[]) => {
      for (let i = 0; i < a.length; i++) args[i] = Number(a[i]);
      const top = x.top();
      const before = listen && { memory: new Uint8Array(x.memory(), 0, top).slice(), state: new Uint8Array(x.state(x.vm)).slice(), args: args.slice(0, a.length) };
      if (x.call(x.vm, k, args, rets)) throw new Error("the program stopped");
      if (before) {
        const got = rets.slice(0, f.rets);
        const after = new Uint8Array(x.memory(), 0, top);
        let different = "nothing to compare with";
        if (twin) {
          const memory = twin.$memory;
          if (memory.buffer.byteLength < top + 1024) memory.grow(Math.ceil((top + 1024 - memory.buffer.byteLength) / 65536));
          new Uint8Array(memory.buffer).set(before.memory);
          twin.$top.value = top;
          const theirs = [twin[f.name]!(...before.args)].flat().slice(0, f.rets);
          const same = Buffer.compare(new Uint8Array(memory.buffer, 0, top), after);
          const other = new Uint8Array(memory.buffer);
          const at = same ? after.findIndex((v, i) => v !== other[i]) : -1;
          different = at >= 0 ? `byte ${at} of ${top} is ${after[at]}, not ${other[at]}` : theirs.some((v, i) => !Object.is(Number(v), got[i])) ? `gives ${got.join()}, not ${theirs.join()}` : "";
        }
        listen!(() => {
          const want = fnv([after, new Uint8Array(got.buffer)]);
          return {
            program: name,
            fn: f.name,
            different,
            bytes: (chain) => {
              const head = Buffer.alloc(32);
              [chain, k, a.length, f.rets, before.state.length, top].forEach((v, i) => head.writeUInt32LE(v, 4 * i));
              head.writeBigUInt64LE(want, 24);
              return [head, Buffer.from(before.args.buffer), padded(before.state), padded(before.memory)];
            },
          };
        });
      }
      return f.rets === 0 ? undefined : f.rets === 1 ? rets[0] : Array.from(rets.subarray(0, f.rets));
    };
  });
  return out;
}

/** JavaScript's `Math` rounds like the native programs from now on: Node's own is sometimes one bit off, where today's Chromium isn't. */
export function sameMath() {
  const { math: f } = hosted()!;
  Object.assign(Math, { sin: (x: number) => f(0, x, 0), cos: (x: number) => f(1, x, 0), asin: (x: number) => f(2, x, 0), exp: (x: number) => f(3, x, 0), atan2: (y: number, x: number) => f(4, y, x) });
}

const known = new Map<string, () => Record<string, unknown>>();
const keyOf = (wasm: Uint8Array) => createHash("sha256").update(wasm).digest("hex");

/** From now on, a program whose WebAssembly is this one's runs as machine code. */
export function teach(name: string, source: string, options?: CompileOptions, wasm = compile(source, options).wasm) {
  let file: string | undefined;
  known.set(keyOf(wasm), () => exportsOf((file ??= nativeOf(name, source, options)), name, wasm));
}
/** The library of one of the app's programs. */
export const machineCode = (kernel: string) => nativeOf(kernel, readFileSync(path.join(KERNELS, `${kernel}.stormy`), "utf8"), { file: `${kernel}.stormy` });
/** The program that runs written down calls again. */
export const replay = () => made("replay", [c("replay.c"), c("stormy.h")], (to) => [...FLAGS, "-I", HERE, c("replay.c"), library(), `-Wl,-rpath,${BUILD}`, "-lpthread", "-o", to]);

let real: Pick<typeof WebAssembly, "Module" | "Instance"> | undefined;
/** Puts machine code in WebAssembly's place for the programs that were taught, and gives how many were opened. */
export function takeOver(): { opened: number; left: number } {
  const count = { opened: 0, left: 0 };
  real ??= { Module: WebAssembly.Module, Instance: WebAssembly.Instance };
  const { Module, Instance } = real;
  const natives = new WeakMap<object, () => Record<string, unknown>>();
  WebAssembly.Module = function (bytes: Uint8Array) {
    const open = known.get(keyOf(bytes));
    if (!open) {
      count.left++;
      return new Module(bytes as BufferSource);
    }
    const m = {};
    natives.set(m, open);
    return m;
  } as unknown as typeof WebAssembly.Module;
  WebAssembly.Instance = function (m: WebAssembly.Module, imports: WebAssembly.Imports) {
    const open = natives.get(m);
    if (!open) return new Instance(m, imports);
    count.opened++;
    return { exports: open() };
  } as unknown as typeof WebAssembly.Instance;
  return count;
}
/** WebAssembly is itself again, for programs not opened yet. */
export function giveBack() {
  if (real) Object.assign(WebAssembly, real);
}

export const KERNELS = path.join(process.cwd(), "src/lib/stormy/kernels");
export const kernels = () => readdirSync(KERNELS).filter((f) => f.endsWith(".stormy")).map((f) => path.basename(f, ".stormy"));
export function teachKernels(names = kernels()) {
  for (const name of names) teach(name, readFileSync(path.join(KERNELS, `${name}.stormy`), "utf8"), { file: `${name}.stormy` });
}
