import { act, createElement } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { barePage } from "./test-page";
import { usePageHidden } from "./use-page-hidden";

let hidden = false;
let changed: () => void = () => {};
let seen: boolean[] = [];
let root: Root;
const turn = (to: boolean) => act(async () => ((hidden = to), changed()));
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  hidden = false;
  seen = [];
  const at = barePage();
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  document.addEventListener = ((type: string, f: () => void) => type === "visibilitychange" && (changed = f)) as never;
  const Page = () => (seen.push(usePageHidden(60_000)), null);
  const { createRoot } = await import("react-dom/client");
  await act(async () => (root = createRoot(at)).render(createElement(Page)));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("says so after the time given, and takes it back at once", async () => {
  await turn(true);
  await wait(59_000);
  expect(seen.at(-1)).toBe(false);
  await wait(1_000);
  expect(seen.at(-1)).toBe(true);
  await turn(false);
  expect(seen.at(-1)).toBe(false);
});

it("doesn't say so on the way back from a phone that froze the page before the time was up", async () => {
  await turn(true);
  await wait(10_000);
  // Nothing runs for an hour, then what's overdue does, before the page is told that it's shown.
  vi.setSystemTime(Date.now() + 3_600_000);
  await wait(50_000);
  await wait(200);
  await turn(false);
  await wait(120_000);
  expect(seen).not.toContain(true);
});

it("still says so where the browser runs a hidden page's timers only now and then", async () => {
  await turn(true);
  vi.setSystemTime(Date.now() + 45_000);
  await wait(60_000);
  expect(seen.at(-1)).toBe(false);
  vi.setSystemTime(Date.now() + 57_000);
  await wait(3_000);
  expect(seen.at(-1)).toBe(true);
});
