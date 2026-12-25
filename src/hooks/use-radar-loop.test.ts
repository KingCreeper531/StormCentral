import { act, createElement, useEffect } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RadarFrame } from "@/lib/radar/frames";
import type { NowcastMap } from "./use-nowcast";
import { useRadarLoop, type RadarLoop } from "./use-radar-loop";
import { barePage } from "./test-page";

// The loop's clock, with everything around it that's asked for over the network made up here.

const MIN = 60_000;
const NOW = Date.parse("2026-12-23T18:08:00Z");
const world = vi.hoisted(() => ({ now: 0, online: true, renewal: "ok" as "ok" | "failed", times: [] as string[], estimate: { frames: [] as object[], coming: false, gap: null as string | null, without: [] as string[] } }));
vi.mock("./queries", () => {
  const scans = { isLoading: false, isError: false, isSuccess: false, errorUpdateCount: 0, error: null };
  // The same object until something about it changes, as React Query has it.
  const times: Record<string, object> = {};
  const asked = () => ({ data: { times: world.times }, isError: world.renewal === "failed", isSuccess: world.renewal === "ok", errorUpdateCount: world.renewal === "failed" ? 1 : 0, refetch: () => {} });
  return { useRadarScans: () => scans, useIntlTimes: () => [], useNoaaTimes: () => (times[world.renewal] ??= asked()) };
});
vi.mock("./use-nowcast", () => ({ useNowcast: () => world.estimate, viewOf: () => ({ bounds: [0, 0, 1, 1], zoom: 6 }) }));
vi.mock("./use-mosaic-areas", () => {
  const [areas, beside] = [{ area: "conus", seen: true, others: [], abroad: [], lower48: true, canada: false }, { beside: [], missing: [] }];
  return { useMosaicAreas: () => areas, useBeside: () => beside };
});
vi.mock("./use-now", () => ({ useNow: () => world.now }));
vi.mock("./use-online", () => ({ useOnline: () => world.online }));
vi.mock("@/lib/radar/noaa", async (real) => ({ ...(await real<object>()), noaaTilesUsable: async () => true }));

const MAP = { on: () => {}, off: () => {}, getBounds: () => ({}), getZoom: () => 6 } as unknown as NowcastMap;
let root: Root;
let loop: RadarLoop;
const on = (l: RadarLoop) => void (loop = l);
function Loop() {
  const l = useRadarLoop({ site: null, product: "N0Q", frameCount: 6, speed: 1, crossfade: true, futureHours: 6, nowcast: { map: MAP, enabled: true } });
  useEffect(() => on(l));
  return null;
}
const draw = () => act(async () => root.render(createElement(Loop)));
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
/** The frame on screen, and which of them have their pictures. */
const at = () => loop.drawn.frames[loop.drawn.index]!;
const status = (ready: (f: RadarFrame, i: number) => boolean) =>
  act(async () => {
    const list = loop.drawn.frames.map(ready);
    loop.onStatus({ ready: list, failed: list.map(() => false), loaded: list.filter(Boolean).length, total: list.length, pictures: true });
  });
const estimate = () => Array.from({ length: 6 }, (_, i) => ({ id: `nowcast-${i}`, time: NOW + (i + 1) * 10 * MIN, tileUrl: "", maxzoom: 9, forecast: true, nowcast: true, leadMinutes: (i + 1) * 10, image: { url: `blob:${i}`, coordinates: [] } }));

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW });
  Object.assign(world, { now: 0, renewal: "ok", online: true });
  world.times = Array.from({ length: 6 }, (_, i) => new Date(NOW - (5 - i) * 6 * MIN).toISOString());
  world.estimate = { ...world.estimate, frames: [], coming: true, gap: null };
  const el = barePage();
  const { createRoot } = await import("react-dom/client");
  root = createRoot(el);
  await draw();
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("starts as soon as a second scan is in, whatever else comes in meanwhile", async () => {
  expect(loop.drawn.frames.filter((f) => !f.forecast)).toHaveLength(6);
  await status((_, i) => i === 5);
  await pass(5_000);
  expect(loop.drawn.index).toBe(5);
  // The estimate arrives together with the scan before: a longer list is no reason to wait anew.
  world.estimate = { ...world.estimate, frames: estimate(), coming: false };
  await draw();
  await status((_, i) => i === 5 || i === 4);
  await pass(120);
  expect(loop.drawn.index).toBe(4);
});

it("starts over while our estimate is worked out for where the map has gone, and doesn't skip an hour", async () => {
  const model = (f: RadarFrame) => !!f.forecast && !f.nowcast;
  expect(loop.drawn.frames.some(model)).toBe(true);
  // On opening there's none yet.
  await status(() => true);
  const seen: string[] = [];
  for (let i = 0; i < 40; i++) {
    await pass(100);
    seen.push(model(at()) ? "model" : at().nowcast ? "estimate" : "scan");
  }
  expect(new Set(seen)).toEqual(new Set(["scan"]));

  // It's here and plays, up to the model.
  world.estimate = { ...world.estimate, frames: estimate(), coming: false };
  await draw();
  await status(() => true);
  while (!at().nowcast) await pass(50);
  // The map moves away from its pictures: the loop is back at the newest scan, and they aren't ready.
  await status((f) => !f.nowcast);
  const next: string[] = [];
  for (let i = 0; i < 40; i++) {
    await pass(100);
    next.push(model(at()) ? "model" : at().nowcast ? "estimate" : "scan");
  }
  expect(next.slice(5)).not.toContain("model");
  // Made anew: on to the model by way of it.
  await status(() => true);
  while (!model(at())) await pass(50);
  expect(at().time).toBeGreaterThan(NOW + 60 * MIN);
});

it("shows the newest scan when it's paused on an estimate that is taken away", async () => {
  world.estimate = { ...world.estimate, frames: estimate(), coming: false };
  await draw();
  await status(() => true);
  await act(async () => loop.setIndex(8));
  expect(at().forecast).toBe(true);
  world.estimate = { ...world.estimate, frames: [], coming: true };
  await draw();
  expect(at().time).toBe(NOW);
  expect(at().forecast).toBeFalsy();
});

it("keeps the scans it knows of when their list can't be renewed, until the newest is 15 minutes old: NOAA still has the pictures", async () => {
  Object.assign(world, { now: NOW + 14 * MIN, renewal: "failed" });
  await draw();
  expect(loop.source).toBe("noaa");
  expect(loop.drawn.frames.filter((f) => !f.forecast).at(-1)!.time).toBe(NOW);
  world.now = NOW + 16 * MIN;
  await draw();
  expect(loop.source).toBe("iem");
});

it("calls the next hour dry only by a recent scan, not by one from before the device slept", async () => {
  const says = async (gap: string, minutes: number) => {
    world.now = NOW + minutes * MIN;
    world.estimate = { ...world.estimate, frames: [], coming: false, gap };
    await draw();
    return loop.gap;
  };
  await status(() => true);
  expect([await says("dry", 19), await says("few", 19)]).toEqual(["dry", "few"]);
  expect([await says("dry", 180), await says("few", 180), await says("none", 180)]).toEqual(["failed", "failed", "none"]);
});

it("takes an estimate of rain away with its scan's age: its times are over", async () => {
  world.estimate = { ...world.estimate, frames: estimate(), coming: false };
  world.now = NOW + 19 * MIN;
  await draw();
  await status(() => true);
  expect(loop.frames.some((f) => f.nowcast)).toBe(true);
  expect(loop.gap).toBeNull();
  world.now = NOW + 21 * MIN;
  await draw();
  expect(loop.frames.some((f) => f.nowcast)).toBe(false);
  expect(loop.gap).toBe("failed");
});

it("after two hours asleep the model's hours start from now, by their own clock, not behind the old scan", async () => {
  const model = () => loop.frames.filter((f) => f.forecast && !f.nowcast);
  world.estimate = { ...world.estimate, coming: false, gap: "dry" };
  await status(() => true);
  world.now = NOW + 2 * MIN;
  await draw();
  expect(model()[0]!.time).toBe(Date.parse("2026-12-23T18:30:00Z"));
  // Woken at 20:08, the last scan is still the one from 18:08.
  world.now = NOW + 120 * MIN;
  await draw();
  const [first, last] = [model()[0]!, model().at(-1)!];
  expect([first.time, last.time]).toEqual([Date.parse("2026-12-23T20:30:00Z"), Date.parse("2026-12-24T02:00:00Z")]);
  // The newest run there is by now, two and a half hours in.
  expect(first.tileUrl).toContain("F0150-202612231800");
  // The same frames a minute later: nothing is loaded anew.
  const before = loop.drawn.frames;
  world.now += MIN;
  await draw();
  expect(loop.drawn.frames).toBe(before);
});

it("without a connection the model's loaded hours stay, without those that are over, and no newer run is offered", async () => {
  const model = () => loop.frames.filter((f) => f.forecast && !f.nowcast);
  world.estimate = { ...world.estimate, coming: false, gap: "dry" };
  world.now = NOW + 2 * MIN;
  await draw();
  await status(() => true);
  const loaded = model().map((f) => f.id);
  world.online = false;
  world.now = NOW + 120 * MIN;
  await draw();
  await status((f) => loaded.includes(f.id) || !f.forecast);
  expect(model().length).toBeGreaterThan(5);
  expect(model().every((f) => loaded.includes(f.id) && f.time > NOW + 105 * MIN)).toBe(true);
  // Back online it's the newest run again.
  world.online = true;
  await draw();
  expect(model().some((f) => loaded.includes(f.id))).toBe(false);
});
