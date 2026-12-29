import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllGlobals());

it("the map and the place, asked at the same moment by an app whose own server has none, both end at our website", async () => {
  const asked: string[] = [];
  vi.stubGlobal("window", { location: { origin: "http://127.0.0.1:4000" } });
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    // The map's answer comes first, the place's after it.
    await new Promise((r) => setTimeout(r, url.includes("lat") ? 20 : 5));
    return Response.json(url.startsWith("https://") ? { sources: [], warnings: [], ours: true } : { off: true, sources: [] });
  });
  const { ask } = await import("./use-world-warnings");
  const signal = new AbortController().signal;
  const got = await Promise.all([ask("", signal), ask("?lat=1&lon=2", signal)]);
  expect(got).toEqual(Array(2).fill({ sources: [], warnings: [], ours: true }));
  expect(asked.filter((u) => u.startsWith("https://"))).toHaveLength(2);
});

it("a list that isn't there yet is asked for again soon, not in two minutes", async () => {
  const { askAgain } = await import("./use-world-warnings");
  const with_ = (...is: string[]) => askAgain({ sources: is.map((x) => ({ tells: { is: x } })) });
  expect([with_("whole", "silent"), with_("whole", "old"), askAgain(undefined), with_("silent", "looking")]).toEqual([31_000, 120_000, 31_000, 8_000]);
});

it("an answer of a form it doesn't know is none, whoever sends it, and never one to read on", async () => {
  vi.stubGlobal("window", { location: { origin: "https://example.com" } });
  const { ask } = await import("./use-world-warnings");
  const signal = new AbortController().signal;
  const source = { id: "de", countries: ["DE"], tells: { is: "whole", asOf: 1 } };
  const warning = { id: "de:1", source: "de", names: {} };
  const said = (answer: unknown, query = "") => {
    vi.stubGlobal("fetch", async () => Response.json(answer));
    return ask(query, signal);
  };
  for (const bad of [{}, { sources: null }, [], null, { sources: [{}] }, { sources: [null] }, { sources: [{ ...source, tells: null }] }, { sources: [{ ...source, countries: null }] }, { sources: [source] }, { sources: [{ ...source, warnings: {} }] }, { sources: [{ ...source, warnings: [{ id: "de:1" }] }] }])
    await expect(said(bad), JSON.stringify(bad)).rejects.toThrow("not an answer this app knows");
  for (const bad of [{ sources: [source] }, { sources: [source], warnings: [null] }]) await expect(said(bad, "?lat=1&lon=2"), JSON.stringify(bad)).rejects.toThrow("not an answer this app knows");
  const place = { sources: [source], warnings: [warning] };
  await expect(said(place, "?lat=1&lon=2")).resolves.toEqual(place);
  for (const good of [{ sources: [] }, { sources: [{ ...source, warnings: [warning], later: 1 }], more: true }]) await expect(said(good)).resolves.toEqual(good);
});
