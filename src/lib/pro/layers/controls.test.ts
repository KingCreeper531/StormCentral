import { describe, expect, it } from "vitest";
import { codeOf } from "./code";
import { openLayer } from "./compile";
import { howsOf, inUnit, rangeOf, sliderColors, startOf, withHow, withNewRule } from "./controls";
import { LIMITS, READ_NAMES, readOf, type Condition, type LayerRule } from "./model";

const rain = (value: number): LayerRule => ({ color: "pink", label: "", note: "", all: [{ read: "rain", how: "now", op: ">", value, unit: "dBZ" }] });
const works = (all: Condition[]) => openLayer(codeOf({ name: "x", note: "", rules: [{ color: "pink", label: "", note: "", all }] }));

describe("the sliders of a layer", () => {
  it("start with something the compiler takes, for every reading and all that can count of it", () => {
    for (const read of READ_NAMES)
      for (const miles of [true, false])
        for (const how of howsOf(read)) {
          const c = withHow(startOf(read, miles), how);
          const { min, max } = rangeOf(c);
          expect(c.value, `${read} ${how}`).toBeGreaterThan(min);
          expect(c.value, `${read} ${how}`).toBeLessThan(max);
          const l = works([c]);
          expect("mistakes" in l ? l.mistakes : l.ready.info.sliders?.rules[0]!.all, codeOf({ name: "x", note: "", rules: [{ color: "pink", label: "", note: "", all: [c] }] })).toEqual([c]);
        }
  });
  it("offer what a reading has", () => {
    expect(howsOf("rain")).toEqual(["now", "change", "before"]);
    expect(howsOf("wind")).toEqual(["now", "size", "change", "before"]);
    expect(howsOf("from_place")).toEqual(["now"]);
    expect(rangeOf({ read: "wind", how: "size", unit: "kt" })).toEqual({ min: 0, max: 150, step: 1 });
    expect(rangeOf({ read: "rain", how: "change", unit: "dBZ" })).toEqual({ min: -45, max: 45, step: 1 });
    expect(rangeOf({ read: "from_radar", how: "now", unit: "mi" })).toEqual({ min: 0, max: 286, step: 1 });
  });
  it("keep a value when its unit changes", () => {
    expect([inUnit(50, "kt", "mph", 1), inUnit(100, "km", "mi", 1), inUnit(30, "mi", "km", 1), inUnit(1.5, "number", "number", 0.1), inUnit(50, "dBZ", "dBZ", 1)]).toEqual([58, 62, 48, 1.5, 50]);
  });
  it("keep a value that still makes sense when something else of the reading counts", () => {
    const wind: Condition = { read: "wind", how: "now", op: "<", value: -40, unit: "kt" };
    expect(withHow(wind, "size")).toEqual({ ...wind, how: "size", value: 40 });
    expect(withHow(wind, "before").value).toBe(-40);
    expect(withHow({ read: "rain", how: "change", op: ">", value: 10, unit: "dBZ" }, "now").value).toBe(50);
  });
  it("show the normal products' colors, inside the slider", () => {
    for (const read of READ_NAMES) {
      const c = { read, how: "now" as const, unit: readOf(read).unit };
      const colors = sliderColors(c);
      if (read.startsWith("from")) expect(colors).toBeNull();
      else {
        expect(colors!.length).toBeGreaterThan(4);
        expect(colors!.map((s) => s.at)).toEqual(colors!.map((s) => s.at).toSorted((a, b) => a - b));
      }
    }
    expect(sliderColors({ read: "rain", how: "change", unit: "dBZ" })).toBeNull();
  });
});

describe("a new color", () => {
  it("goes where it shows something", () => {
    // After heavier rain: lighter rain.
    const second = withNewRule([rain(50)]);
    expect([second.at, second.rules[1]!.color, second.rules[1]!.all[0]!.value]).toEqual([1, "orange", 40]);
    // In front of one that takes all the rain, or everything.
    expect([withNewRule([rain(50), { ...rain(15), color: "gray" }]).at, withNewRule([rain(50), { ...rain(15), all: [] }]).at]).toEqual([1, 1]);
    expect(withNewRule([rain(20), { ...rain(15), color: "gray" }]).rules[1]!.all[0]!.value).toBe(20);
  });
  it("has a color of its own while there's one left", () => {
    let rules = [rain(60)];
    while (rules.length < LIMITS.rules) rules = withNewRule(rules).rules;
    expect(new Set(rules.map((r) => r.color)).size).toBe(LIMITS.rules);
  });
});
