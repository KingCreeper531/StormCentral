import { expect, it } from "vitest";
import { isMetered } from "./metered";

it("asks before big downloads on a connection that's paid for or slow", () => {
  expect(isMetered({ saveData: true })).toBe(true);
  expect(isMetered({ type: "cellular", effectiveType: "4g" })).toBe(true);
  expect(isMetered({ effectiveType: "3g" })).toBe(true);
  expect(isMetered({ type: "wifi", effectiveType: "4g", saveData: false })).toBe(false);
  // Browsers that say nothing.
  expect(isMetered(undefined)).toBe(false);
});
