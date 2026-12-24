import { expect, it } from "vitest";
import { scrollToShow } from "./radar-panel";

it("keeps the chosen tab in sight when the row beside the frame's time gets narrower", () => {
  // Layers, 42 wide at 193: whole in a row of 252, gone in one of 193.
  expect(scrollToShow(193, 42, 0, 252)).toBe(0);
  const narrow = scrollToShow(193, 42, 0, 193);
  expect(narrow).toBe(58);
  expect(193 + 42).toBeLessThanOrEqual(narrow + 193);
  // Already in sight: a row someone scrolled stays where it is.
  expect(scrollToShow(193, 42, narrow, 193)).toBe(narrow);
  expect(scrollToShow(16, 60, 58, 193)).toBe(0);
});
