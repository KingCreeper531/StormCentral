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
vi.mock("./use-airports-now", () => ({ airportsNow: () => ({ queryKey: ["airports"], queryFn: () => Promise.resolve({ airports }) }) }));
vi.mock("./queries", async (original) => {
  const real = await original<typeof import("./queries")>();
  return { ...real, useForecast: () => (forecast ? { data: forecast, isLoading: false } : real.useForecast()) };
});
vi.mock("@/lib/radar/nowcast-client", () => ({ nowcastSupported: () => true, runReading: () => (read ? Promise.resolve(read) : new Promise(() => {})) }));

/** What the picture says, or null while it's still being read. */
let read: object | null = null;
let airports: object[] = [];
/** The forecast, or null while it's still being asked for. */
let forecast: object | null = null;
afterEach(() => {
  [read, airports, forecast] = [null, [], null];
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

it("in Canada an airport across the border doesn't say by its own air that its snow is this place's", async () => {
  const now = Date.parse("2026-12-25T14:00:00Z");
  // It comes late: under a made-up clock it wouldn't be there in time.
  await import("./word-near");
  read = { here: 2, coming: null, nearest: null, over: null, strongIn: null, heavierIn: null };
  airports = [{ id: "KDET", town: "Detroit", lat: 42.41, lon: -83.01, elevM: 190, at: now - 9 * 60_000, falls: "-SN", tempC: 0 }];
  const said = async (lat: number, lon: number, timezone: string, temp: number, station?: object) => {
    vi.useFakeTimers({ now });
    forecast = { source: "open-meteo", timezone, elevation: 190, current: { temp, code: 61, time: now / 1000 - 60 }, hourly: { time: [], code: [], precip: [], temp: [] }, minutely15: null };
    const root = createRoot(barePage());
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    useAppStore.setState({ location: { ...DEFAULT_LOCATION, lat, lon, source: "search" }, hydrated: true });
    const client = new QueryClient();
    if (station) client.setQueryData(["aviation", "canada", lat, lon], { what: "Freezing rain", code: 66, name: "Windsor Airport", lat: 42.28, lon: -82.96, km: 7, at: now - 10 * 60_000, tempC: -0.5, ...station });
    const frames = [16, 1].map((ago) => ({ id: `scan-${ago}`, time: now - ago * 60_000, tileUrl: "https://noaa.test/{bbox-epsg-3857}", maxzoom: 7 }));
    const loop = { source: "noaa", area: "conus", frames, liveCount: 2, ready: [true, true], unavailable: null, offline: false } as unknown as RadarLoop;
    let words: ReadingSaid | null = null;
    const Page = () => ((words = useRadarReading(loop, false)), null);
    await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(Page))));
    await act(async () => void (await vi.advanceTimersByTimeAsync(5_000)));
    await act(async () => root.unmount());
    client.clear();
    vi.useRealTimers();
    return (words as ReadingSaid | null)?.text;
  };
  const [detroit, windsor] = [[42.35, -83.05, "America/Detroit"], [42.31, -83.04, "America/Toronto"]] as const;
  expect(await said(...detroit, 3.3)).toMatch(/snow here now/i);
  expect(await said(...windsor, 3.3)).toMatch(/^[^.]*rain here now/i);
  expect(await said(...windsor, 3.3)).not.toMatch(/snow here now/i);
  // Cold enough by the forecast it's snow on both sides.
  expect(await said(...windsor, -2)).toMatch(/snow here now/i);
  // Freezing rain at Canada's own station is told beside the picture, by the station's air, and first. Only snow and rain of it aren't.
  for (const temp of [0.4, 1.5, 2.5]) expect(await said(...windsor, temp, {}), `${temp}`).toMatch(/^The airport at Windsor, [^.]* reports freezing rain\./);
  // As an American airport's it's quoted whatever the heat here and there.
  expect(await said(...windsor, 2.5, { tempC: 2 })).toMatch(/^The airport at Windsor, [^.]* reports freezing rain\./);
  expect(await said(...windsor, 2.5, { code: 71, what: "Light snow" })).toMatch(/^[^.]*rain here now/i);
  expect(await said(...detroit, 3.3, {})).not.toMatch(/freezing/i);
});
