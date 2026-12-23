/**
 * Random Stormy programs for tests, each with the same program as JavaScript
 * text written by other rules, so that a mistake anywhere in the compiler
 * shows up as two different answers.
 */

/** Both texts of one expression. */
interface Pair {
  s: string;
  j: string;
}

/** What the JavaScript texts use. */
export const REFERENCE = `
const F = Math.fround;
const T = (x) => (x > 2147483647 ? 2147483647 : x < -2147483648 ? -2147483648 : x | 0);
const N = (x) => { const c = new Uint8ClampedArray(1); c[0] = x; return c[0]; };
const D = (a, b) => (b === 0 ? 0 : (a / b) | 0);
const R = (a, b) => (b === 0 ? 0 : (a % b) | 0);
const S = (p) => { while (p.length > 1) { const h = p.length / 2; p = p.slice(0, h).map((x, i) => x + p[i + h]); } return p[0]; };
`;

/** One loop over arrays: an `each`, or with `plain` a `for`, which adds up in order. */
export function randomProgram(seed: number, plain = false): { stormy: string; js: string } {
  let r = seed * 2654435761 + 12345;
  const next = () => {
    r = (Math.imul(r ^ (r >>> 15), 0x2c1b3c6d) + 0x297a2d39) | 0;
    r = Math.imul(r ^ (r >>> 12), 0x297a2d39);
    r ^= r >>> 15;
    return r >>> 0;
  };
  const pick = <T>(xs: readonly T[]): T => xs[next() % xs.length]!;
  const chance = (p: number) => next() / 4294967296 < p;
  const lanes = pick([4, 8, 8, 16]);
  /** Names that hold a value here, by kind. */
  let floats: string[] = ["k"];
  let ints: string[] = ["i", "m"];
  let names = 0;
  let inner = false;

  const place = (): Pair => {
    // Always inside: straight ahead, by steps, from the far end, or from a table.
    const at = pick(["i", "i + 1", "2 * i", "n - 1 - i", "3 * i + 2", "T"]);
    if (at !== "T") return { s: at, j: at };
    const e = int(1);
    return { s: `(${e.s} & 63)`, j: `(${e.j} & 63)` };
  };
  const float = (depth: number): Pair => {
    if (depth <= 0 || chance(0.2)) {
      const kind = next() % 5;
      if (kind === 0) {
        const v = pick(["0.0", "1.5", "0.1", "3.0", "1e10", "0.25"]);
        return { s: v, j: v };
      }
      if (kind === 1) {
        const p = place();
        return { s: `da[${p.s}]`, j: `da[${p.j}]` };
      }
      if (kind === 2 && floats.length) {
        const n = pick(floats);
        return { s: n, j: n };
      }
      const p = place();
      return { s: `fa[${p.s}]`, j: `fa[${p.j}]` };
    }
    const d = depth - 1;
    const op = next() % 16;
    if (op < 6) {
      const sign = pick(["+", "-", "*", "/"]);
      const [a, b] = [float(d), float(d)];
      return { s: `(${a.s} ${sign} ${b.s})`, j: `(${a.j} ${sign} ${b.j})` };
    }
    if (op < 8) {
      const f = pick(["min", "max"]);
      const [a, b] = [float(d), float(d)];
      return { s: `${f}(${a.s}, ${b.s})`, j: `Math.${f}(${a.j}, ${b.j})` };
    }
    if (op < 11) {
      const f = pick(["abs", "floor", "ceil", "trunc", "round", "sqrt"]);
      const a = float(d);
      return { s: `${f}(${a.s})`, j: `Math.${f}(${a.j})` };
    }
    if (op === 11) {
      const a = float(d);
      return { s: `(-${a.s})`, j: `(-${a.j})` };
    }
    if (op === 12) {
      const a = float(d);
      return { s: `f64(f32(${a.s}))`, j: `F(${a.j})` };
    }
    if (op === 13) {
      const [c, a, b] = [truth(d), float(d), float(d)];
      return { s: `(if ${c.s} { ${a.s} } else { ${b.s} })`, j: `(${c.j} ? ${a.j} : ${b.j})` };
    }
    if (op === 14) {
      const [a, b] = [float(d), float(d)];
      const sign = pick(["+", "-", "*", "/"]);
      return { s: `f64(f32(${a.s}) ${sign} f32(${b.s}))`, j: `F(F(${a.j}) ${sign} F(${b.j}))` };
    }
    const a = int(d);
    return { s: `f64(${a.s})`, j: `(${a.j} + 0)` };
  };
  const int = (depth: number): Pair => {
    if (depth <= 0 || chance(0.2)) {
      const kind = next() % 5;
      if (kind === 0) {
        const v = pick(["0", "1", "7", "255", "65537", "2147483647"]);
        return { s: v, j: v };
      }
      if (kind === 1) {
        const n = pick(ints);
        return { s: n, j: n };
      }
      const p = depth < 0 ? { s: "i", j: "i" } : place();
      const a = pick(["ia", "ba", "ha"]);
      return { s: `${a}[${p.s}]`, j: `${a}[${p.j}]` };
    }
    const d = depth - 1;
    const op = next() % 13;
    const [a, b] = [int(d), int(d)];
    if (op < 3) {
      const sign = pick(["+", "-"]);
      return { s: `(${a.s} ${sign} ${b.s})`, j: `((${a.j} ${sign} ${b.j}) | 0)` };
    }
    if (op === 3) return { s: `(${a.s} * ${b.s})`, j: `Math.imul(${a.j}, ${b.j})` };
    if (op === 4) {
      const sign = pick(["&", "|", "^"]);
      return { s: `(${a.s} ${sign} ${b.s})`, j: `(${a.j} ${sign} ${b.j})` };
    }
    if (op === 5) {
      const by = String(next() % 32);
      const sign = pick(["<<", ">>"]);
      return { s: `(${a.s} ${sign} ${by})`, j: `(${a.j} ${sign} ${by})` };
    }
    if (op === 6) {
      const sign = pick(["<<", ">>"]);
      return { s: `(${a.s} ${sign} (${b.s} & 31))`, j: `(${a.j} ${sign} (${b.j} & 31))` };
    }
    if (op === 7) {
      const by = pick(["3", "7", "16", "1000", "-5"]);
      return chance(0.5) ? { s: `(${a.s} // ${by})`, j: `D(${a.j}, ${by})` } : { s: `(${a.s} % ${by})`, j: `R(${a.j}, ${by})` };
    }
    if (op === 8) {
      const f = pick(["min", "max"]);
      return { s: `${f}(${a.s}, ${b.s})`, j: `Math.${f}(${a.j}, ${b.j})` };
    }
    if (op === 9) {
      const e = float(d);
      return chance(0.3) ? { s: `pixel(${e.s})`, j: `N(${e.j})` } : { s: `i32(${e.s})`, j: `T(${e.j})` };
    }
    if (op === 10) {
      const c = truth(d);
      return { s: `(if ${c.s} { ${a.s} } else { ${b.s} })`, j: `(${c.j} ? ${a.j} : ${b.j})` };
    }
    if (op === 11) return { s: `i32(u32(${a.s}) >> 3)`, j: `(${a.j} >>> 3 | 0)` };
    return chance(0.5) ? { s: `clz(${a.s})`, j: `Math.clz32(${a.j})` } : { s: `abs(${a.s})`, j: `(Math.abs(${a.j}) | 0)` };
  };
  const truth = (depth: number): Pair => {
    const op = next() % 8;
    const sign = pick(["<", "<=", ">", ">=", "==", "!="]);
    const js = sign === "==" ? "===" : sign === "!=" ? "!==" : sign;
    if (depth > 0 && op === 0) {
      const a = truth(depth - 1);
      return { s: `(not ${a.s})`, j: `!${a.j}` };
    }
    if (depth > 0 && op < 3) {
      const [a, b] = [truth(depth - 1), truth(depth - 1)];
      const and = chance(0.5);
      return { s: `(${a.s} ${and ? "and" : "or"} ${b.s})`, j: `(${a.j} ${and ? "&&" : "||"} ${b.j})` };
    }
    if (op < 6) {
      const [a, b] = [float(depth - 1), float(depth - 1)];
      return { s: `(${a.s} ${sign} ${b.s})`, j: `(${a.j} ${js} ${b.j})` };
    }
    const [a, b] = [int(depth - 1), int(depth - 1)];
    return { s: `(${a.s} ${sign} ${b.s})`, j: `(${a.j} ${js} ${b.j})` };
  };

  const changing: { name: string; float: boolean }[] = [];
  const body = (depth: number, pad: string): Pair => {
    const [f0, i0, c0] = [floats, ints, changing.length];
    [floats, ints] = [[...floats], [...ints]];
    let [s, j] = ["", ""];
    const add = (a: string, b: string) => {
      s += `${pad}${a}\n`;
      j += `${pad}${b}\n`;
    };
    const count = 1 + (next() % 4);
    for (let k = 0; k < count; k++) {
      const kind = next() % 14;
      if (kind < 4) {
        const f = chance(0.6);
        const n = `v${names++}`;
        const v = f ? float(3) : int(3);
        const change = chance(0.5);
        add(`${change ? "var" : "let"} ${n} = ${v.s}`, `let ${n} = ${v.j};`);
        (f ? floats : ints).push(n);
        if (change) changing.push({ name: n, float: f });
      } else if (kind < 6 && changing.length) {
        const c = pick(changing);
        const v = c.float ? float(2) : int(2);
        add(`${c.name} = ${v.s}`, `${c.name} = ${v.j};`);
      } else if (kind < 8 && depth > 0) {
        const c = truth(2);
        const a = body(depth - 1, `${pad}  `);
        const b = chance(0.5) ? body(depth - 1, `${pad}  `) : null;
        s += `${pad}if ${c.s} {\n${a.s}${pad}}${b ? ` else {\n${b.s}${pad}}` : ""}\n`;
        j += `${pad}if (${c.j}) {\n${a.j}${pad}}${b ? ` else {\n${b.j}${pad}}` : ""}\n`;
      } else if (kind === 8 && depth < 2) {
        const c = truth(1);
        add(`if ${c.s} { skip }`, `if (${c.j}) continue${inner ? "" : " each"};`);
      } else if (kind === 9 && depth > 0 && !inner) {
        inner = true;
        const n = `q${names++}`;
        ints.push(n);
        const b = body(depth - 1, `${pad}  `);
        inner = false;
        ints.pop();
        const stop = chance(0.4) ? truth(1) : null;
        s += `${pad}for ${n} in 0..3 {\n${stop ? `${pad}  if ${stop.s} { stop }\n` : ""}${b.s}${pad}}\n`;
        j += `${pad}for (let ${n} = 0; ${n} < 3; ${n}++) {\n${stop ? `${pad}  if (${stop.j}) break;\n` : ""}${b.j}${pad}}\n`;
      } else if (kind === 10) {
        const v = float(2);
        add(`total += ${v.s}`, `total[${plain ? 0 : `(i - lo) % ${lanes}`}] += ${v.j};`);
      } else if (kind === 11) {
        const [a, b, c] = [float(2), int(2), truth(2)];
        const which = next() % 5;
        if (which === 0) add(`low = min(low, ${a.s})`, `low = Math.min(low, ${a.j});`);
        if (which === 1) add(`high = max(high, ${b.s})`, `high = Math.max(high, ${b.j});`);
        if (which === 2) add(`count += ${b.s}`, `count = (count + ${b.j}) | 0;`);
        if (which === 3) add(`any = any or ${c.s}`, `any = ${c.j} || any;`);
        if (which === 4) add(`mix ^= ${b.s}`, `mix ^= ${b.j};`);
      } else {
        const to = next() % 4;
        if (to === 0) {
          const v = float(3);
          add(`fo[i] = ${v.s}`, `fo[i] = ${v.j};`);
        } else if (to === 1) {
          const v = float(3);
          add(`dout[i] = ${v.s}`, `dout[i] = ${v.j};`);
        } else if (to === 2) {
          const v = int(3);
          add(`io[i] = ${v.s}`, `io[i] = ${v.j};`);
        } else {
          const v = int(2);
          const at = pick(["i", "4 * i", "4 * i + 3"]);
          const array = at === "i" ? "bo" : "po";
          add(`${array}[${at}] = u8(${v.s})`, `${array}[${at}] = ${v.j};`);
        }
      }
    }
    [floats, ints] = [f0, i0];
    changing.length = c0;
    return { s, j };
  };
  const b = body(2, "    ");
  const head = "fa, da, ia, ba, ha, fo, dout, io, bo, po, lo, n, k, m";
  return {
    stormy: `export fn go(fa: [f32], da: [f64], ia: [i32], ba: [u8], ha: [i16], out fo: [f32], out dout: [f64], out io: [i32], out bo: [u8], out po: [u8], lo: i32, n: i32, k: f64, m: i32) -> (f64, f64, i32, i32, bool, i32) {
  sum total by ${lanes}
  var low = infinity
  var high = -2147483648
  var count = 0
  var any = false
  var mix = 0
  ${plain ? "for i in lo..n" : `each i in lo..n by ${lanes}`} {
${b.s}  }
  return total, low, high, count, any, mix
}
`,
    js: `${REFERENCE}
return (${head}) => {
  const total = new Array(${lanes}).fill(0);
  let low = Infinity, high = -2147483648, count = 0, any = false, mix = 0;
  each: for (let i = lo; i < n; i++) {
${b.j}  }
  return [S(total), low, high, count, any, mix];
};
`,
  };
}
