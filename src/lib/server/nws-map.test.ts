import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.resetModules());

it("is one list for every copy of the code, not a new one for each route", async () => {
  let copies = 0;
  const copy = () =>
    vi.doMock("../feeds/hazards", () => {
      const mine = ++copies;
      return { loadNws: () => Promise.resolve({ alerts: [], missing: [`of copy ${mine}`] }) };
    });
  copy();
  const started = await import("./nws-map");
  started.shareNwsMap();
  vi.resetModules();
  copy();
  const route = await import("./nws-map");
  expect(copies).toBe(2);
  expect((await route.nwsMap()).missing).toEqual(["of copy 1"]);
});
