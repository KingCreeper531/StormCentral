import { expect, it } from "vitest";
import { crossingsState } from "./shown";

it("that only some roads are marked is said under a flood warning also where none is, and a list that's missing before all", () => {
  expect(crossingsState(true, false)).toBe("some");
  expect(crossingsState(true, true)).toBe("failed");
  expect(crossingsState(false, false)).toBe("none");
});
