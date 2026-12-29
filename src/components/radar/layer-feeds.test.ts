import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import type { GridPlan } from "@/lib/model-fields/grid";
import { DEFAULT_RADAR, useAppStore, type RadarSettings } from "@/store/app-store";
import { LayerFeeds } from "./layer-feeds";
// Their files otherwise come with the switch.
import "./few-parts";
import "./model-field-parts";
import { useRadarData, type RadarData } from "./use-radar-data";

const HOUR = 3_600_000;
const NOW = Date.parse("2026-05-12T21:10:00Z");
const asked = vi.hoisted(() => ({ grids: 0, outlook: "ready" as "ready" | "down" }));
vi.mock("@/lib/model-fields/grid", async (real) => ({
  ...(await real<object>()),
  fetchModelGrid: async (plan: GridPlan) => (asked.grids++, { ...plan, times: [0, 1, 2, 3].map((h) => Date.parse("2026-05-12T21:00:00Z") + h * 3_600_000), values: {} }),
}));
vi.mock("@/lib/auto-outlook/check", () => ({ readAutoOutlook: (answer: object) => answer }));
vi.mock("@/lib/api/http", async (real) => ({
  ...(await real<object>()),
  getJson: async (url: string) => {
    if (url === "/api/auto-outlook" && asked.outlook === "ready") return { leftMs: HOUR, areas: [{ id: "one" }] };
    throw new Error(url);
  },
}));

beforeEach(() => void vi.useFakeTimers({ now: NOW }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  asked.grids = 0;
});

async function radar() {
  const page = barePage();
  const root = createRoot(page as unknown as Element);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let d!: RadarData;
  let drawn = 0;
  const Page = () => {
    drawn++;
    d = useRadarData({ map: null, chasersOpen: false });
    return createElement(LayerFeeds, { data: d });
  };
  const set = async (radar: Partial<RadarSettings>, ms = 2_000) => {
    await act(async () => useAppStore.setState({ hydrated: true, radar: { ...DEFAULT_RADAR, ...radar } }));
    await act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  };
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(Page))));
  await act(async () => d.setBbox({ west: -99, east: -96, south: 34, north: 37 }));
  /** However long the late files take. */
  const until = (there: () => boolean) => act(async () => {
    for (let k = 0; k < 400 && !there(); k++) await vi.advanceTimersByTimeAsync(25);
  });
  return { set, until, d: () => d, drawn: () => drawn, end: () => act(async () => root.unmount()) };
}

it("the model's map is got once it's on, plays, and keeps the hour somebody picked when it's off for a while", async () => {
  const page = await radar();
  await page.set({});
  expect(page.d().model).toMatchObject({ on: false, grid: null });
  expect(asked.grids).toBe(0);
  await page.set({ modelField: "wind" });
  await page.until(() => page.d().model.times.length > 0);
  expect(page.d().model).toMatchObject({ on: true, index: 0, isFetching: false, error: null });
  expect(page.d().model.times).toHaveLength(4);
  const before = page.drawn();
  await page.set({ modelField: "wind" }, 5_000);
  // What it tells the page draws the page, which must not make it tell again.
  expect(page.drawn() - before).toBeLessThan(5);
  await act(async () => page.d().model.setIndex(2));
  expect(page.d().model.index).toBe(2);
  await page.set({});
  expect(page.d().model).toMatchObject({ on: false, grid: null });
  await page.set({ modelField: "cape" });
  await page.until(() => !!page.d().model.grid);
  expect(page.d().model.index).toBe(2);
  await act(async () => page.d().model.togglePlay());
  await act(async () => void (await vi.advanceTimersByTimeAsync(750)));
  expect(page.d().model).toMatchObject({ playing: true, index: 3 });
  await page.end();
});

it("the automatic outlook is loading until something is known, never empty, and off as soon as its switch is", async () => {
  const page = await radar();
  await page.set({});
  expect(page.d().autoOutlook.status).toBe("off");
  await act(async () => useAppStore.setState({ radar: { ...DEFAULT_RADAR, showAutoOutlook: true } }));
  expect(page.d().autoOutlook.status).toBe("loading");
  await page.until(() => page.d().autoOutlook.status !== "loading");
  expect(page.d().autoOutlook).toMatchObject({ status: "ready", areas: [{ id: "one" }] });
  await act(async () => useAppStore.setState({ radar: DEFAULT_RADAR }));
  expect(page.d().autoOutlook).toMatchObject({ status: "off", areas: [] });
  await page.end();
});

it("an automatic outlook that can't be had is unavailable", async () => {
  asked.outlook = "down";
  const page = await radar();
  await page.set({ showAutoOutlook: true });
  await page.until(() => page.d().autoOutlook.status !== "loading");
  expect(page.d().autoOutlook.status).toBe("unavailable");
  await page.end();
});
