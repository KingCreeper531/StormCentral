import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { backCloses, dropOldStep } from "./back-closes";

let steps: (object | null)[];
let pops: Set<() => void>;
let href: string[];
beforeEach(() => {
  steps = [{ page: "radar" }];
  href = ["/?mode=severe"];
  pops = new Set();
  const back = () => {
    steps.pop();
    href.length = steps.length;
    pops.forEach((f) => f());
  };
  vi.stubGlobal("window", {
    location: { get href() { return href.at(-1); } },
    history: { get state() { return steps.at(-1); }, pushState: (s: object) => (steps.push(s), (href[steps.length - 1] = href.at(-1)!)), replaceState: (s: object, _: string, to: string) => ((steps[steps.length - 1] = s), (href[steps.length - 1] = to)), back },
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

it("closes on the first Back also over a step that was left from before, and takes such a step out", () => {
  // The page was loaded again while something was open: its step is still there, marked.
  steps.push({ page: "radar", closes: 1 });
  href.push(href[0]!);
  const close = vi.fn();
  backCloses(close);
  window.history.back();
  expect(close).toHaveBeenCalledOnce();
  dropOldStep();
  expect(steps).toEqual([{ page: "radar" }]);
  dropOldStep();
  expect(steps).toHaveLength(1);
});

it("closes the upper of two first", () => {
  const [lower, upper] = [vi.fn(), vi.fn()];
  backCloses(lower);
  backCloses(upper);
  window.history.back();
  expect([lower.mock.calls.length, upper.mock.calls.length]).toEqual([0, 1]);
  window.history.back();
  expect(lower).toHaveBeenCalledOnce();
});

it("keeps the address of the page somebody went to", () => {
  const done = backCloses(vi.fn());
  href[1] = "/?mode=daily";
  done();
  expect(href).toEqual(["/?mode=daily"]);
});
