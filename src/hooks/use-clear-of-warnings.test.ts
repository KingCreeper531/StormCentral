import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { mayShow, onMap } from "./use-clear-of-warnings";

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

it("stands on Radar's map under a warning's bar, and never over the panel's handle", () => {
  // The top bar's foot, the slab's, and the slim bar's, which isn't there.
  expect(onMap([52, 170, 0], 660, 74)).toBe(178);
  expect(onMap([52, 52, 0], 660, 74)).toBe(60);
  // Half open, or with a warning that takes the screen: no room.
  expect(onMap([52, 170, 0], 260, 74)).toBeNull();
  expect(onMap([52, 578, 0], 660, 74)).toBeNull();
  for (const [file, what] of [["modes/severe-mode.tsx", "data-slab "], ["ui/sheet.tsx", "data-sheet="], ["shell/warning-in-view.tsx", "data-warning-bar="]]) expect(readFileSync(`src/components/${file}`, "utf8"), file).toContain(what);
});

it("isn't held back by the lines that say there is no warning", () => {
  expect(readFileSync("src/components/opening/notes.tsx", "utf8")).toContain("{...WARNING_LINE} {...(noWarnings && CALM)}");
  expect(readFileSync("src/components/radar/radar-phone.tsx", "utf8")).toMatch(/"No tornado or thunderstorm warnings nearby"[^\n]*calm: true/);
  expect(readFileSync("src/hooks/use-clear-of-warnings.ts", "utf8")).toContain("warningLines(false)");
});
