/**
 * The plain JavaScript output: the fallback where WebAssembly with SIMD is
 * missing or blocked, and the second opinion in tests. One number at a time on
 * typed arrays, with the same answers bit for bit, sums in lanes included.
 */
import type { Elem } from "./ast";
import { bin, ex as make, get, INIT, isFloat, keyOf, mapEx, num, sel, sizeOf, walk, withBodies, withExprs, bodiesOf, exprsOf, type Ex, type FnIR, type ModuleIR, type St } from "./ir";
import { finish } from "./optimize";

export const ARRAYS: Record<Elem, string> = { u8: "Uint8Array", i8: "Int8Array", u16: "Uint16Array", i16: "Int16Array", i32: "Int32Array", u32: "Uint32Array", f32: "Float32Array", f64: "Float64Array" };
/** Largest array a program can make, in elements times bytes. */
export const MAX_BYTES = 2 ** 30;
/** An `each` loop with a sum is written out lane by lane up to this size; a bigger one picks its pile as it goes. */
const UNROLL = 600;

const RESERVED = new Set("break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with let static yield await async of Math undefined NaN Infinity arguments eval".split(" "));

/**
 * A piece of an array as the whole array and how far in it starts, because
 * making a `subarray` for each row would cost more than the row's own work.
 */
function splitRefs(f: FnIR) {
  const starts = new Map<number, number>();
  f.locals.slice().forEach((l, id) => {
    if (l.t === "ref" && !f.params.includes(id)) starts.set(id, f.locals.push({ t: "i32", name: `${l.name}_at` }) - 1);
  });
  const zero = num("i32", 0);
  const whole = (e: Ex): Ex => {
    if (e.op === "part") return whole(e.a[0]!);
    if (e.op !== "sel") return e;
    const [a, b] = [whole(e.a[1]!), whole(e.a[2]!)];
    return keyOf(a) === keyOf(b) ? a : { ...e, a: [e.a[0]!, a, b] };
  };
  const start = (e: Ex): Ex => (e.op === "part" ? bin("add", start(e.a[0]!), e.a[1]!) : e.op === "sel" ? sel(e.a[0]!, start(e.a[1]!), start(e.a[2]!)) : e.op === "get" && starts.has(e.v) ? get(starts.get(e.v)!, "i32") : zero);
  const loads = (e: Ex) => mapEx(e, (x) => (x.op === "load" ? { ...x, a: [whole(x.a[0]!), bin("add", start(x.a[0]!), x.a[1]!)] } : x));
  const visit = (body: St[]): St[] =>
    body.flatMap((raw): St[] => {
      const s = withBodies(withExprs(raw, loads), visit);
      if (s.k === "set" && f.locals[s.id]!.t === "ref") return [{ ...s, e: whole(s.e) }, { k: "set", id: starts.get(s.id)!, e: start(s.e) }];
      if (s.k === "new") return [s, { k: "set", id: starts.get(s.id)!, e: zero }];
      if (s.k === "store") return [{ ...s, ref: whole(s.ref), i: bin("add", start(s.ref), s.i) }];
      if (s.k === "tofront") return [{ ...s, ref: whole(s.ref), from: bin("add", start(s.ref), s.from), i: bin("add", start(s.ref), s.i) }];
      if (s.k === "call" || s.k === "fill" || s.k === "copy") return [withExprs(s, (e) => (e.t !== "ref" ? e : make("part", "ref", [whole(e), start(e)], 0, e.s)))];
      return [s];
    });
  f.body = visit(f.body);
}

export function printJs(source: ModuleIR): string {
  const program = { ...source, fns: new Map([...source.fns].map(([name, f]) => [name, { ...f, locals: f.locals.map((l) => ({ ...l })) }])) };
  for (const f of program.fns.values()) {
    splitRefs(f);
    finish(f);
  }
  const lines: string[] = ['"use strict";', "const { i32: $i32, u32: $u32, nearest: $nearest, copysign: $copysign, bits: $bits, fromBits: $fromBits, stop: $stop, fail: $fail } = $;"];
  for (const t of program.tables) lines.push(`const ${ident(t.name)} = new ${ARRAYS[t.elem]}(${t.count});`);
  for (const s of program.states) lines.push(`let ${ident(s.name)};`);
  lines.push(`function reset$() { ${program.states.map((s) => `${ident(s.name)} = ${s.t === "bool" ? s.init !== 0 : number(s.init)};`).join(" ")} }`, "reset$();");
  for (const f of program.fns.values()) lines.push(printFn(f, program));
  if (program.fns.has(INIT)) lines.push(`${ident(INIT)}();`);
  lines.push(`return { $reset: reset$, ${[...program.fns.values()].filter((f) => f.exported).map((f) => `${f.name}: ${ident(f.name)}`).join(", ")} };`);
  return lines.join("\n");
}

/** Names from the source can't clash with JavaScript's words or the names made here (which have a $). */
const ident = (name: string) => (RESERVED.has(name) ? `${name}$` : name === INIT ? "init$" : name);

function number(v: number): string {
  if (Number.isNaN(v)) return "NaN";
  if (v === Infinity) return "Infinity";
  if (v === -Infinity) return "-Infinity";
  return Object.is(v, -0) ? "-0" : String(v);
}

function printFn(f: FnIR, program: ModuleIR): string {
  // Names as in the source where they're free, numbered where they aren't.
  const taken = new Set<string>([...program.tables.map((t) => ident(t.name)), ...program.states.map((s) => ident(s.name)), ...[...program.fns.keys()].map(ident)]);
  const names = f.locals.map((l) => {
    const want = ident(l.name);
    let n = want;
    for (let i = 1; taken.has(n); i++) n = `${want}$${i}`;
    taken.add(n);
    return n;
  });
  const used = new Set<number>();
  walk(f.body, (s) => {
    if ("id" in s) used.add(s.id);
    if (s.k === "call") s.rets.forEach((r) => used.add(r));
    for (const e of exprsOf(s)) mapEx(e, (x) => (x.op === "tee" && used.add(x.v), x));
  });
  const pile = (id: number, k: number) => `${names[id]}$${k}p`;

  const ex = (e: Ex): string => {
    const [a, b, c] = e.a as [Ex, Ex, Ex];
    const A = () => ex(a);
    const B = () => ex(b);
    const round = (s: string) => (e.t === "f32" ? `Math.fround(${s})` : `(${s})`);
    switch (e.op) {
      case "const": return e.t === "bool" ? String(e.v !== 0) : e.v < 0 || Object.is(e.v, -0) ? `(${number(e.v)})` : number(e.v);
      case "get": return names[e.v]!;
      case "gget": case "table": return ident(e.s);
      case "tee": return `(${names[e.v]} = ${A()})`;
      case "sumget": {
        // Always added in the same order: halves of the piles, then halves of those.
        let p = Array.from({ length: f.locals[e.v]!.sum! }, (_, k) => pile(e.v, k));
        const add = (x: string, y: string) => (e.t === "f32" ? `Math.fround(${x} + ${y})` : `(${x} + ${y})`);
        while (p.length > 2) p = foldPiles(p, add);
        return add(p[0]!, p[1]!);
      }
      case "part": return b.op === "const" && b.v === 0 ? A() : `${A()}.subarray(${B()})`;
      case "load": return `${A()}[${B()}]`;
      case "sel": return `(${A()} ? ${B()} : ${ex(c)})`;
      case "math": return e.s === "fmod" ? `(${A()} % ${B()})` : `Math.${e.s}(${e.a.map(ex).join(", ")})`;
      case "bits": return e.t === "f32" ? `$fromBits(${A()})` : `$bits(${A()})`;
      case "inside": return `(${A()} >>> 0 < ${B()})`;
      case "eq": return `(${A()} === ${B()})`;
      case "ne": return `(${A()} !== ${B()})`;
      case "lt": return `(${A()} < ${B()})`;
      case "le": return `(${A()} <= ${B()})`;
      case "gt": return `(${A()} > ${B()})`;
      case "ge": return `(${A()} >= ${B()})`;
      case "not": return `!${A()}`;
      case "cvt":
        if (e.t === "bool") return `(${A()} !== 0)`;
        if (a.t === "bool") return `(${A()} ? 1 : 0)`;
        if (e.t === "f64") return A();
        if (e.t === "f32") return `Math.fround(${A()})`;
        if (isFloat(a.t)) return `$${e.t}(${A()})`;
        return e.t === "u32" ? `(${A()} >>> 0)` : `(${A()} | 0)`;
    }
    if (e.t === "bool") return `(${A()} ${e.op === "and" ? "&&" : e.op === "or" ? "||" : "!=="} ${B()})`;
    if (isFloat(e.t)) {
      switch (e.op) {
        case "add": return round(`${A()} + ${B()}`);
        case "sub": return round(`${A()} - ${B()}`);
        case "mul": return round(`${A()} * ${B()}`);
        case "div": return round(`${A()} / ${B()}`);
        case "neg": return `(-${A()})`;
        case "sqrt": return round(`Math.sqrt(${A()})`);
        case "nearest": case "copysign": return `$${e.op}(${e.a.map(ex).join(", ")})`;
        default: return `Math.${e.op}(${e.a.map(ex).join(", ")})`;
      }
    }
    const end = e.t === "u32" ? ">>> 0" : "| 0";
    switch (e.op) {
      case "add": return `(${A()} + ${B()} ${end})`;
      case "sub": return `(${A()} - ${B()} ${end})`;
      case "mul": return e.t === "u32" ? `(Math.imul(${A()}, ${B()}) >>> 0)` : `Math.imul(${A()}, ${B()})`;
      case "div": return `(${A()} / ${B()} ${end})`;
      case "rem": return `(${A()} % ${B()} ${end})`;
      case "neg": return `(-${A()} ${end})`;
      case "abs": return `(Math.abs(${A()}) ${end})`;
      case "min": case "max": return `Math.${e.op}(${A()}, ${B()})`;
      case "clz": return `Math.clz32(${A()})`;
      case "shr": return e.t === "u32" ? `(${A()} >>> ${B()})` : `(${A()} >> ${B()})`;
    }
    const sign = { and: "&", or: "|", xor: "^", shl: "<<" }[e.op as "and"];
    if (!sign) throw new Error(`No JavaScript for ${e.op} ${e.t}`);
    return e.t === "u32" ? `((${A()} ${sign} ${B()}) >>> 0)` : `(${A()} ${sign} ${B()})`;
  };

  /** Labels that `continue` to a loop's next round, and the pile the current lane adds to. */
  const rounds = new Set<number>();
  let lane: number | string = 0;
  const strip = (e: Ex) => (e.op === "cvt" && e.t === "f32" ? e.a[0]! : e);

  const block = (body: readonly St[], pad: string): string => body.map((s) => st(s, pad)).join("");
  const st = (s: St, pad: string): string => {
    const line = (t: string) => `${pad}${t}\n`;
    const more = `${pad}  `;
    switch (s.k) {
      case "set": return line(`${names[s.id]} = ${ex(s.e)};`);
      case "gset": return line(`${ident(s.name)} = ${ex(s.e)};`);
      // A Float32Array rounds on its own.
      case "store": return line(`${ex(s.ref)}[${ex(s.i)}] = ${ex(s.elem === "f32" ? strip(s.e) : s.e)};`);
      case "check": return line(`if (!${ex(s.c)}) throw $stop(${JSON.stringify(s.why)}, ${s.line});`);
      case "if": return line(`if (${ex(s.c)}) {`) + block(s.a, more) + (s.b.length ? line("} else {") + block(s.b, more) : "") + line("}");
      case "block": return line(`L${s.label}: {`) + block(s.body, more) + line("}");
      case "break": return line(rounds.has(s.label) ? `continue L${s.label};` : `break L${s.label};`);
      case "loop": return line(`L${s.label}: for (;;) {`) + block(s.body, more) + line("}");
      case "for": {
        rounds.add(s.next);
        const labels = [s.label, s.next].filter((l) => jumpsTo(s.body, l)).map((l) => `L${l}: `).join("");
        return line(`${labels}for (${names[s.id]} = ${ex(s.lo)}; ${names[s.id]} < ${ex(s.hi)}; ${names[s.id]} += ${s.step}) {`) + block(s.body, more) + line("}");
      }
      case "each": return each(s, pad);
      case "reduce": {
        const n = names[s.id]!;
        const t = f.locals[s.id]!.t;
        return line(`${n} = ${ex(bin(s.op, s.e, get(s.id, t), t))};`);
      }
      case "sumnew": return line(Array.from({ length: f.locals[s.id]!.sum! }, (_, k) => `${pile(s.id, k)} = 0;`).join(" "));
      case "sumadd": {
        const add = (k: number, v: string) => (f.locals[s.id]!.t === "f32" ? `${pile(s.id, k)} = Math.fround(${pile(s.id, k)} + ${v});` : `${pile(s.id, k)} += ${v};`);
        if (typeof lane === "number") return line(add(lane, ex(s.e)));
        return line(`v$ = ${ex(s.e)};`) + line(`switch (${lane}) {`) + Array.from({ length: f.locals[s.id]!.sum! }, (_, k) => `${more}case ${k}: ${add(k, "v$")} break;\n`).join("") + line("}");
      }
      case "call": {
        const call = `${ident(s.fn)}(${s.args.map(ex).join(", ")})`;
        if (s.rets.length < 2) return line(s.rets.length ? `${names[s.rets[0]!]} = ${call};` : `${call};`);
        return line(`[${s.rets.map((r) => names[r]).join(", ")}] = ${call};`);
      }
      case "return": return line(s.e.length > 1 ? `return [${s.e.map(ex).join(", ")}];` : s.e.length ? `return ${ex(s.e[0]!)};` : "return;");
      case "fail": return line(`throw $fail(${JSON.stringify(program.messages[s.msg])});`);
      case "new": {
        const size = ARRAYS[s.elem];
        return line(`if (!(${ex(s.count)} >= 0 && ${ex(s.count)} * ${size}.BYTES_PER_ELEMENT <= ${MAX_BYTES})) throw $stop("size", ${s.line});`) + line(`${names[s.id]} = new ${size}(${ex(s.count)});`);
      }
      case "fill": {
        // A part of an array is filled in place: making a `subarray` first would take longer than a short fill.
        const [list, from] = s.ref.op === "part" ? [s.ref.a[0]!, s.ref.a[1]!] : [s.ref, num("i32", 0)];
        return line(`${ex(list)}.fill(${ex(s.e)}, ${ex(from)}, ${ex(bin("add", from, s.n))});`);
      }
      case "copy": return line(`${ex(s.to)}.set(${ex(s.from)}.subarray(0, ${ex(s.n)}));`);
      case "tofront": {
        const [list, from] = [ex(s.ref), ex(s.from)];
        return line(`k$ = ${ex(s.i)};`) + line(`${names[s.id]} = ${list}[k$];`) + line(`if (k$ - ${from} > 24) ${list}.copyWithin(${from} + 1, ${from}, k$); else for (; k$ > ${from}; k$--) ${list}[k$] = ${list}[k$ - 1];`) + line(`${list}[${from}] = ${names[s.id]};`);
      }
      case "mem": throw new Error("A WebAssembly step in the JavaScript output");
    }
  };

  /** One round after another. With a sum, each round adds to the pile of its lane, as WebAssembly's lanes do. */
  const each = (s: St & { k: "each" }, pad: string): string => {
    const line = (t: string) => `${pad}${t}\n`;
    const i = names[s.id]!;
    const [lo, hi] = [ex(s.lo), ex(s.hi)];
    let sums = false;
    walk(s.body, (x) => {
      if (x.k === "sumadd") sums = true;
    });
    const label = jumpsTo(s.body, s.next) ? `L${s.next}: ` : "";
    if (!sums) {
      rounds.add(s.next);
      return line(`${label}for (${i} = ${lo}; ${i} < ${hi}; ${i}++) {`) + block(s.body, `${pad}  `) + line("}");
    }
    let out = line(`${i} = ${lo};`);
    if (sizeOf(s.body) * s.lanes <= UNROLL) {
      rounds.delete(s.next);
      out += line(`for (; ${hi} - ${i} >= ${s.lanes}; ${i} += ${s.lanes}) {`);
      for (let k = 0; k < s.lanes; k++) {
        lane = k;
        const shifted = shift(s.body, s.id, k);
        out += label ? line(`  ${label}{`) + block(shifted, `${pad}    `) + line("  }") : block(shifted, `${pad}  `);
      }
      out += line("}");
    }
    rounds.add(s.next);
    lane = `${i} - ${lo} & ${s.lanes - 1}`;
    out += line(`${label}for (; ${i} < ${hi}; ${i}++) {`) + block(s.body, `${pad}  `) + line("}");
    lane = 0;
    return out;
  };

  const body = block(f.body, "  ");
  const vars: string[] = [];
  f.locals.forEach((l, id) => {
    if (f.params.includes(id)) return;
    if (l.sum) vars.push(...Array.from({ length: l.sum }, (_, k) => `${pile(id, k)} = 0`));
    else if (used.has(id)) vars.push(`${names[id]} = ${l.t === "ref" ? "null" : l.t === "bool" ? "false" : "0"}`);
  });
  if (body.includes("v$ = ")) vars.push("v$ = 0");
  if (body.includes("k$ = ")) vars.push("k$ = 0");
  return `function ${ident(f.name)}(${f.params.map((p) => names[p]).join(", ")}) {\n${vars.length ? `  let ${vars.join(", ")};\n` : ""}${body}}`;
}

/** [a b c d] → [a+c, b+d]: how two halves of a vector are added. */
export const foldPiles = <T>(p: T[], add: (x: T, y: T) => T): T[] => p.slice(0, p.length / 2).map((x, k) => add(x, p[k + p.length / 2]!));

/** The same steps for the round `k` further on. */
function shift(body: St[], id: number, k: number): St[] {
  if (!k) return body;
  const f = (e: Ex) => (e.op === "get" && e.v === id ? bin("add", e, num("i32", k)) : e);
  return body.map((s) => withBodies(withExprs(s, (e) => mapEx(e, f)), (b) => shift(b, id, k)));
}

function jumpsTo(body: readonly St[], label: number): boolean {
  return body.some((s) => (s.k === "break" && s.label === label) || bodiesOf(s).some((b) => jumpsTo(b, label)));
}
