import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** The file of the radars abroad: whether it comes. */
const file = vi.hoisted(() => ({ tries: 0, there: false }));
vi.mock("./intl-load", () => {
  return { arrive: async () => { file.tries++; if (!file.there) throw new Error("Loading chunk failed"); (await import("./intl")).addRadars({}); } };
});
const NORTH_ATLANTIC = [-70, 40, -20, 60];
const seen = new EventTarget();

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  Object.assign(file, { tries: 0, there: false });
  vi.stubGlobal("document", Object.assign(seen, { hidden: false }));
  vi.stubGlobal("fetch", async () => new Response(null, { status: 200 }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("Canada's own radar needs nothing of the file of the others, which is asked for again after a few seconds and when somebody comes back", async () => {
  const { farState, intlRadarsInView, wantFar } = await import("./intl");
  const canada = () => intlRadarsInView(NORTH_ATLANTIC).map((r) => r.id);
  wantFar(NORTH_ATLANTIC);
  await vi.advanceTimersByTimeAsync(0);
  expect([farState(), canada(), file.tries]).toEqual(["failed", ["eccc"], 1]);
  await vi.advanceTimersByTimeAsync(7_000);
  expect(file.tries).toBe(2);
  seen.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(0);
  expect(file.tries).toBe(3);
  file.there = true;
  await vi.advanceTimersByTimeAsync(60_000);
  expect([farState(), canada(), file.tries]).toEqual(["here", ["eccc"], 4]);
});
