import { describe, expect, it } from "vitest";
import { presetOf, switchTemperature, UNIT_PRESETS, type UnitPrefs } from "./units";

const mix: UnitPrefs = { ...UNIT_PRESETS.imperial, wind: "kn", pressure: "hPa" };

describe("unit sets", () => {
  it("knows a whole set from a mix", () => {
    expect(presetOf(UNIT_PRESETS.imperial)).toBe("imperial");
    expect(presetOf({ ...UNIT_PRESETS.metric })).toBe("metric");
    expect(presetOf(mix)).toBe("custom");
  });

  it("swaps the whole set with °F and °C, but only the temperature of a mix", () => {
    expect(switchTemperature(UNIT_PRESETS.imperial, "C")).toEqual(UNIT_PRESETS.metric);
    expect(switchTemperature(UNIT_PRESETS.metric, "F")).toEqual(UNIT_PRESETS.imperial);
    const there = switchTemperature(mix, "C");
    expect(there).toEqual({ ...mix, temp: "C" });
    expect(switchTemperature(there, "F")).toEqual(mix);
  });
});
