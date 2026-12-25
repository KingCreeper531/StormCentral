import { describe, expect, it } from "vitest";
import type { CutParts } from "../nexrad/protocol";
import { polarSweep } from "../nexrad/test-sweeps";
import { BOUNDS, openLayer } from "./compile";
import { hasSimd, LayerEngine } from "./engine";
import { LAYER_COLORS, LIMITS } from "./model";
import type { PaintRequest } from "./protocol";
import { isAllowed, seal, waysOut } from "./seal";
import { goodland } from "./testing";
import { workedMs } from "@/lib/test-speed";

const rule = (where: string) => `layer "x"\n  color pink where ${where}\n`;
const wrong = (code: string) => {
  const l = openLayer(code);
  return "mistakes" in l ? l.mistakes : [];
};

describe("mistakes in a layer", () => {
  it("say where, what and what to write instead", () => {
    const code = `layer "x"\n  color pink where rain > 50\n  color red where wind > 60 kt\n`;
    const m = wrong(code);
    expect(m.map((x) => [x.line, code.slice(x.from, x.to), x.hint])).toEqual([
      [2, "rain > 50", "A plain number has no unit. Write `50 dBZ`."],
      [3, "red", "Red is for official tornado warnings. Use pink, purple or orange."],
    ]);
    // Every mistake has a place in the code, a sentence, and no jargon like "undefined".
    for (const x of m) expect(x.text).toMatch(/^.+[.?!]$/s);
  });
  it.each([
    ["", 1],
    ["layer", 1],
    ['layer "x"', 1],
    ["hello there", 1],
    ['layer "x"\ncolor pink where rain >', 2],
    ["((((((", 1],
  ])("%j has one, inside the code", (code, line) => {
    const m = wrong(code);
    expect(m.length).toBeGreaterThan(0);
    for (const x of m) {
      expect(x.from).toBeGreaterThanOrEqual(0);
      expect(x.to).toBeGreaterThanOrEqual(x.from);
      expect(x.to).toBeLessThanOrEqual(code.length);
    }
    expect(m[0]!.line).toBeLessThanOrEqual(line);
  });
  it("refuses code that's too long before looking at it", () => {
    const t = workedMs();
    expect(wrong(`${rule("rain > 5 dBZ")}#${"x".repeat(5_000_000)}`)).toMatchObject([{ from: LIMITS.code, text: expect.stringContaining("too long") }]);
    expect(workedMs() - t).toBeLessThan(200);
  });
  it("refuses characters nobody can see, and names that would pass for a warning", () => {
    expect(wrong(`${rule("rain > 5 dBZ")}# \u202e`)).toMatchObject([{ line: 3, text: "There's a character here that nobody can see." }]);
    expect(wrong('layer "Tornado Warning"\ncolor pink where rain > 5 dBZ')).toMatchObject([{ from: 6, to: 23, text: "This name sounds like an official warning." }]);
    expect(wrong('layer "x"\ncolor pink "Take shelter" where rain > 5 dBZ')).toMatchObject([{ line: 2, text: "This text sounds like an official warning." }]);
    expect(wrong(`layer "${"x".repeat(41)}"\ncolor pink where rain > 5 dBZ`)).toMatchObject([{ text: "This name is too long." }]);
    expect(wrong('layer "Hаil"\ncolor pink where rain > 5 dBZ')).toMatchObject([{ text: "This name has a character that can't be used here." }]);
  });
  it("knows what to say about colors that aren't there", () => {
    for (const c of ["red", "green", "yellow", "constructor", "toString", "__proto__"]) expect(wrong(`layer "x"\ncolor ${c} where rain > 5 dBZ`)[0]!.text).toBe(`There's no color \`${c}\` here.`);
    for (const c of Object.keys(LAYER_COLORS)) expect(wrong(`layer "x"\ncolor ${c} where rain > 5 dBZ`)).toEqual([]);
  });
  it("doesn't show names that would pass for a warning as a rule's text", () => {
    const l = openLayer('layer "x"\nlet tornado_warning = rain > 5 dBZ\ncolor pink where tornado_warning');
    expect("ready" in l && l.ready.info.rules[0]!.text).toBe("");
  });
});

/** A scan as big as they come: 720 radials of 1832 gates. */
const big = (): CutParts => {
  const o = { radials: 720, gates: 1832 };
  const wavy = (az: number, km: number) => 30 + 25 * Math.sin(az / 9) * Math.cos(km / 17);
  const REF = { ...polarSweep(wavy, -32, 94.5, 0.5, o), time: 600_000 };
  const VEL = polarSweep((az, km) => 60 * Math.sin(az / 7 + km / 30), -100, 100, 0.97, { ...o, gates: 1192 });
  return { REF, VEL, ROT: new Float32Array(720 * 1192).map((_, i) => Math.sin(i / 50) * 3), RHO: polarSweep((az) => 0.8 + 0.2 * Math.sin(az), 0.2, 1.05, 0.0034, { ...o, gates: 1192 }), ZDR: polarSweep((az) => 3 * Math.sin(az), -8, 8, 0.0625, { ...o, gates: 1192 }) };
};

describe("the engine", () => {
  const paint = (code: string, more: Partial<PaintRequest> = {}): PaintRequest => ({ id: 1, kind: "paint", code, scan: "a", before: null, place: null, motion: null, ...more });

  it("keeps scans, adds parts to them, paints them and lets go", () => {
    const e = new LayerEngine();
    const { REF, VEL } = big();
    expect(e.handle(paint(rule("rain > 40 dBZ")))).toMatchObject({ kind: "no", why: "gone" });
    expect(e.handle({ id: 2, kind: "keep", scan: "a", cut: { REF } })).toEqual({ id: 2, kind: "done" });
    expect(e.handle(paint(rule("wind > 40 kt")))).toMatchObject({ kind: "paint", picture: { notes: ["no-wind"] } });
    e.handle({ id: 3, kind: "keep", scan: "a", cut: { REF, VEL } });
    expect(e.handle(paint(rule("wind > 40 kt")))).toMatchObject({ kind: "paint", picture: { notes: [] } });
    // A scan before that's gone is the same as none.
    expect(e.handle(paint(rule("rain > rain_before"), { before: "b" }))).toMatchObject({ kind: "paint", picture: { notes: ["no-before"] } });
    e.handle({ id: 4, kind: "drop", scans: ["a"] });
    expect(e.handle(paint(rule("rain > 40 dBZ")))).toMatchObject({ kind: "no", why: "gone" });
  });
  it("answers with mistakes rather than failing", () => {
    const e = new LayerEngine();
    expect(e.handle({ id: 1, kind: "read", code: "what?" })).toMatchObject({ kind: "read", info: null, mistakes: [{ line: 1 }] });
    expect(e.handle({ id: 1, kind: "read", code: rule("rain > 5 dBZ") })).toMatchObject({ kind: "read", info: { name: "x", parts: ["REF"], before: false, place: false, motion: false }, mistakes: [] });
    expect(e.handle({ id: 1, kind: "keep", scan: "a", cut: { REF: big().REF } })).toMatchObject({ kind: "done" });
    expect(e.handle(paint("what?"))).toMatchObject({ kind: "no", why: "mistakes" });
  });
  it("says what each scan has to bring", () => {
    const e = new LayerEngine();
    const read = (where: string) => {
      const r = e.handle({ id: 1, kind: "read", code: rule(where) });
      return r.kind === "read" ? r.info : null;
    };
    expect(read("rotation > 1 and correlation < 0.8")).toMatchObject({ parts: ["REF", "ROT", "RHO"], before: false });
    expect(read("storm_wind_before > 5 kt and from_place < 5 km")).toMatchObject({ parts: ["REF", "VEL"], before: true, motion: true, place: true });
  });

  it.each(hasSimd() ? [true, false] : [false])("gives the most a layer can want in time (several gates at once: %s), and stops what never ends", (simd) => {
    const e = new LayerEngine(simd);
    e.handle({ id: 1, kind: "keep", scan: "a", cut: big() });
    e.handle({ id: 1, kind: "keep", scan: "b", cut: { ...big(), REF: { ...big().REF, time: 0 } } });
    const all = "rain + rain_before > 90 dBZ and abs(wind - wind_before) > 9 kt and storm_wind - storm_wind_before > 1 kt and rotation - rotation_before > 9 and correlation < correlation_before and zdr > zdr_before and from_radar > 5 km and from_place < 90 km";
    const code = `layer "x"\n${Array.from({ length: LIMITS.rules }, (_, i) => `color pink where ${i % 2 ? all : `rain > ${90 + i} dBZ`}`).join("\n")}`;
    expect(e.handle({ id: 1, kind: "read", code })).toMatchObject({ mistakes: [] });
    const around = { before: "b", place: { lat: 35.5, lon: -97 }, motion: { towardDeg: 45, speedKt: 30 } };
    e.handle(paint(code, around));
    const t = workedMs();
    expect(e.handle(paint(code, around))).toMatchObject({ kind: "paint" });
    const took = workedMs() - t;
    expect(took).toBeLessThan(3000);

    const endless = `${rule("f(rain) > 1")}fn f(x: dBZ) -> f64 {\n  var n = 1.0\n  while n > 0.0 { n = n * 0.5 + 1.0 }\n  return n\n}`;
    const t2 = workedMs();
    expect(e.handle(paint(endless))).toMatchObject({ kind: "no", why: "slow" });
    expect(workedMs() - t2).toBeLessThan(6000);
    // And everything goes on.
    expect(e.handle(paint(rule("rain > 40 dBZ")))).toMatchObject({ kind: "paint" });
  });
  it("lets loops that end run on the biggest scan", () => {
    const e = new LayerEngine();
    e.handle({ id: 1, kind: "keep", scan: "a", cut: { REF: big().REF } });
    // Twenty rounds for each of 1.3 million gates.
    const code = `${rule("f(rain) > 1")}fn f(x: dBZ) -> f64 {\n  var n = x as number\n  for i in 0..20 { n = n * 0.5 + 1.0 }\n  return n\n}`;
    expect(e.handle(paint(code))).toMatchObject({ kind: "paint" });
  });
  it("has room for all it's given in the memory a layer gets", () => {
    // Fourteen readings of a block, and what's written.
    expect((14 * 4 + 2) * (1 << 15)).toBeLessThan(BOUNDS.pages * 65536);
  });
});

describe("the worker's walls", () => {
  class Base extends EventTarget {
    get caches() {
      return {};
    }
    get indexedDB() {
      return {};
    }
    importScripts() {}
  }
  class Scope extends Base {
    fetch = Math.max;
    postMessage() {}
    TURBOPACK = [1];
  }
  it("take away everything but what's allowed", () => {
    const scope = new Scope() as Scope & Record<string, unknown>;
    Object.defineProperties(scope, {
      navigator: { get: () => ({ sendBeacon: 1 }), configurable: true, enumerable: true },
      XMLHttpRequest: { value: Date, configurable: true, writable: true },
      SomethingNew: { value: Date, configurable: true, writable: true },
      Uint8Array: { value: Uint8Array, configurable: true, writable: true },
    });
    expect(waysOut(scope).length).toBeGreaterThan(3);
    expect(seal(scope)).toEqual([]);
    expect(waysOut(scope)).toEqual([]);
    expect(scope.SomethingNew).toBeUndefined();
    expect([scope.TURBOPACK, scope.Uint8Array, typeof scope.postMessage]).toEqual([[1], Uint8Array, "function"]);
    // Nobody puts them back.
    expect(() => { "use strict"; (scope as { fetch: unknown }).fetch = Math.max; }).toThrow();
    expect(() => Object.defineProperty(scope, "navigator", { value: 1 })).toThrow();
  });
  it("leave all that the engine needs", () => {
    const { ref: REF, vel: VEL } = goodland();
    const code = `# é\nlayer "x"\nfn f(x: f32 dBZ?) -> f64 {\n  let y = x else return 0\n  return sin((y / 1 dBZ) as rad)\n}\ncolor pink where f(rain) > 0.2 and wind > 5 kt\ncolor teal where rain - rain_before > 1 dBZ or from_place < 9 km\n`;
    const engine = new LayerEngine();
    // Nothing else runs in between, so what's taken away here is only missing for the engine.
    const taken = Object.entries(Object.getOwnPropertyDescriptors(globalThis)).filter(([name, d]) => d.configurable && !isAllowed(name));
    const answers = [];
    for (const [name] of taken) Object.defineProperty(globalThis, name, { value: undefined, configurable: true, writable: true });
    try {
      answers.push(engine.handle({ id: 1, kind: "read", code }), engine.handle({ id: 2, kind: "read", code: "layer" }));
      answers.push(engine.handle({ id: 3, kind: "keep", scan: "a", cut: { REF, VEL } }), engine.handle({ id: 4, kind: "paint", code, scan: "a", before: "a", place: { lat: 39, lon: -101 }, motion: { towardDeg: 40, speedKt: 30 } }));
    } finally {
      for (const [name, d] of taken) Object.defineProperty(globalThis, name, d);
    }
    expect(taken.length).toBeGreaterThan(20);
    expect(answers.map((a) => (a.kind === "no" ? (a.error ?? a.why) : a.kind === "read" ? a.mistakes.map((m) => m.text) : a.kind))).toEqual([[], ["This needs the layer's name in quotes, but the line ends."], "done", "paint"]);
  });
  it("tell when something can't be taken away", () => {
    const scope = {} as Record<string, unknown>;
    Object.defineProperty(scope, "fetch", { value: Math.max, configurable: false, writable: false, enumerable: true });
    expect(seal(scope)).toEqual(["fetch"]);
    expect(waysOut(scope)).toEqual(["fetch"]);
  });
});
