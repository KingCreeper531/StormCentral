import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { ReadingSaid } from "@/lib/radar/reading-words";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
import { barePage } from "./test-page";
import type { RadarLoop } from "./use-radar-loop";
import { useRadarReading } from "./use-radar-reading";

// They are waited for as well, and have answered.
vi.mock("./use-airports-now", () => ({ airportsNow: () => ({ queryKey: ["airports"], queryFn: () => Promise.resolve({ airports: [] }) }) }));
vi.mock("@/lib/radar/nowcast-client", () => ({ nowcastSupported: () => true, runReading: () => (read ? Promise.resolve(read) : new Promise(() => {})) }));

/** What the picture says, or null while it's still being read. */
let read: object | null = null;
afterEach(() => {
  read = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Whether the sentence about the picture still waits, this long after the page opened, while no answer comes from anywhere. */
async function waits(place: object, ms: number) {
  vi.useFakeTimers({ now: Date.parse("2026-12-25T14:00:00Z") });
  const root = createRoot(barePage());
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  useAppStore.setState({ location: { ...DEFAULT_LOCATION, ...place, source: "search" }, hydrated: true });
  const client = new QueryClient();
  let said: ReadingSaid | null = null;
  const loop = { source: "noaa", frames: [], liveCount: 0, unavailable: "failed" } as unknown as RadarLoop;
  const Page = () => ((said = useRadarReading(loop, false)), null);
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(Page))));
  await act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  await act(async () => root.unmount());
  client.clear();
  return !!(said as ReadingSaid | null)?.waiting;
}

it("isn't told by another zone's clock in the first seconds, and doesn't wait long for the place's", async () => {
  // Where it lies tells its zone.
  expect(await waits({}, 500)).toBe(false);
  const pierre = { lat: 44.37, lon: -100.35, name: "Pierre, SD" };
  expect(await waits(pierre, 500)).toBe(true);
  expect(await waits(pierre, 4_500)).toBe(false);
});

it("doesn't say what falls now from a picture that's six minutes old once there's no connection for a newer one", async () => {
  const now = Date.parse("2026-12-25T14:00:00Z");
  read = { here: { kind: "rain", dbz: 35 }, coming: null, nearest: null, over: null, strongIn: null, heavierIn: null };
  const said = async (min: number, offline: boolean, unavailable: RadarLoop["unavailable"] = null) => {
    vi.useFakeTimers({ now });
    const root = createRoot(barePage());
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    useAppStore.setState({ location: { ...DEFAULT_LOCATION, source: "search" }, hydrated: true });
    const client = new QueryClient();
    const frames = [15 + min, min].map((ago) => ({ id: `scan-${ago}`, time: now - ago * 60_000, tileUrl: "https://noaa.test/{bbox-epsg-3857}", maxzoom: 7 }));
    const loop = { source: "noaa", area: "conus", frames, liveCount: 2, ready: [true, true], unavailable, offline } as unknown as RadarLoop;
    let words: ReadingSaid | null = null;
    const Page = () => ((words = useRadarReading(loop, false)), null);
    await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(Page))));
    await act(async () => void (await vi.advanceTimersByTimeAsync(5_000)));
    await act(async () => root.unmount());
    client.clear();
    vi.useRealTimers();
    return (words as ReadingSaid | null)?.meaning;
  };
  expect([await said(5, true), await said(8, true), await said(8, false), await said(21, false)].map((m) => m === "old")).toEqual([false, true, false, true]);
  // Without a map the loop has no pictures to call the last ones there were.
  expect([await said(5, false, "offline"), await said(8, false, "offline")].map((m) => m === "old")).toEqual([false, true]);
});
