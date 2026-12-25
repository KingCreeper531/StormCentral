import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AlertsResponse } from "../api/types";
import { alertsFeed } from "./alerts";
import { setUpstreamTransport } from "./upstream";

const MIN = 60_000;
let down = false;
let hour = 0;
beforeEach(() => {
  // Each an hour later: what the other left in the cache is long over.
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 24, hour++), toFake: ["Date"] });
  setUpstreamTransport(async () => {
    if (down) throw new Error("down");
    return { features: [] };
  });
});
afterEach(() => void vi.useRealTimers());
const later = (ms: number) => void vi.setSystemTime(Date.now() + ms);
const load = (query: string) => alertsFeed.load(new URLSearchParams(query)) as Promise<AlertsResponse>;

it.each(["scope=national", "lat=35&lon=-97"])("says how old a list is only while it stands in for one that didn't come (%s)", async (query) => {
  down = false;
  expect(await load(query)).not.toHaveProperty("old");
  down = true;
  later(1.5 * MIN);
  expect(await load(query)).not.toHaveProperty("old");
  later(1.7 * MIN);
  const old = await load(query);
  expect(old.old).toBe(180);
  // The same object for a while: it's compressed once, not for each visitor (server/respond.ts).
  later(5_000);
  expect(await load(query)).toBe(old);
  later(20_000);
  expect((await load(query)).old).toBe(210);
  down = false;
  later(16_000);
  expect(await load(query)).not.toHaveProperty("old");
});

it("gives a page that asks for now no list from a minute ago, and leaves our server's as it is", async () => {
  let asked = 0;
  setUpstreamTransport(async () => (asked++, { features: [] }));
  const point = "lat=36&lon=-98";
  await load(point);
  later(30_000);
  // On the server the words change nothing.
  await load(`${point}&now=1`);
  expect(asked).toBe(1);
  vi.stubGlobal("window", {});
  try {
    await load(point);
    expect(asked).toBe(1);
    await load(`${point}&now=1`);
    expect(asked).toBe(2);
    // Everything else on the page has that newer one too.
    await load(point);
    expect(asked).toBe(2);
  } finally {
    vi.unstubAllGlobals();
  }
});
