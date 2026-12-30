import { expect, it } from "vitest";
import { oneLine } from "./column-name";

it("a place's name keeps its two lines while the row has room for them, and before anything is measured", () => {
  expect(oneLine("Berlin, Germany", 1, 48)).toBeNull();
  expect(oneLine("Berlin, Germany", 0, 0)).toBeNull();
  expect(oneLine("Berlin, Germany", 1.1, 56)).toBeNull();
});

it("in larger letters it's the town on one line, and what comes after it only where it fits", () => {
  expect(oneLine("Colorado Springs, CO", 1.5, 48)).toEqual({ town: "Colorado Springs", after: ", CO", fontSize: "min(21px, max(calc((100cqi - 100px) / 13.44), 14.00px))" });
  expect(oneLine("Llanfairpwllgwyngyll", 2, 48)).toMatchObject({ town: "Llanfairpwllgwyngyll", after: "" });
});
