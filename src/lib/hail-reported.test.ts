import { describe, expect, it } from "vitest";
import { hailReported } from "./hail-reported";
import "./i18n/all";
import { translator } from "./i18n/core";
import { UNIT_PRESETS } from "./weather/units";

const say = (inches: number | null, lang: "en" | "es", units: keyof typeof UNIT_PRESETS) => hailReported(inches, translator(lang), UNIT_PRESETS[units])?.replace(/[\u202f\u00a0]/g, " ") ?? null;

describe("what people reported by the radar's hail size", () => {
  it("is in the person's unit and language, without false digits", () => {
    expect(say(1.75, "en", "imperial")).toBe("Where hail was reported under storms like this, the largest was usually about 1 in. More than one storm in ten had 1.75 in or larger. Larger hail often goes unreported.");
    expect(say(1.75, "en", "metric")).toContain("usually about 25 mm. More than one storm in ten had 44 mm or larger.");
    expect(say(3, "es", "metric")).toBe("Donde se reportó granizo bajo tormentas como esta, el más grande solía medir cerca de 44 mm. Más de una de cada diez tormentas tuvo granizo de 70 mm o más. El granizo más grande a menudo queda sin reportar.");
  });
  it("never gets smaller as the radar's size grows, and starts at 1.25", () => {
    const sizes = [1.25, 1.5, 1.75, 2, 2.25, 2.75, 3, 4].map((x) => [...say(x, "en", "imperial")!.matchAll(/([\d.]+) in/g)].map((m) => Number(m[1])));
    for (let i = 1; i < sizes.length; i++) for (const k of [0, 1]) expect(sizes[i]![k]).toBeGreaterThanOrEqual(sizes[i - 1]![k]!);
    for (const none of [1, 0.5, 0, null]) expect(say(none, "en", "imperial")).toBeNull();
  });
});
