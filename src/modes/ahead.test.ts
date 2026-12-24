import { describe, expect, it } from "vitest";
import { modesAhead, openingMode } from "./ahead";

const saved = (state: object) => JSON.stringify({ state, version: 1 });

describe("openingMode", () => {
  it("is Daily on a first visit", () => {
    expect(openingMode("", null)).toBe("daily");
  });

  it("is the mode that was open last", () => {
    expect(openingMode("", saved({ mode: "drone" }))).toBe("drone");
  });

  it("goes by the address first", () => {
    expect(openingMode("?mode=severe&lat=35&lon=-97", saved({ mode: "drone" }))).toBe("severe");
    expect(openingMode("?mode=nonsense", saved({ mode: "air" }))).toBe("air");
  });

  it("opens the radar in place of the Pro workspace while Professional mode is off", () => {
    expect(openingMode("?mode=professional", null)).toBe("severe");
    expect(openingMode("", saved({ mode: "professional", professional: false }))).toBe("severe");
    expect(openingMode("?mode=professional", saved({ mode: "daily", professional: true }))).toBe("professional");
  });

  it("is Daily when the saved settings can't be read", () => {
    for (const bad of ["", "{", "null", "[]", "7", saved({ mode: 3 }), JSON.stringify({ version: 1 })]) expect(openingMode("", bad)).toBe("daily");
  });
});

describe("modesAhead", () => {
  it("is every other mode in the menu", () => {
    expect(modesAhead("daily", false, undefined)).toEqual(["severe", "drone", "angler", "air"]);
    expect(modesAhead("air", true, { effectiveType: "4g", saveData: false })).toEqual(["daily", "severe", "drone", "angler", "professional"]);
  });

  it("is nothing for someone who saves data or is on a slow connection", () => {
    expect(modesAhead("daily", false, { saveData: true, effectiveType: "4g" })).toEqual([]);
    for (const effectiveType of ["slow-2g", "2g", "3g"]) expect(modesAhead("daily", false, { effectiveType })).toEqual([]);
  });
});
