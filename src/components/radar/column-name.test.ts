import { expect, it } from "vitest";
import { oneLine } from "./column-name";

const colorado = { row: 48, width: 230, town: { width: 830, height: 100 } };

it("a place's name stays as on the other pages while its lines fit in the row, and before anything is measured", () => {
  expect(oneLine({ ...colorado, lines: 53 })).toBeNull();
  expect(oneLine({ ...colorado, lines: 0, row: 0 })).toBeNull();
  expect(oneLine({ ...colorado, lines: 76, town: { width: 0, height: 0 } })).toBeNull();
});

it("else it's the town on one line, as large as it fits, and not smaller than 16 px as drawn", () => {
  // Letters 1.5 times as large.
  expect(oneLine({ ...colorado, lines: 76, town: { width: 1245, height: 150 } })).toBeCloseTo(18.2, 1);
  expect(oneLine({ ...colorado, lines: 100, width: 60, town: { width: 1660, height: 200 } })).toBe(8);
  expect(oneLine({ ...colorado, lines: 100, town: { width: 620, height: 200 } })).toBe(21);
});
