import { expect, it } from "vitest";
import { mayShow } from "./use-clear-of-warnings";

const box = { top: 760, bottom: 816, left: 16, right: 396 };
const line = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 412, scrolled: 0, fixed: false });

it("offers an update only while no warning is in view", () => {
  expect(mayShow(box, [], 915, false)).toBe(true);
  expect(mayShow(box, [line(60, 260)], 915, false)).toBe(false);
  expect(mayShow(box, [line(-300, -20)], 915, false)).toBe(true);
  expect(mayShow(box, [line(1_000, 1_100)], 915, false)).toBe(true);
});

it("goes from a warning's line once it's there", () => {
  expect(mayShow(box, [line(60, 260)], 915, true)).toBe(true);
  expect(mayShow(box, [line(60, 260), line(740, 790)], 915, true)).toBe(false);
  expect(mayShow(box, [{ ...line(740, 790), left: 400 }], 915, true)).toBe(true);
});
