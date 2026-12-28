import { expect, it } from "vitest";
import { wayBack } from "./stay-put";

/** Parts by how much of the screen they filled and how far each has moved; null: it's gone. */
const back = (...parts: [size: number, by: number | null][]) => wayBack(parts.map(([size]) => ({ size })), (i) => parts[i]![1]);

it("goes back by what most of the screen moved, not by one part", () => {
  // The reports went under the ten days; the outlook and the conditions below them moved together.
  expect(back([190, -580], [140, -12], [110, -12])).toBe(-12);
  expect(back([190, 0], [140, 825])).toBe(0);
});

it("takes parts that moved nearly as far for one", () => {
  expect(back([100, 40], [90, 43], [150, 300])).toBe(40);
});

it("stays where it is without anything to go by, and when it's all the same", () => {
  expect(back()).toBe(0);
  expect(back([100, null])).toBe(0);
  expect(back([100, 60], [100, 0])).toBe(0);
});
