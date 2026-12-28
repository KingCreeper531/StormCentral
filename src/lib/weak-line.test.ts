import { afterEach, expect, it, vi } from "vitest";
import { weakLine } from "./weak-line";

afterEach(() => void vi.unstubAllGlobals());

/** Answers as [begins, ends, bytes over the line], in ms; the page asks at 60 s. */
function line(answers: [number, number, number][], connection?: object, page?: object) {
  vi.stubGlobal("navigator", { connection });
  vi.stubGlobal("performance", { now: () => 60_000, getEntriesByType: (type: string) => (type === "navigation" ? (page ? [{ entryType: type, transferSize: 0, ...page }] : []) : answers.map(([responseStart, responseEnd, transferSize]) => ({ responseStart, responseEnd, transferSize }))) });
  return weakLine();
}

it("goes by how fast answers came in, whatever the browser calls the line", () => {
  const LTE = { effectiveType: "4g" };
  // 50 KB/s, as measured: small answers of the start, two of them side by side.
  expect(line([[59_215, 59_242, 569], [59_261, 59_344, 1888], [59_261, 59_344, 1888], [59_260, 59_282, 570]], LTE)).toBe(true);
  expect(line([[59_000, 59_004, 1888], [59_000, 59_005, 1888], [59_010, 59_030, 8000]], LTE)).toBe(false);
  expect(line([[59_000, 59_004, 8000]], { effectiveType: "3g" })).toBe(true);
  expect(line([[59_000, 59_004, 8000]], { ...LTE, saveData: true })).toBe(true);
});

it("isn't weak while nobody can tell: from the cache, too little, or long ago", () => {
  expect(line([[59_000, 59_900, 0]])).toBe(false);
  expect(line([[59_000, 59_900, 400]])).toBe(false);
  expect(line([[1_000, 9_000, 8000]])).toBe(false);
});

it("goes by the page itself at the start, which came through the service worker", () => {
  const page = { decodedBodySize: 59_745, responseStart: 59_083 };
  expect(line([], undefined, { ...page, responseEnd: 59_486 })).toBe(true);
  expect(line([], undefined, { ...page, responseEnd: 59_120 })).toBe(false);
  // Opened as it was kept.
  expect(line([], undefined, { ...page, responseEnd: 59_086 })).toBe(false);
  expect(line([], undefined, { ...page, responseStart: 83, responseEnd: 486 })).toBe(false);
});
