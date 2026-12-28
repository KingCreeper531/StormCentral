import { expect, it } from "vitest";
import "@/lib/i18n/all";
import { isColdWater } from "./cold-water";
import { translator } from "./i18n/core";

const c = (f: number) => (f - 32) / 1.8;
it("measured water is cold under 60 °F, estimated water only under 50, and none known is none", () => {
  expect([59.9, 60, 32].map((f) => isColdWater(c(f), false))).toEqual([true, false, true]);
  expect([59.9, 50, 49.9].map((f) => isColdWater(c(f), true))).toEqual([false, false, true]);
  expect(isColdWater(null, false)).toBe(false);
});

it("says no time anybody has left, in either language", () => {
  for (const lang of ["en", "es"] as const) {
    const said = translator(lang)("Water this cold takes your breath away. The first minutes are the most dangerous. Wear a life jacket.");
    expect(said).not.toMatch(/\d|hour|hora/);
    expect(said).toMatch(lang === "es" ? /chaleco salvavidas/ : /life jacket/);
  }
});
