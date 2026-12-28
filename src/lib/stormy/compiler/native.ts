/**
 * The third output: C for a computer's own processor (engine/stormy). It's printed from the very form WebAssembly is
 * printed from, one operation after the other, so checks, vectors of 128 bits and the order of adding are the same, and
 * so are the answers. What each operation does is in engine/stormy/native/stormy.h.
 *
 * Why C and not machine code of our own: clang and GCC know every processor, and what they do better than a browser
 * (which has milliseconds for it) is all there is to win. The app never loads this file.
 */
import type { Elem } from "./ast";
import { canFallOff } from "./check";
import { bin, exprsOf, get, INIT, isComparison, isFloat, not, num, SIZE, walk, walkEx, type Ex, type FnIR, type ModuleIR, type St, type Ty } from "./ir";
import { MAX_BYTES } from "./js";
import { lanesOf, lower, WHY } from "./wasm";

const TYPE: Record<Ty, string> = { i32: "uint32_t", u32: "uint32_t", bool: "uint32_t", ref: "uint32_t", f32: "float", f64: "double", v128: "v128" };
/** The math functions there's a version of that rounds like the browsers' (native/core-math). */
const MATH: Record<string, string> = { sin: "cr_sin", cos: "cr_cos", asin: "cr_asin", atan2: "cr_atan2", exp: "cr_exp", fmod: "fmod" };
const COMPARE: Record<string, string> = { eq: "==", ne: "!=", lt: "<", le: "<=", gt: ">", ge: ">=" };
const PLAIN: Record<string, string> = { add: "+", sub: "-", mul: "*", div: "/", and: "&", or: "|", xor: "^" };

function constant(t: Ty, v: number): string {
  if (!isFloat(t)) return `${v >>> 0}u`;
  const f = t === "f32" ? "f" : "";
  if (Number.isNaN(v)) return t === "f32" ? "st_f32_of(0x7fc00000u)" : "st_f64_of(0x7ff8000000000000ull)";
  if (!Number.isFinite(v)) return `${v < 0 ? "-" : ""}__builtin_inf${f}()`;
  const s = Object.is(v, -0) ? "-0" : String(v);
  return `(${/[.e]/.test(s) ? s : `${s}.0`}${f})`;
}

const result = (f: FnIR) => (f.rets.length === 0 ? "void" : f.rets.length === 1 ? TYPE[f.rets[0]!] : `r_${f.name}`);
const heading = (f: FnIR) => `static ${result(f)} f_${f.name.replace("$", "")}(P *restrict p${f.params.map((id) => `, ${TYPE[f.locals[id]!.t]} l${id}`).join("")})`;

function printFn(f: FnIR): string {
  const lines: string[] = [];
  let pad = "  ";
  let temps = 0;
  const put = (s: string) => void lines.push(pad + s);
  const within = (body: () => void) => {
    pad += "  ";
    body();
    pad = pad.slice(2);
  };
  const used = new Set<number>();
  const jumped = new Set<number>();
  let allocates = false;
  walk(f.body, (s) => {
    if ("id" in s) used.add(s.id);
    if (s.k === "call") s.rets.forEach((r) => used.add(r));
    if (s.k === "new") allocates = true;
    if (s.k === "break") jumped.add(s.label);
    for (const e of exprsOf(s)) walkEx(e, (x) => (x.op === "get" || x.op === "tee") && used.add(x.v));
  });

  /** Works a value out into a name of its own, so that everything happens in WebAssembly's order (C has none within an expression). */
  const keep = (t: Ty, c: string): string => {
    const name = `t${temps++}`;
    put(`const ${TYPE[t]} ${name} = ${c};`);
    return name;
  };
  const ex = (e: Ex): string => {
    if (e.op === "const") return constant(e.t, e.v);
    if (e.op === "vconst") {
      const b = lanesOf(e.s);
      return `st_v(${[0, 4, 8, 12].map((i) => `${(b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16) | (b[i + 3]! << 24)) >>> 0}u`).join(", ")})`;
    }
    if (e.op === "tee") {
      put(`l${e.v} = ${ex(e.a[0]!)};`);
      return keep(e.t, `l${e.v}`);
    }
    return keep(e.t, value(e, e.a.map(ex)));
  };
  const value = (e: Ex, [a = "", b = "", c = ""]: string[]): string => {
    const t = e.a[0]?.t ?? e.t;
    const signed = t !== "u32";
    const s = (x: string) => (isFloat(t) || !signed ? x : `(int32_t)${x}`);
    switch (e.op) {
      case "get": return `l${e.v}`;
      case "gget": return `p->s_${e.s}`;
      case "load": return `st_load_${e.s}(m, ${a}, ${e.v}u)`;
      case "sel": return `${a} ? ${b} : ${c}`;
      case "math": {
        const name = MATH[e.s];
        if (!name) throw new Error(`There's no native version of ${e.s} yet`);
        return `${name}(${[a, b].slice(0, e.a.length).join(", ")})`;
      }
      case "bits": return e.t === "f32" ? `st_f32_of(${a})` : `st_bits(${a})`;
      case "not": return `!${a}`;
      case "inside": return `${a} < ${b}`;
      case "cvt":
        if (e.t === "bool") return `${a} != 0`;
        if (isFloat(e.t)) return `(${TYPE[e.t]})${isFloat(t) || t !== "i32" ? a : `(int32_t)${a}`}`;
        return isFloat(t) ? `st_${e.t === "u32" ? "u32" : "i32"}_${t}(${a})` : a;
    }
    if (e.op.includes(".")) {
      const name = `st_${e.op.replace(".", "_")}`;
      const from = [a, b, c].slice(0, e.a.length);
      if (e.op.includes("load")) return `${name}(m, ${from[0]}, ${e.v}u${[...from.slice(1), ...(e.op.endsWith("_lane") ? [e.s] : [])].map((x) => `, ${x}`).join("")})`;
      return `${name}(${[...from, ...(e.op.endsWith("_lane") ? [e.v] : e.op === "i8x16.shuffle" ? [e.s] : [])].join(", ")})`;
    }
    if (isComparison(e.op)) return `${s(a)} ${COMPARE[e.op]} ${s(b)}`;
    if (isFloat(e.t)) {
      const f = e.t === "f32" ? "f" : "";
      if (PLAIN[e.op]) return `${a} ${PLAIN[e.op]} ${b}`;
      switch (e.op) {
        case "neg": return `-${a}`;
        case "abs": return `__builtin_fabs${f}(${a})`;
        case "nearest": return `__builtin_rint${f}(${a})`;
        case "copysign": return `__builtin_copysign${f}(${a}, ${b})`;
        case "min": case "max": case "round": return `st_${e.t}_${e.op}(${[a, b].slice(0, e.a.length).join(", ")})`;
        case "sqrt": case "floor": case "ceil": case "trunc": return `__builtin_${e.op}${f}(${a})`;
      }
      throw new Error(`No native code for ${e.op}`);
    }
    switch (e.op) {
      case "neg": return `0u - ${a}`;
      case "abs": return `(int32_t)${a} < 0 ? 0u - ${a} : ${a}`;
      case "min": return `${s(a)} < ${s(b)} ? ${a} : ${b}`;
      case "max": return `${s(a)} > ${s(b)} ? ${a} : ${b}`;
      case "shl": return `${a} << (${b} & 31)`;
      case "shr": return signed ? `st_shr_s(${a}, ${b})` : `${a} >> (${b} & 31)`;
      case "clz": return `st_clz(${a})`;
      case "div": return signed ? `st_div_s(${a}, ${b})` : `${a} / ${b}`;
      case "rem": return signed ? `st_rem_s(${a}, ${b})` : `${a} % ${b}`;
    }
    if (!PLAIN[e.op]) throw new Error(`No native code for ${e.op}`);
    return `${a} ${PLAIN[e.op]} ${b}`;
  };

  const stop = (code: number) => put(`st_stop(&p->vm, ${code});`);
  const block = (body: readonly St[]) => body.forEach(st);
  /** What's open around the current step, innermost last. A body can be there twice, with the same labels, so each gets a name of its own. */
  const open: { label: number; name: string }[] = [];
  let names = 0;
  const inside = (label: number, body: () => void) => {
    if (!jumped.has(label)) return body();
    const name = `L${names++}`;
    open.push({ label, name });
    body();
    open.pop();
    put(`${name}:;`);
  };
  /** `if (c) { ... }` */
  const when = (c: string, body: () => void) => {
    put(`if (${c}) {`);
    within(body);
    put("}");
  };
  const st = (s: St): void => {
    switch (s.k) {
      case "set": return put(`l${s.id} = ${ex(s.e)};`);
      case "gset": return put(`p->s_${s.name} = ${ex(s.e)};`);
      case "mem": {
        const [at, x] = s.a.map(ex);
        return put(`st_${s.op.replace(".", "_")}(m, ${at}, ${s.v}u, ${x}${s.op.endsWith("_lane") ? `, ${s.lane}` : ""});`);
      }
      case "check": return when(`__builtin_expect(!${ex(s.c)}, 0)`, () => stop(-(s.line * 4 + WHY.indexOf(s.why))));
      case "if":
        put(`if (${ex(s.c)}) {`);
        within(() => block(s.a));
        if (s.b.length) {
          put("} else {");
          within(() => block(s.b));
        }
        return put("}");
      case "block":
        return inside(s.label, () => {
          put("{");
          within(() => block(s.body));
          put("}");
        });
      case "break": return put(`goto ${open.findLast((o) => o.label === s.label)!.name};`);
      case "loop":
        return inside(s.label, () => {
          put("for (;;) {");
          within(() => block(s.body));
          put("}");
        });
      case "for": {
        const i = get(s.id, "i32");
        put(`l${s.id} = ${ex(s.lo)};`);
        return inside(s.label, () => when(ex(bin("lt", s.lo, s.hi)), () => {
          put("for (;;) {");
          within(() => {
            inside(s.next, () => {
              put("{");
              within(() => block(s.body));
              put("}");
            });
            if (s.step === 1) {
              put(`l${s.id} = ${ex(bin("add", i, num("i32", 1)))};`);
              return put(`if (${ex(not(bin("lt", i, s.hi)))}) break;`);
            }
            // A big step could wrap around past the end, so what's left is looked at first.
            const hi = ex(s.hi);
            put(`if (${hi} - l${s.id} <= ${s.step}u) break;`);
            put(`l${s.id} += ${s.step}u;`);
          });
          put("}");
        }));
      }
      case "call": {
        const call = `f_${s.fn.replace("$", "")}(p${s.args.map(ex).map((a) => `, ${a}`).join("")})`;
        if (!s.rets.length) return put(`${call};`);
        if (s.rets.length === 1) return put(`l${s.rets[0]} = ${call};`);
        const got = `t${temps++}`;
        put(`const r_${s.fn} ${got} = ${call};`);
        return s.rets.forEach((r, i) => put(`l${r} = ${got}.r${i};`));
      }
      case "return": {
        const got = s.e.map(ex);
        if (allocates) put("p->vm.top = arena;");
        return put(got.length < 2 ? `return${got.length ? ` ${got[0]}` : ""};` : `return (r_${f.name}){${got.join(", ")}};`);
      }
      case "fail": return stop(s.msg + 1);
      case "new": {
        const size = SIZE[s.elem];
        const n = ex(s.count);
        when(`${n} > ${MAX_BYTES / size}u`, () => stop(-(s.line * 4 + WHY.indexOf("size"))));
        return put(`l${s.id} = st_alloc(&p->vm, ${n} * ${size}u);`);
      }
      case "fill": {
        const to = ex(s.ref);
        // Zero, or a byte: anything else became a loop (wasm.ts, `fills`).
        const x = s.e.op === "const" && s.e.v === 0 ? "0" : ex(s.e);
        return put(`memset(m + ${to}, (int)${x}, (size_t)(${ex(bin("mul", s.n, num("i32", SIZE[s.elem as Elem])))}));`);
      }
      case "copy": {
        const [to, from] = [ex(s.to), ex(s.from)];
        return put(`memmove(m + ${to}, m + ${from}, (size_t)(${ex(bin("mul", s.n, num("i32", SIZE[s.elem as Elem])))}));`);
      }
      default: throw new Error(`No native code for ${s.k}`);
    }
  };
  block(f.body);
  if (canFallOff(f.body) && allocates) put("p->vm.top = arena;");
  if (f.rets.length) put("__builtin_unreachable();");

  const mine = f.locals.flatMap((l, id) => (used.has(id) && !f.params.includes(id) ? [`  ${TYPE[l.t]} l${id} = ${l.t === "v128" ? "{0}" : "0"};`] : []));
  return [`${heading(f)} {`, "  uint8_t *const m = p->vm.mem;", "  (void)m;", ...(allocates ? ["  const uint32_t arena = p->vm.top;"] : []), ...mine, ...lines, "}", ""].join("\n");
}

/** One C file for a program: `st_<name>` in it is what native/stormy.c opens. Uses the program up, like `printWasm`. */
export function printNative(name: string, program: ModuleIR): string {
  const { top } = lower(program);
  const fns = [...program.fns.values()];
  const id = name.replace(/\W/g, "_");
  const exported = fns.filter((f) => f.exported);
  const back = (t: Ty, x: string) => (t === "i32" ? `(double)(int32_t)${x}` : `(double)${x}`);
  const given = (t: Ty, x: string) => (isFloat(t) ? `(${TYPE[t]})${x}` : `(uint32_t)(int64_t)${x}`);
  return [
    `// Made from ${name}.stormy by its compiler. Change that file, not this one.`,
    '#include "stormy.h"',
    "",
    "typedef struct {",
    "  st_vm vm;",
    ...program.states.map((s) => `  ${TYPE[s.t]} s_${s.name};`),
    "} P;",
    "",
    ...fns.filter((f) => f.rets.length > 1).map((f) => `typedef struct { ${f.rets.map((t, i) => `${TYPE[t]} r${i};`).join(" ")} } r_${f.name};`),
    ...fns.map((f) => `${heading(f)};`),
    "",
    ...fns.map(printFn),
    ...exported.map((f) =>
      [
        `static int c_${f.name}(st_vm *vm, const double *a, double *r) {`,
        "  jmp_buf here, *const before = vm->back;",
        "  vm->back = &here;",
        "  const int stopped = setjmp(here);",
        "  if (!stopped) {",
        `    ${f.rets.length ? `const ${result(f)} x = ` : ""}f_${f.name}((P *)vm${f.params.map((p, i) => `, ${given(f.locals[p]!.t, `a[${i}]`)}`).join("")});`,
        ...f.rets.map((t, i) => `    r[${i}] = ${back(t, f.rets.length === 1 ? "x" : `x.r${i}`)};`),
        "  }",
        "  (void)a, (void)r;",
        "  vm->back = before;",
        "  return stopped;",
        "}",
        "",
      ].join("\n"),
    ),
    "static void reset(st_vm *vm) {",
    "  P *const p = (P *)vm;",
    "  (void)p;",
    ...program.states.map((s) => `  p->s_${s.name} = ${constant(s.t, s.init)};`),
    "}",
    ...(program.fns.has(INIT) ? ["static void init(st_vm *vm) { f_init((P *)vm); }"] : []),
    `static const st_fn fns[] = {${exported.map((f) => `{"${f.name}", ${f.params.length}, ${f.rets.length}, c_${f.name}}`).join(", ")}};`,
    `__attribute__((visibility("default"))) const st_program st_${id} = {"${name}", sizeof(P), ${top}u, ${program.fns.has(INIT) ? "init" : "0"}, reset, fns, ${exported.length}};`,
    "",
  ].join("\n");
}
