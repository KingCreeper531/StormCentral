import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { oneLine } from "./column-name";

/** "Colorado Springs, CO" in letters `scale` times as large. */
const at = (scale: number, more = {}) => oneLine({ lines: 50 * scale, letters: 21 * scale, width: 230, row: 48, whole: { width: 1000 * scale, height: 100 * scale }, town: { width: 830 * scale }, word: { width: 450 * scale }, ...more });

it("a place's name stays as on the other pages while its lines fit in the row, at the usual size of letters, and before anything is measured", () => {
  expect(at(1.1)).toBeNull();
  expect(at(1, { lines: 90 })).toBeNull();
  expect(at(1.5, { row: 0 })).toBeNull();
  expect(oneLine({ lines: 0, letters: 0, width: 0, row: 0, whole: { width: 0, height: 0 }, town: { width: 0 }, word: { width: 0 } })).toBeNull();
  // The town goes on two lines too: the state stays.
  expect(at(1.1, { width: 180 })).toBeNull();
});

it("else it's all on one line if that costs little of its size", () => {
  expect(at(1.2, { width: 240 })).toEqual({ size: 19.8, all: true });
  expect(at(1.2, { width: 400 })).toEqual({ size: 21, all: true });
});

it("else the town, as large as it fits, and not smaller than 16 px as drawn", () => {
  expect(at(1.5)).toEqual({ size: 18.2, all: false });
  expect(at(2, { width: 60 })).toEqual({ size: 8, all: false });
  // One long word is cut on two lines too.
  expect(at(1.1, { width: 180, word: { width: 830 * 1.1 } })).toMatchObject({ all: false });
});

it("measures nothing that depends on the outcome", () => {
  const code = readFileSync("src/components/radar/column-name.tsx", "utf8");
  // Each measured box has its own size, line height, weight and spacing, and none asks for `one`, but to be unseen.
  for (const [, tag] of code.matchAll(/<span ref=\{(?!rowRef)[^>]*?className=\{([^\n]*)/g)) expect(tag).toMatch(/PROBE|WORD|leading-\[1\.2\] \$\{LETTERS\} \$\{one \? "invisible" : ""\}/);
  expect(code.match(/\bref=\{/g)).toHaveLength(6);
});
