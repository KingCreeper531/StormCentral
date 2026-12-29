import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { barePage } from "./test-page";

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A page that has loaded, and what it hears: `map` for one that opens with the radar. */
async function page(map?: Promise<void>) {
  const at = barePage();
  Object.assign(window, { location: { pathname: "/" } });
  Object.assign(document, { readyState: "complete" });
  const { opensWithMap } = await import("@/lib/early");
  if (map) opensWithMap(map);
  const { useQuiet, useRest, useSoon } = await import("./use-soon");
  const heard = { quiet: false, rest: false, soon: false };
  const Page = () => (Object.assign(heard, { quiet: useQuiet(), rest: useRest(), soon: useSoon() }), null);
  const root = createRoot(at);
  await act(async () => root.render(createElement(Page)));
  return heard;
}
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

it("everything nobody waits for comes in the page's first quiet moment", async () => {
  const heard = await page();
  await pass(3_900);
  expect(heard).toEqual({ quiet: false, rest: false, soon: false });
  await pass(200);
  expect(heard).toEqual({ quiet: true, rest: true, soon: true });
});

it("on the radar only the words about warnings do: the rest leaves the line to the map, and to what that asks for itself", async () => {
  let there = () => {};
  const heard = await page(new Promise<void>((ok) => (there = ok)));
  await pass(30_000);
  expect(heard).toEqual({ quiet: true, rest: false, soon: false });
  there();
  await pass(4_900);
  expect(heard.rest).toBe(false);
  await pass(200);
  expect(heard).toEqual({ quiet: true, rest: true, soon: true });
});

it("a map that never comes doesn't hold it back for good", async () => {
  const heard = await page(new Promise(() => {}));
  await pass(59_000);
  expect(heard.rest).toBe(false);
  await pass(2_000);
  expect(heard).toEqual({ quiet: true, rest: true, soon: true });
});
