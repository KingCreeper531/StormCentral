import { describe, expect, it } from "vitest";
import { hailGrows, hailReported } from "./hail-reported";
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

describe("small hail that grows", () => {
  const grows = (inches: number | null, lang: "en" | "es", units: keyof typeof UNIT_PRESETS) => hailGrows(inches, translator(lang), UNIT_PRESETS[units])?.replace(/[\u202f\u00a0]/g, " ") ?? null;
  it("has a number of its own at 1 and at 0.75 inch", () => {
    expect(grows(1, "en", "imperial")).toBe("Hail can grow fast: about one storm in seven with this size on radar had 1.50 in or more within half an hour.");
    expect(grows(0.75, "en", "metric")).toBe("Hail can grow fast: about one storm in sixteen with this size on radar had 38 mm or more within half an hour.");
    expect(grows(1, "es", "metric")).toContain("una de cada siete tormentas con este tamaño en el radar tuvo 38 mm o más");
  });
  it("says nothing of smaller hail, which would sound like good news, nor beside the other line", () => {
    for (const none of [null, 0, 0.01, 0.5]) expect(grows(none, "en", "imperial")).toBeNull();
    for (const x of [0.75, 1, 1.25, 1.5, 4]) expect([grows(x, "en", "imperial"), say(x, "en", "imperial")].filter(Boolean)).toHaveLength(1);
  });
});
