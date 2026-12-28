import { describe, expect, it } from "vitest";
import { readPicture, unseenAround } from "../reading";
import { readingWords } from "../reading-words";
import type { Translator } from "../../i18n/core";
import { europeStamp, readEuropeStamp } from "./tiles";
import { europeSees } from "./seen";

const W = 320;
const t = ((s: string, v: Record<string, unknown> = {}) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k]))) as unknown as Translator;
const about = { ageMin: 8, highest: true, km: (d: number) => `${Math.round(d / 1.609)} mi`, t, clock: () => "", temp: 12, code: 3 };
const blindFrom = (km: number) => Uint8Array.from({ length: W * W }, (_, i) => +((i % W) - W / 2 >= km));
const farAway = new Uint8Array(W * W).fill(2);
const dry = readPicture(new Float32Array(W * W).fill(NaN), W, null);
const say = (marks: Uint8Array) => {
  const u = unseenAround(marks, W);
  return { u, text: readingWords(dry, { ...about, far: u.near, part: u.part }).text };
};

describe("Europe's radar in words", () => {
  it("says dry only for what a radar sees", () => {
    expect(say(blindFrom(150)).text).toBe("Radar shows nothing within 60 mi.");
    expect(say(blindFrom(70)).text).toBe("Radar shows nothing within 60 mi. No radar sees part of that area.");
    expect(say(farAway).text).toBe("Radar shows nothing within 60 mi, but the nearest radar is far away: rain and snow can be missing.");
    expect([say(farAway).u.here, say(farAway).u.part, say(blindFrom(-10)).u.here]).toEqual([false, false, true]);
  });

  it("isn't sure of light rain, which may only be high up", () => {
    const rain = readPicture(new Float32Array(W * W).fill(24), W, null);
    expect(readingWords(rain, about).text).toMatch(/^Light rain is probably falling here/);
    expect(readingWords(rain, { ...about, highest: false }).text).toMatch(/^Light rain here now/);
  });
});

it("knows a picture's time from its name only", () => {
  const at = Date.UTC(2026, 11, 28, 19, 45);
  expect([europeStamp(at), readEuropeStamp("20261228T1945")]).toEqual(["20261228T1945", at]);
  for (const bad of ["20261228T1946", "20261328T1945", "20261228T2560", "2026-12-28", ""]) expect(readEuropeStamp(bad)).toBeNull();
});

it("knows whether a view has Europe's radars in it", () => {
  expect([europeSees([2.3, 48.8, 2.4, 48.9]), europeSees([-9.2, 38.7, -9.2, 38.7]), europeSees([-22, 64.1, -22, 64.1])]).toEqual([true, true, true]);
  // Crete; the ocean west of Portugal; New York; a view of Greece that reaches Romania.
  expect([europeSees([25, 35.2, 25, 35.2]), europeSees([-27, 38, -20, 42]), europeSees([-74, 40, -73, 41]), europeSees([20, 36, 27, 45])]).toEqual([false, false, false, true]);
});
