import { expect, it, vi } from "vitest";
import { offerWarnings, openWarnings } from "./open-warnings";

it("opens the panel that is there now, and says when there is none", () => {
  expect(openWarnings("a")).toBe(false);
  const [first, second] = [vi.fn(), vi.fn()];
  const gone = offerWarnings(first);
  expect(openWarnings("a")).toBe(true);
  // The next page's comes before the last one's goes.
  const goneToo = offerWarnings(second);
  gone();
  expect(openWarnings("a")).toBe(true);
  expect([first.mock.calls.length, second.mock.calls.length]).toEqual([1, 1]);
  goneToo();
  expect(openWarnings("a")).toBe(false);
});
