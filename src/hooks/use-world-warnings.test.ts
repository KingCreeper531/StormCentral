import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllGlobals());

it("the map and the place, asked at the same moment by an app whose own server has none, both end at our website", async () => {
  const asked: string[] = [];
  vi.stubGlobal("window", { location: { origin: "http://127.0.0.1:4000" } });
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    // The map's answer comes first, the place's after it.
    await new Promise((r) => setTimeout(r, url.includes("lat") ? 20 : 5));
    return Response.json(url.startsWith("https://") ? { sources: ["ours"] } : { off: true, sources: [] });
  });
  const { ask } = await import("./use-world-warnings");
  const signal = new AbortController().signal;
  const got = await Promise.all([ask("", signal), ask("?lat=1&lon=2", signal)]);
  expect(got).toEqual([{ sources: ["ours"] }, { sources: ["ours"] }]);
  expect(asked.filter((u) => u.startsWith("https://"))).toHaveLength(2);
});

it("a list that isn't there yet is asked for again soon, not in two minutes", async () => {
  const { askAgain } = await import("./use-world-warnings");
  const with_ = (...is: string[]) => askAgain({ sources: is.map((x) => ({ tells: { is: x } })) });
  expect([with_("whole", "silent"), with_("whole", "old"), askAgain(undefined)]).toEqual([31_000, 120_000, 120_000]);
});
