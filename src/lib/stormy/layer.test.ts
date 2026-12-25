import { describe, expect, it } from "vitest";
import { compileLayer, readLayer, type LayerOptions } from "./compiler/layer";
import type { StormyErrors } from "./compiler/errors";
import { program, type Numbers } from "./runtime";
import { workedMs } from "@/lib/test-speed";

const OPTIONS: LayerOptions = {
  reads: { rain: { unit: "dBZ" }, wind: { unit: "kt" }, rotation: { unit: "number" }, far: { unit: "km" } },
  colors: ["pink", "orange", "gray"],
  colorHint: (c) => (c === "red" ? "Red is taken." : ""),
  rules: 12,
  size: 20_000,
  pages: 64,
  steps: 100_000_000,
  simd: true,
};

/** What a layer paints: one entry for each gate (0 nothing, 1 can't be told, rule + 2). */
function paint(source: string, gates: Partial<Record<string, (number | null)[]>>, quiet?: number[], o: Partial<LayerOptions> = {}) {
  const n = Object.values(gates)[0]!.length;
  const answers = [true, false].map((simd) => {
    const c = compileLayer(source, { ...OPTIONS, ...o, simd });
    expect(WebAssembly.validate(c.wasm)).toBe(true);
    const shapes = Object.fromEntries(c.signatures.map((s) => [s.name, { params: s.params.map(({ name, shape, num, out }) => ({ name, shape, num, out })), returns: [] }]));
    const p = program<{ paint: (...a: Numbers[]) => void }>({ name: "layer", wasm: btoa(String.fromCharCode(...c.wasm)), js: () => { throw new Error("no"); }, shapes, messages: c.messages });
    const out = new Uint8Array(n);
    p.run((s) => s.paint(...c.reads.map((r) => Float32Array.from(gates[r]!, (v) => v ?? NaN)), Uint8Array.from(quiet ?? Array(n).fill(0)), out), "wasm");
    return Array.from(out);
  });
  expect(answers[1]).toEqual(answers[0]);
  return answers[0]!;
}
const mistakes = (source: string, o: Partial<LayerOptions> = {}) => {
  try {
    compileLayer(source, { ...OPTIONS, ...o });
  } catch (e) {
    return (e as StormyErrors).errors;
  }
  return [];
};
const wrong = (source: string, o: Partial<LayerOptions> = {}) => mistakes(source, o)[0]?.message ?? "";
/** One rule in pink. */
const rule = (where: string) => `layer "x"\ncolor pink where ${where}`;

const DANGER = `layer "Danger spots"

# Turning inside a storm.
color pink "Rotation inside the storm" where rotation > 0.4 and rain > 30 dBZ
color orange "Very heavy core, hail possible"
  where rain > 55 dBZ
color gray "Other rain" where rain > 15 dBZ
`;

describe("a layer", () => {
  it("has a name and rules with a color, a text and a condition", () => {
    const l = readLayer(DANGER, OPTIONS);
    expect(l.name).toBe("Danger spots");
    expect(l.rules.map((r) => [r.color, r.label, DANGER.slice(r.where.pos, r.where.end), r.doc])).toEqual([
      ["pink", "Rotation inside the storm", "rotation > 0.4 and rain > 30 dBZ", "Turning inside a storm."],
      ["orange", "Very heavy core, hail possible", "rain > 55 dBZ", ""],
      ["gray", "Other rain", "rain > 15 dBZ", ""],
    ]);
  });
  it("paints the first rule that's true", () => {
    expect(paint(DANGER, { rain: [60, 60, 31, 30, 16, 15, 0], rotation: [0.5, 0.39, 0.41, 5, 0, 0, 5] })).toEqual([2, 3, 2, 4, 4, 0, 0]);
  });
  it("still paints what a later rule can tell, with a mark, and says where nothing can be told", () => {
    // rotation is missing at the first four, rain at the last two.
    expect(paint(DANGER, { rain: [60, 40, 20, 10, null, null], rotation: [null, null, null, null, 0.5, 0.1] })).toEqual([3 + 128, 4 + 128, 4, 0, 1, 1]);
  });
  it("paints nothing where the radar saw nothing", () => {
    expect(paint(DANGER, { rain: [null, null], rotation: [null, 1] }, [1, 0])).toEqual([0, 1]);
  });
  it("hides with `none`, and doesn't paint what may have to be hidden", () => {
    const near = `layer "Near"\ncolor none where far > 50 km\ncolor pink where rain > 30 dBZ`;
    expect(paint(near, { rain: [40, 40, 10, 40, 10], far: [60, 40, 40, null, null] })).toEqual([0, 3, 0, 1, 0]);
  });
  it("works in lists of any length", () => {
    for (const n of [0, 1, 3, 4, 7, 33]) {
      const rain = Array.from({ length: n }, (_, i) => (i * 13) % 71);
      expect(paint(rule("rain > 30 dBZ"), { rain })).toEqual(rain.map((r) => (r > 30 ? 2 : 0)));
    }
  });
});

describe("missing data in rules", () => {
  /** Kleene's logic, worked out in plain JavaScript: true, false or null. */
  const or = (a: boolean | null, b: boolean | null) => (a || b ? true : a === null || b === null ? null : false);
  const and = (a: boolean | null, b: boolean | null) => (a === false || b === false ? false : a === null || b === null ? null : true);
  const not = (a: boolean | null) => (a === null ? null : !a);
  const compare = (f: (a: number, b: number) => boolean) => (a: number | null, b: number | null) => (a === null || b === null ? null : f(a, b));
  const gt = compare((a, b) => a > b);
  const lt = compare((a, b) => a < b);
  const VALUES = [null, -60, 0, 0.5, 30, 45, 64];
  const gates = VALUES.flatMap((rain) => VALUES.flatMap((wind) => [null, 0.2, 1].map((rotation) => ({ rain, wind, rotation }))));
  type Gate = (typeof gates)[number];
  const list = (k: keyof Gate) => gates.map((g) => g[k]);
  const all = { rain: list("rain"), wind: list("wind"), rotation: list("rotation") };

  it.each<[string, (g: Gate) => boolean | null]>([
    ["rain > 30 dBZ and wind < 45 kt", (g) => and(gt(g.rain, 30), lt(g.wind, 45))],
    ["rain > 30 dBZ or wind < 45 kt", (g) => or(gt(g.rain, 30), lt(g.wind, 45))],
    ["not (rain > 30 dBZ or wind < 45 kt) and rotation > 0.4", (g) => and(not(or(gt(g.rain, 30), lt(g.wind, 45))), gt(g.rotation, 0.4))],
    ["not not rain >= 30 dBZ", (g) => not(lt(g.rain, 30))],
    ["rain <= 30 dBZ", (g) => not(gt(g.rain, 30))],
    ["rain == 45 dBZ", (g) => (g.rain === null ? null : g.rain === 45)],
    ["not rain == 45 dBZ", (g) => (g.rain === null ? null : g.rain !== 45)],
    ["rain != 45 dBZ or rotation > 0.4", (g) => or(g.rain === null ? null : g.rain !== 45, gt(g.rotation, 0.4))],
    ["abs(wind) > 40 kt", (g) => gt(g.wind === null ? null : Math.abs(g.wind), 40)],
    ["abs(wind) to mph > 50 mph", (g) => (g.wind === null ? null : Math.abs(g.wind) * 1.150779 > 50)],
    ["max(rain, 10 dBZ) - 5 dBZ > 30 dBZ", (g) => gt(g.rain === null ? null : Math.max(g.rain, 10) - 5, 30)],
    ["(rain else 0 dBZ) > 30 dBZ", (g) => (g.rain ?? 0) > 30],
    ["(rain > 30 dBZ) else false", (g) => (g.rain ?? 0) > 30],
    ["(rain > 30 dBZ else wind > 30 kt) and rotation > 0.4", (g) => and(g.rain === null ? gt(g.wind, 30) : g.rain > 30, gt(g.rotation, 0.4))],
    ["rain is missing", (g) => g.rain === null],
    ["rain is not missing and wind is missing", (g) => g.rain !== null && g.wind === null],
    ["(rain > 30 dBZ and wind > 30 kt) is missing", (g) => and(gt(g.rain, 30), gt(g.wind, 30)) === null],
    ["(if rotation > 0.4 { rain } else { 40 dBZ }) > 30 dBZ", (g) => (g.rotation === null ? null : g.rotation > 0.4 ? gt(g.rain, 30) : true)],
    ["(if rotation > 0.4 { 2 } else { 1 }) + 1 > 2", (g) => gt(g.rotation, 0.4)],
    ["if rotation > 0.4 { rain is missing } else { false }", (g) => (g.rotation === null ? null : g.rotation > 0.4 && g.rain === null)],
  ])("%s", (where, want) => {
    expect(paint(rule(where), all)).toEqual(gates.map((g) => ({ true: 2, false: 0, null: 1 })[String(want(g))]));
  });

  it("go through a layer's own names and functions", () => {
    const source = `layer "Own"
const strong = 45 dBZ
unit beam = 10 km
let core = rain >= strong
let fast, slow = ends(wind)
let turning = rotation > 0.4 and core

fn ends(v: kt) -> (kt, kt) { return max(v, 0 kt), min(v, 0 kt) }
fn heavy(r: dBZ) -> bool { return r > 60 dBZ }
fn steps(r: dBZ) -> i32 {
  var n = 0
  var left = r
  while left > 10 dBZ {
    left -= 10 dBZ
    n += 1
  }
  return n
}

color pink where turning or heavy(rain)
color orange where fast > 40 kt and not core
color gray where steps(rain) == 3 and slow > -1 kt`;
    const want = (g: Gate) => {
      const core = g.rain === null ? null : g.rain >= 45;
      const rules = [
        or(and(gt(g.rotation, 0.4), core), gt(g.rain, 60)),
        and(gt(g.wind === null ? null : Math.max(g.wind, 0), 40), not(core)),
        and(g.rain === null ? null : g.rain > 30 && g.rain <= 40, gt(g.wind === null ? null : Math.min(g.wind, 0), -1)),
      ];
      const first = rules.indexOf(true);
      // 128 on top: a rule before it might have been the one.
      return first >= 0 ? first + 2 + (rules.slice(0, first).includes(null) ? 128 : 0) : rules.includes(null) ? 1 : 0;
    };
    expect(paint(source, all)).toEqual(gates.map(want));
  });
  it("say so when a rule before the one that paints can't be told", () => {
    const rules = `layer "x"\ncolor pink where rotation > 1\ncolor none where wind < -50 kt\ncolor orange where rotation > 0.4 and rain > 50 dBZ\ncolor gray where rain > 15 dBZ`;
    const from = (told: (boolean | null)[], i = 0): number => {
      if (i === told.length) return 0;
      const rest = told[i] ? 0 : from(told, i + 1);
      // What may have been hidden isn't painted at all.
      if (i === 1) return told[i] === null && rest ? 1 : told[i] ? 0 : rest;
      return told[i] ? i + 2 : told[i] === false ? rest : rest < 2 ? 1 : rest | 128;
    };
    const codes = paint(rules, all);
    expect(codes).toEqual(gates.map((g) => from([gt(g.rotation, 1), lt(g.wind, -50), and(gt(g.rotation, 0.4), gt(g.rain, 50)), gt(g.rain, 15)])));
    expect(new Set(codes)).toEqual(new Set([0, 1, 4, 5, 5 + 128]));
    // Nothing is missing where there's nothing at all.
    expect(paint(`layer "x"\ncolor pink where rotation > 1\ncolor gray where far < 9 km`, { rotation: [null, null, null], far: [5, 5, 20] }, [0, 1, 1])).toEqual([3 + 128, 3, 0]);
  });
  it("takes `sin` and its like, one gate at a time", () => {
    expect(paint(rule("pow(rotation, 2.0) > 0.5 and sin(1 rad) > 0"), { rotation: [1, 0.5, null] })).toEqual([2, 0, 1]);
  });
});

describe("mistakes in a layer", () => {
  it.each([
    ["", "This layer has no name. Start with one: `layer \"Heavy rain\"`."],
    ['layer "x"', "This layer has no colors yet. Like `color pink where rain > 50 dBZ`."],
    ["layer x", "This needs the layer's name in quotes, but there's `x`."],
    ['layer " "\ncolor pink where rain > 5 dBZ', "The layer's name is empty."],
    ['layer "x"\nlayer "y"', "This layer has a name already."],
    ['layer "x"\ncolor where rain > 5 dBZ', "This needs a color, but there's `where`."],
    ['layer "x"\ncolor pink rain > 5 dBZ', "This needs `where` and when, but there's `rain`."],
    ['layer "x"\ncolor pink\n\ncolor gray where rain > 5 dBZ', "This needs `where` and when, but the line ends."],
    ['layer "x"\ncolor green where rain > 5 dBZ', "There's no color `green` here. The colors are pink, orange, gray, and `none`."],
    ['layer "x"\ncolor red where rain > 5 dBZ', "There's no color `red` here. Red is taken."],
    ['layer "x"\ncolor none "Far" where rain > 5 dBZ', "What isn't painted has no place in the legend."],
    ['layer "x"\ncolor none where rain > 5 dBZ', "This layer paints nothing."],
    [rule("rain"), "This needs true or false, but it's a decimal number (f64). Compare it: `rain > 0 dBZ`."],
    [rule("rain > 30"), "This compares dBZ with a plain number."],
    [rule("rain > 30 kt"), "This compares dBZ with kt."],
    [rule("rein > 30 dBZ"), "Stormy doesn't know `rein`. Did you mean `rain`?"],
    [`fn f(x: f32 kt?) -> f64 {\n  let y = abs(x)\n  return y / 1 kt\n}\n${rule("f(wind) > 3")}`, "This can be missing (no data there). Say what happens then: `x else 0 kt`, or `let x = x else return ...`."],
    [rule("i32(rain as number) > 3"), "This can be missing (no data there). Say what happens then: `rain as number else 0.0`."],
    [rule("(rain > 3 dBZ) == true"), "Where data is missing, this can't be told."],
    [`${rule("f() > 3 dBZ")}\nfn f() -> dBZ { return rain }`, "Stormy doesn't know `rain`. A function only sees its own inputs: add one for `rain`, and give it between the `( )`."],
    [`${rule("rain > 3 dBZ")}\nlet x = rain else skip`, "A layer has nothing to skip here: it works out one gate at a time."],
    [`${rule("rain > 3 dBZ")}\nvar x = 1`, "At the top of a layer nothing changes. Use `let`."],
    [`${rule("rain > 3 dBZ")}\nexport fn f() -> f64 { return 1.0 }`, "`export` has no place at the top of a layer."],
    [`${rule("rain > 3 dBZ")}\nstate x = 1`, "`state` has no place at the top of a layer."],
    [`${rule("rain > 3 dBZ")}\ntable t: u8 = [1]`, "`table` has no place at the top of a layer."],
    [`${rule("rain > 3 dBZ")}\nfn f() {\n  let a = new f32[100000000]\n}`, "A layer can't make arrays."],
    [`${rule("rain > 3 dBZ")}\nfn f() {\n  each i in 0..5 { }\n}`, "A layer can't use `each`."],
    [`${rule("rain > 3 dBZ")}\nfn f() -> f64 {\n  fail "hello"\n}`, "A layer can't use `fail`."],
    [`${rule("rain > 3 dBZ")}\nfn f(a: [f32]) { }`, "A layer's functions take single numbers."],
    [`${rule("rain > 3 dBZ")}\nfn paint(a: f64) { }`, "`paint` is what the layer itself becomes."],
    ["hello", "Stormy didn't expect `hello` here. A layer has `layer`, `color`, `let`, `const`, `unit` and `fn`."],
  ])("%j", (source, want) => expect(wrong(source)).toContain(want));

  it("are all found at once, at their places", () => {
    const source = 'layer "x"\ncolor blue where rain > 5\ncolor pink where wnid > 5 kt';
    expect(mistakes(source).map((e) => source.slice(e.span.pos, e.span.end))).toEqual(["blue", "rain > 5", "wnid"]);
    expect(mistakes(source)[1]!.hint).toBe("A plain number has no unit. Write `5 dBZ`.");
  });
  it("aren't seen in what the app's own programs may use", () => {
    expect(wrong(`layer "x"\ncolor pink where rain > 5 dBZ\ncolor = 3`)).not.toBe("");
  });
});

describe("a layer's limits", () => {
  it("are kept for rules", () => {
    const many = (n: number) => `layer "x"\n${"color pink where rain > 5 dBZ\n".repeat(n)}`;
    expect(wrong(many(12))).toBe("");
    expect(wrong(many(13))).toContain("at most 12 colors");
  });
  it("stop functions that grow without end when written out", () => {
    const double = Array.from({ length: 30 }, (_, i) => `fn f${i + 1}(x: f64) -> f64 { return f${i}(x) + f${i}(x + 1.0) }`).join("\n");
    const t = workedMs();
    expect(wrong(`${rule("f30(rotation) > 1")}\nfn f0(x: f64) -> f64 { return x }\n${double}`)).toContain("the functions used here get too long");
    expect(workedMs() - t).toBeLessThan(3000);
  });
  // Short code that once doubled in size with every step: a dozen of them took seconds and gigabytes.
  const nested: [string, (n: number) => string][] = [
    ["`else` in `else`", (n) => `let b = rain > 5 dBZ\ncolor pink where ${"(".repeat(n)}b${" else b)".repeat(n)}`],
    ["comparisons after `else`", (n) => `color pink where ${"(".repeat(n)}rain > 1 dBZ${" else far > 2 km)".repeat(n)}`],
    ["`if` in a condition", (n) => `let b = rain > 5 dBZ\ncolor pink where ${"(if ".repeat(n)}b${" {false} else {true}) else b".repeat(n)}`],
    ["`if` in `if`", (n) => `let b = rain is missing\ncolor pink where ${"if b {false} else {".repeat(n)}true${"}".repeat(n)}`],
    ["numbers from `if`", (n) => `let b = rain > 5 dBZ\ncolor pink where ${"(if b {".repeat(n)}1.0${"} else {far / 1 km}) + 1.0".repeat(n)} > 1`],
    ["`is missing` in itself", (n) => `color pink where ${"(if ".repeat(n)}rain is missing${" {rain} else {0 dBZ}) is missing".repeat(n)}`],
    ["`==` in itself", (n) => `color pink where ${"(if (".repeat(n)}rotation${" + 1.0) == 2.0 {1.0} else {rotation})".repeat(n)} > 1`],
    ["`if` in a function", (n) => `fn f(x: f64) -> f64 { return ${"if x > 1.0 {0.0} else {".repeat(n)}x${"}".repeat(n)} }\ncolor pink where f(rotation) > 1`],
    ["`is missing` in a function", (n) => `fn f(x: f64?) -> f64 { return if ${"(if ".repeat(n)}x is missing${" {x} else {0.0}) is missing".repeat(n)} {1.0} else {2.0} }\ncolor pink where f(rotation) > 1`],
    ["names made of names", (n) => `let a0 = rain > 5 dBZ\n${Array.from({ length: n }, (_, i) => `let a${i + 1} = a${i} else a${i}`).join("\n")}\ncolor pink where a${n}`],
  ];
  it.each(nested)("compile %s quickly, as deep as a layer's length allows", (_, make) => {
    let most = 12;
    while (make(most + 1).length < 2980) most++;
    // The first is deep enough to be slow when it doubles, and shallow enough to end.
    for (const n of [11, most]) {
      const t = workedMs();
      expect(wrong(`layer "x"\n${make(n)}`)).toBe("");
      expect(workedMs() - t).toBeLessThan(n === 11 ? 1000 : 4000);
    }
  });
  it("say when there's too much in a layer, before that takes long", () => {
    expect(wrong(rule("rain > 5 dBZ and rotation > 1"), { size: 20 })).toBe("This layer is too complicated. Use fewer steps, or make two layers of it.");
  });
  it("keep the names of units short", () => {
    const product = Array.from({ length: 30 }, (_, i) => `let a${i + 2} = a${i}*a${i + 1}`).join("\n");
    expect(wrong(`layer "x"\nlet a0 = wind\nlet a1 = far\n${product}\ncolor pink where a31 > 5 kt`).length).toBeLessThan(300);
  });
  it("tell about something nested too deeply instead of breaking down", () => {
    expect(wrong(rule(`${"(".repeat(20_000)}rain${")".repeat(20_000)} > 5 dBZ`))).toContain("nested too deeply");
  });
  it("don't let functions call themselves, also not through each other", () => {
    expect(wrong(`${rule("f(rotation) > 1")}\nfn f(x: f64) -> f64 { return f(x) }`)).toContain("`f` calls itself");
    expect(mistakes(`${rule("a(rotation) > 1")}\nfn a(x: f64) -> f64 { return b(x) }\nfn b(x: f64) -> f64 { return a(x) }`)).toHaveLength(2);
    expect(wrong(`${rule("a(rotation) > 1")}\nfn a(x: f64) -> f64 { return b(x) + b(x) }\nfn b(x: f64) -> f64 { return x }`)).toBe("");
  });
  it.each([
    ["an endless loop", "fn f(x: f64) -> f64 {\n  loop { }\n}"],
    ["a loop that ends too late", "fn f(x: f64) -> f64 {\n  var n = x\n  while n < 1000000000000.0 { n += 1.0 }\n  return n\n}"],
    ["loops in loops", "fn f(x: f64) -> f64 {\n  var n = x\n  for i in 0..100000 {\n    for k in 0..100000 { n += sqrt(n) }\n  }\n  return n\n}"],
    ["`sin` over and over", "fn f(x: f64) -> f64 {\n  var n = x\n  while n > 0.0 { n = 2.0 + sin(n as rad) }\n  return n\n}"],
  ])("stop %s", (_, fn) => {
    const t = workedMs();
    expect(() => paint(`${rule("f(rotation) > 5")}\n${fn}`, { rotation: Array(1000).fill(1) })).toThrow("This layer takes too long.");
    expect(workedMs() - t).toBeLessThan(4000);
  });
  it("leave time for a loop that ends", () => {
    const fn = "fn f(x: f64) -> f64 {\n  var n = x\n  for i in 0..200 { n = n / 2.0 + 1.0 }\n  return n\n}";
    expect(new Set(paint(`${rule("f(rotation) > 1.9")}\n${fn}`, { rotation: Array(32768).fill(1) }))).toEqual(new Set([2]));
  });
  it("keep its memory small", () => {
    const c = compileLayer(DANGER, OPTIONS);
    const x = new WebAssembly.Instance(new WebAssembly.Module(c.wasm), { math: {} }).exports as { $memory: WebAssembly.Memory };
    expect(() => x.$memory.grow(64)).toThrow();
    expect(WebAssembly.Module.imports(new WebAssembly.Module(c.wasm))).toEqual([]);
  });
});
