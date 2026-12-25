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
vi.mock("@/lib/radar/nowcast-client", () => ({ nowcastSupported: () => true, runReading: () => new Promise(() => {}) }));

afterEach(() => {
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
