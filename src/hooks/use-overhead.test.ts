import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Reading } from "@/components/radar/radar-reading";
import { useDoubt } from "@/components/daily/stage";
import type { ReadingSaid, Weather } from "@/lib/radar/reading-words";
import { useAppStore } from "@/store/app-store";
import { barePage } from "./test-page";
import type { OpeningModel } from "./use-opening";
import { lookAtStorms, setOverhead, useCame } from "./use-overhead";

const said = vi.hoisted(() => ({ now: null as ReadingSaid | null }));
vi.mock("./use-radar-reading", () => ({ useRadarReading: () => said.now }));
vi.mock("@/components/radar/loop-context", () => ({ useLoop: () => ({ loop: {} }) }));

const MIN = 60_000;
const NOW = Date.parse("2026-12-24T20:00:00Z");
const HERE = useAppStore.getState().location;
const AWAY = { ...HERE, lat: HERE.lat + 1 };
const NO_STORM = { place: HERE, say: { now: NOW }, tracks: [], opening: { warning: null, storm: null, alerts: [] } } as unknown as OpeningModel;

beforeEach(() => void vi.useFakeTimers({ now: NOW }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  lookAtStorms(HERE, [], 0, true);
  setOverhead(HERE, 0);
});

/** Daily at these minutes after `NOW`, with the storms the tracking has then: until how many minutes after `NOW` nothing dry is said, or null. */
function daily() {
  const root = createRoot(barePage());
  let until: number | null = null;
  const Page = ({ m }: { m: OpeningModel }) => ((until = useDoubt(m)), null);
  const at = async (minutes: number, storms: { at: number; from?: string }[], place = HERE, trackStatus = "ready") => {
    const tracks = storms.map((s) => ({ from: "arriving", ...s, at: NOW + s.at * MIN }));
    const m = { place, trackStatus, say: { now: NOW + minutes * MIN }, tracks, opening: { warning: null, storm: null, alerts: [] } } as unknown as OpeningModel;
    await act(async () => root.render(createElement(Page, { m })));
    return until === null ? null : (until - NOW) / MIN;
  };
  return { at, close: () => act(async () => root.unmount()) };
}

it("a storm that has arrived counts for an hour after it left the tracking", async () => {
  const { at, close } = daily();
  expect(await at(0, [{ at: 24 }])).toBe(84);
  expect(await at(23, [{ at: 24 }])).toBe(84);
  expect(await at(26, [])).toBe(84);
  expect(await at(30, [], AWAY)).toBeNull();
  expect(await at(83, [])).toBe(84);
  expect(await at(85, [])).toBeNull();
  await close();
});

it("one that arrived while the phone was asleep counts too, but not for another place", async () => {
  const { at, close } = daily();
  await at(0, [{ at: 16 }]);
  await at(13, [{ at: 16 }]);
  expect(await at(20, [], AWAY)).toBeNull();
  await close();
  const again = daily();
  await again.at(0, [{ at: 16 }]);
  await again.at(13, [{ at: 16 }]);
  expect(await again.at(20, [])).toBe(76);
  expect(await again.at(77, [])).toBeNull();
  await again.close();
});

it("one that arrived while somebody was on Radar counts too, unless Radar read that nothing falls", async () => {
  for (const [dry, until] of [[false, 76], [true, null]] as const) {
    const before = daily();
    await before.at(0, [{ at: 16 }]);
    await before.close();
    vi.setSystemTime(NOW + 18 * MIN);
    if (dry) setOverhead(HERE, 0);
    const after = daily();
    expect(await after.at(20, [])).toBe(until);
    await after.close();
    vi.setSystemTime(NOW);
    setOverhead(HERE, 0);
  }
});

it("a look without an answer doesn't say that the storm has turned away, nor does a dry reading before its time", async () => {
  const { at, close } = daily();
  await at(0, [{ at: 40 }]);
  expect(await at(25, [], HERE, "failed")).toBeNull();
  await act(async () => setOverhead(HERE, 0));
  expect(await at(41, [], HERE, "failed")).toBe(100);
  await close();
  await act(async () => setOverhead(HERE, 0));
  const again = daily();
  await again.at(0, [{ at: 40 }]);
  await again.at(25, []);
  expect(await again.at(41, [], HERE, "failed")).toBeNull();
  await again.close();
});

it("a rain reading doesn't shorten the hour; one that nothing falls ends it", async () => {
  const { at, close } = daily();
  await at(0, [{ at: 0 }]);
  await act(async () => setOverhead(HERE, NOW + 20 * MIN));
  expect(await at(5, [])).toBe(60);
  await act(async () => setOverhead(HERE, 0));
  expect(await at(6, [])).toBeNull();
  await close();
});

it("one that turned away or only passed by doesn't", async () => {
  const { at, close } = daily();
  expect(await at(0, [{ at: 24 }])).toBe(84);
  expect(await at(10, [])).toBeNull();
  expect(await at(20, [{ at: 21, from: "passing" }])).toBe(81);
  expect(await at(23, [])).toBeNull();
  await close();
});

it("goes by what Radar has just read over the place, until it reads that nothing falls or 15 minutes have gone", async () => {
  const read = async (weather: Weather) => {
    said.now = { text: weather, meaning: weather, weather };
    const root = createRoot(barePage());
    await act(async () => root.render(createElement(Reading, { archived: false, warned: false, model: NO_STORM })));
    await act(async () => root.unmount());
    const page = daily();
    const [soon, later] = [await page.at(1, []), await page.at(16, [])];
    await page.close();
    return [soon, later];
  };
  for (const weather of ["rain", "snow", "mix", "storm"] as const) expect(await read(weather), weather).toEqual([15, null]);
  for (const weather of ["dry", "soon", "ice", "unknown"] as const) {
    setOverhead(HERE, 0);
    expect(await read(weather), weather).toEqual([null, null]);
  }
  await read("rain");
  expect(await read("dry")).toEqual([null, null]);
});

it("a page loaded anew remembers what was here, and what was on its way, for an hour", async () => {
  const kept = new Map<string, string>();
  const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  /** The app as it starts: its modules have nothing in them yet. */
  const start = async () => {
    vi.resetModules();
    vi.stubGlobal("localStorage", storage);
    return await import("./use-overhead");
  };
  const until = async (o: typeof import("./use-overhead"), minutes: number, place = HERE) => {
    vi.setSystemTime(NOW + minutes * MIN);
    o.lookAtStorms(place, [], NOW + minutes * MIN, true);
    return kept.size ? ((JSON.parse([...kept.values()][0]!) as { until: number }).until - NOW) / MIN : null;
  };
  const first = await start();
  first.lookAtStorms(HERE, [NOW + 16 * MIN], NOW, true);
  // Loaded anew after it arrived, and once more within the hour.
  expect(await until(await start(), 20)).toBe(76);
  expect(await until(await start(), 60)).toBe(76);
  // Then nothing is left of it on the device.
  expect(await until(await start(), 77)).toBeNull();
  // A look at another place in between doesn't clear it, nor does the other place get it.
  (await start()).lookAtStorms(HERE, [NOW + 80 * MIN], NOW + 79 * MIN, true);
  expect(await until(await start(), 85, AWAY)).toBe(140);
  kept.set("stormcentral:overhead", "{");
  expect(await until(await start(), 90)).toBeNull();
});

it("says when a storm got here, until it's dry again, and not of one that turned away or at another place", async () => {
  const root = createRoot(barePage());
  let came = 0;
  const Page = ({ place }: { place: typeof HERE }) => ((came = useCame(place)), null);
  const look = async (place = HERE) => {
    await act(async () => root.render(createElement(Page, { place })));
    return came && (came - NOW) / MIN;
  };
  lookAtStorms(HERE, [NOW + 16 * MIN], NOW, true);
  expect(await look()).toBe(0);
  vi.setSystemTime(NOW + 20 * MIN);
  lookAtStorms(HERE, [], NOW + 20 * MIN, true);
  expect(await look()).toBe(16);
  expect(await look(AWAY)).toBe(0);
  // Radar reads rain here: that says nothing else of when it came. Then it's dry.
  setOverhead(HERE, NOW + 90 * MIN);
  expect(await look()).toBe(16);
  setOverhead(HERE, 0);
  expect(await look()).toBe(0);
  lookAtStorms(HERE, [NOW + 60 * MIN], NOW + 20 * MIN, true);
  lookAtStorms(HERE, [], NOW + 30 * MIN, true);
  expect(await look()).toBe(0);
  await act(async () => root.unmount());
});
