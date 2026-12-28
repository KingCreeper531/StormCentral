import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { backCloses } from "./back-closes";

let steps: (object | null)[];
let pops: Set<() => void>;
beforeEach(() => {
  steps = [{ page: "radar" }];
  pops = new Set();
  const back = () => {
    steps.pop();
    pops.forEach((f) => f());
  };
  vi.stubGlobal("window", {
    history: { get state() { return steps.at(-1); }, pushState: (s: object) => steps.push(s), back },
    addEventListener: (_: string, f: () => void) => pops.add(f),
    removeEventListener: (_: string, f: () => void) => pops.delete(f),
  });
});
afterEach(() => vi.unstubAllGlobals());

it("closes on Back and stays on the page, once", () => {
  const close = vi.fn();
  const done = backCloses(close);
  // What the page itself keeps there stays.
  expect(steps.at(-1)).toMatchObject({ page: "radar" });
  window.history.back();
  expect(close).toHaveBeenCalledOnce();
  done();
  expect(steps).toEqual([{ page: "radar" }]);
  expect(pops.size).toBe(0);
});

it("leaves no step behind when it's closed another way, and takes nobody back from another page", () => {
  const close = vi.fn();
  backCloses(close)();
  expect(steps).toEqual([{ page: "radar" }]);
  const done = backCloses(close);
  steps.push({ page: "news" });
  done();
  expect(steps).toHaveLength(3);
  expect(close).not.toHaveBeenCalled();
});
