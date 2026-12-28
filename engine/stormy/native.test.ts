import { describe, expect, it } from "vitest";
import { make, type Loose } from "@/lib/stormy/testing";
import { giveBack, takeOver } from "./native";

/** Numbers where processors go their own ways: both zeros, "not a number", halves, and the ends of what fits. */
const ODD = [0, -0, 1, -1, 0.5, -0.5, 1.5, 2.5, -1.5, -2.5, 0.49999997, 8388607.5, 2147483520, 2147483648, -2147483648, 4294967040, 4294967296, 1e-45, -1e-45, 3.4e38, -3.4e38, Infinity, -Infinity, NaN];
const pairs = ODD.flatMap((a) => ODD.map((b) => [a, b] as const));
const [A, B] = [Float32Array.from(pairs, (p) => p[0]), Float32Array.from(pairs, (p) => p[1])];
const WHOLE = [0, 1, -1, 2, 31, 32, 255, 65535, 2147483647, -2147483648, -2147483647];
const wholes = WHOLE.flatMap((a) => WHOLE.map((b) => [a, b] as const));
const [M, N] = [Int32Array.from(wholes, (p) => p[0]), Int32Array.from(wholes, (p) => p[1])];

const floats = ["a + b", "a - b", "a * b", "a / b", "min(a, b)", "max(a, b)", "abs(a)", "-a", "floor(a)", "ceil(a)", "trunc(a)", "round(a)", "nearest(a)", "sqrt(a)", "if a < b { a } else { b }", "if a == b { 1.0 } else { 0.0 }"];
const cuts = ["i32(a)", "i32(u32(a))", "pixel(a)"];
const ints = ["a + b", "a - b", "a * b", "min(a, b)", "max(a, b)", "abs(a)", "a & b", "a | b", "a ^ b", "~a", "a << 5", "a >> 5", "i32(u32(a) >> 5)", "i32(min(u32(a), u32(b)))", "i32(max(u32(a), u32(b)))"];

/** The operation several at a time, and one after the other, in both kinds of decimals. */
const program = (from: string, to: string, value: string) =>
  ["each", "for"].map((loop) => `export fn ${loop}s(x: [${from}], y: [${from}], out to: [${to}]) {\n  ${loop} i in 0..to.length {\n    let a = x[i]\n    let b = y[i]\n    to[i] = ${value}\n  }\n}`).join("\n");

describe("machine code gives WebAssembly's bits", () => {
  const cases = [
    ...floats.flatMap((e) => [["f32", "f64", e], ["f32", "f32", `f32(${e})`]] as const),
    ...cuts.map((e) => ["f32", "i32", e] as const),
    ...ints.map((e) => ["i32", "i32", e] as const),
  ];
  it.each(cases)("%s to %s: %s", (from, to, value) => {
    const source = program(from, to, value);
    const [x, y] = from === "f32" ? [A, B] : [M, N];
    const Out = to === "f64" ? Float64Array : to === "f32" ? Float32Array : Int32Array;
    const run = (p: ReturnType<typeof make>) => ["eachs", "fors"].map((f) => p.run((s) => {
      const out = new Out(x!.length);
      (s as unknown as Loose)[f]!(x, y, out);
      return Array.from(out);
    }, "wasm"));
    const count = takeOver();
    const native = run(make(source));
    giveBack();
    expect(count.opened).toBeGreaterThan(0);
    const wasm = run(make(source));
    // `toEqual` would take -0 for 0.
    const say = (all: number[][]) => all.map((list) => list.map((v) => (Object.is(v, -0) ? "-0" : String(v))));
    expect(say(native)).toEqual(say(wasm));
  });
});
