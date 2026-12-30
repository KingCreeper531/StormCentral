import { act, createElement, useEffect } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loopTo } from "@/components/radar/export-loop-dialog";
import type { RadarFrame } from "@/lib/radar/frames";
import type { PlaysTo } from "@/lib/radar/playback";
import type { NowcastMap } from "./use-nowcast";
import { useRadarLoop, type RadarLoop } from "./use-radar-loop";
import { barePage } from "./test-page";

// The loop's clock, with everything around it that's asked for over the network made up here.

const MIN = 60_000;
const NOW = Date.parse("2026-12-23T18:08:00Z");
const world = vi.hoisted(() => ({ draws: true, now: 0, renewal: "ok" as "ok" | "failed" | "never", online: true, noaa: true, iem: true, weak: false, later: false, times: [] as string[], run: "newest" as "newest" | number | null | undefined, asked: null as number | null, estimate: { frames: [] as object[], coming: false, gap: null as string | null, without: [] as string[] } }));
vi.mock("./radar-queries", async () => {
  const { hrrrFrames } = await import("@/lib/radar/hrrr");
  const runs: Record<number, object> = {};
  const run = (init: number | null | undefined) => init && (runs[init] ??= { init, frames: hrrrFrames });
  const scans = { isLoading: false, isError: false, isSuccess: false, errorUpdateCount: 0, error: null };
  // The same object until something about it changes, as React Query has it.
  const times: Record<string, object> = {};
  const asked = () => ({ data: world.renewal === "never" ? undefined : { times: world.times }, isError: world.renewal !== "ok", isSuccess: world.renewal === "ok", errorUpdateCount: world.renewal === "ok" ? 0 : 1, refetch: () => {} });
  return { useHrrrRun: (wanted: number | null) => ((world.asked = wanted), wanted === null ? null : run(world.run === "newest" ? wanted : world.run)), useRadarScans: () => scans, useIntlTimes: () => [], useNoaaTimes: () => (times[world.renewal] ??= asked()) };
});
vi.mock("@/lib/weak-line", () => ({ weakLine: () => world.weak }));
vi.mock("./use-nowcast", () => ({ useNowcast: (...asked: unknown[]) => ((world.later = !!asked[6]), world.estimate), viewOf: () => ({ bounds: [0, 0, 1, 1], zoom: 6 }) }));
vi.mock("./use-mosaic-areas", () => {
  const [areas, beside] = [{ area: "conus", seen: true, others: [], abroad: [], lower48: true, canada: false }, { beside: [], missing: [] }];
  return { useMosaicAreas: () => areas, useBeside: () => beside };
});
vi.mock("@/lib/map/can-draw", () => ({ useCanDraw: () => world.draws }));
vi.mock("./use-now", () => ({ useNow: () => world.now }));
vi.mock("./use-online", () => ({ useOnline: () => world.online }));
vi.mock("@/lib/radar/noaa", async (real) => ({ ...(await real<object>()), noaaTilesUsable: async () => world.noaa }));

vi.mock("@/lib/radar/last-loop", async (real) => ({ ...(await real<object>()), iemThere: async () => world.iem }));

const MAP = { on: () => {}, off: () => {}, getBounds: () => ({}), getZoom: () => 6 } as unknown as NowcastMap;
let root: Root;
let loop: RadarLoop;
/** How many frames there were, in each rendering. */
const shown: number[] = [];
const on = (l: RadarLoop) => void ((loop = l), shown.push(l.drawn.frames.length));
function Loop({ saves = false, playsTo = null }: { saves?: boolean; playsTo?: PlaysTo | null }) {
  const l = useRadarLoop({ saves, playsTo, site: null, product: "N0Q", frameCount: 6, speed: 1, crossfade: true, futureHours: 6, nowcast: { map: MAP, enabled: true } });
  useEffect(() => on(l));
  return null;
}
const draw = async () => {
  await act(async () => root.render(createElement(Loop)));
  // The code for a loop without a connection comes in a file of its own.
  await act(async () => void (await vi.dynamicImportSettled()));
};
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
/** The frame on screen, and which of them have their pictures. */
const at = () => loop.drawn.frames[loop.drawn.index]!;
const status = (ready: (f: RadarFrame, i: number) => boolean) =>
  act(async () => {
    const list = loop.drawn.frames.map(ready);
    loop.onStatus({ ready: list, failed: list.map(() => false), holed: [], pictured: [], loaded: list.filter(Boolean).length, total: list.length, pictures: true });
  });
const estimate = () => Array.from({ length: 6 }, (_, i) => ({ id: `nowcast-${i}`, time: NOW + (i + 1) * 10 * MIN, tileUrl: "", maxzoom: 9, forecast: true, nowcast: true, leadMinutes: (i + 1) * 10, image: { url: `blob:${i}`, coordinates: [] } }));

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW });
  Object.assign(world, { draws: true, now: 0, renewal: "ok", online: true, noaa: true, iem: true, weak: false, run: "newest" });
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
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

it("stands still where the device can't draw a map, whatever is pressed, and still steps", async () => {
  world.draws = false;
  await draw();
  await status(() => true);
  await act(async () => loop.toggle());
  await pass(20_000);
  expect([loop.playing, loop.drawn.index]).toEqual([false, 5]);
  await act(async () => loop.step(-1));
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

it("goes from the past to now while it's told to, and what's ahead only shows when it's picked", async () => {
  const drawn = (to: PlaysTo | null) => act(async () => root.render(createElement(Loop, { playsTo: to })));
  const seen = async () => {
    const all: RadarFrame[] = [];
    for (let i = 0; i < 80; i++) {
      await pass(100);
      all.push(at());
    }
    return all;
  };
  world.estimate = { ...world.estimate, frames: estimate(), coming: false };
  await drawn(null);
  await status(() => true);
  while (!at().forecast) await pass(50);
  // A warning comes while an hour ahead is on the map: back to the scans at once, all of them, round and round.
  await drawn("now");
  await pass(500);
  const during = await seen();
  expect(during.some((f) => f.forecast)).toBe(false);
  expect(new Set(during.map((f) => f.id)).size).toBe(6);
  // Somebody picks an hour ahead: it stays until Play.
  await act(async () => (loop.pause(), loop.setIndex(8)));
  expect((await seen()).every((f) => f.id === "nowcast-2")).toBe(true);
  await act(async () => loop.play());
  await pass(500);
  expect((await seen()).some((f) => f.forecast)).toBe(false);
  // The warning is over.
  await drawn(null);
  expect((await seen()).some((f) => f.forecast)).toBe(true);
});

it("plays through our own next hour, and the model's only when it's picked, where it's told to stay with the storm", async () => {
  const kinds = async () => {
    const all = new Set<string>();
    for (let i = 0; i < 120; i++) {
      await pass(100);
      all.add(at().nowcast ? "ours" : at().forecast ? "model" : "scan");
    }
    return [...all].sort();
  };
  const hour = () => act(async () => root.render(createElement(Loop, { playsTo: "hour" })));
  // Not here yet: the scans alone, without a leap to the model.
  await hour();
  await status(() => true);
  expect(await kinds()).toEqual(["scan"]);
  world.estimate = { ...world.estimate, frames: estimate(), coming: false };
  await hour();
  await status(() => true);
  expect(await kinds()).toEqual(["ours", "scan"]);
  // It rests on now as long as at the hour's end, and three times as long as on any other.
  const stands = async (index: number) => {
    while (loop.drawn.index === index) await pass(10);
    while (loop.drawn.index !== index) await pass(10);
    let ms = 0;
    for (; loop.drawn.index === index; ms += 10) await pass(10);
    return ms;
  };
  const [now, end, other, ahead] = [await stands(5), await stands(11), await stands(3), await stands(8)];
  expect(now).toBeGreaterThan(1_400);
  expect(Math.abs(now - end)).toBeLessThan(50);
  expect(Math.max(other, ahead)).toBeLessThan(500);
  const model = loop.drawn.frames.findIndex((f) => f.forecast && !f.nowcast);
  await act(async () => (loop.pause(), loop.setIndex(model + 1)));
  expect(await kinds()).toEqual(["model"]);
  await act(async () => loop.play());
  await pass(500);
  expect(await kinds()).toEqual(["ours", "scan"]);
});

it("makes a clip of the scans alone while it goes to now", async () => {
  world.estimate = { ...world.estimate, frames: estimate(), coming: false };
  await draw();
  await status((_, i) => i !== 1);
  const clip = loopTo(loop, "now");
  expect([clip.frames.length, clip.ready.length, clip.buffered]).toEqual([6, 6, 5]);
  expect(clip.frames).toEqual(loop.frames.slice(0, 6));
  // With our own next hour, and whole.
  const hour = loopTo(loop, "hour").frames;
  expect([hour.length, hour.at(-1)!.nowcast]).toEqual([12, true]);
  expect(loop.frames.length).toBeGreaterThan(12);
  expect(loopTo(loop, null)).toBe(loop);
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

it("stands on the newest scan where data is saved, and plays with the older ones once somebody asks for that", async () => {
  await act(async () => root.render(null));
  await act(async () => root.render(createElement(Loop, { saves: true })));
  const newest = (f: RadarFrame) => f.time === NOW;
  await status(newest);
  await pass(10_000);
  expect(loop).toMatchObject({ playing: false, newestOnly: true });
  expect(at().time).toBe(NOW);
  // Looking at one older scan doesn't bring them all. The newest stays, under its own time, until that one is in.
  await act(async () => loop.step(-1));
  expect(loop).toMatchObject({ playing: false, newestOnly: true, going: 4, index: 5 });
  await act(async () => loop.step(-1));
  expect(loop).toMatchObject({ going: 3, index: 5 });
  await status((f) => newest(f) || f === loop.drawn.frames[4]);
  expect(loop).toMatchObject({ going: 3, index: 5 });
  // Canada's picture of the same time is still on its way.
  await act(async () => loop.onWait("canada", true));
  await status((f) => newest(f) || f === loop.drawn.frames[3]);
  expect(loop).toMatchObject({ going: 3, index: 5 });
  await act(async () => loop.onWait("canada", false));
  expect(loop).toMatchObject({ playing: false, newestOnly: true, going: -1, index: 3 });
  // Back to one that's in: at once.
  await act(async () => loop.setIndex(5));
  expect(loop).toMatchObject({ going: -1, index: 5 });
  // One that fails doesn't leave an empty map either.
  await act(async () => loop.setIndex(0));
  await act(async () => loop.onStatus({ ready: loop.drawn.frames.map(newest), failed: loop.drawn.frames.map((_, i) => i === 0), holed: [], pictured: [], loaded: 1, total: loop.drawn.frames.length, pictures: true }));
  expect(loop).toMatchObject({ going: 0, lost: { id: loop.drawn.frames[0]!.id }, index: 5 });
  await act(async () => loop.toggle());
  expect(loop).toMatchObject({ playing: true, newestOnly: false, going: -1 });
  await status(() => true);
  const before = loop.drawn.index;
  await pass(1_500);
  expect(loop.drawn.index).not.toBe(before);
  await act(async () => loop.pause());
  expect(loop).toMatchObject({ playing: false, newestOnly: false });
});

/** The network is cut: `says` whether the device knows it, which it mostly doesn't in a dead zone. */
const cut = (says: boolean, minutes = 0, renewal: "failed" | "never" = "failed") => {
  Object.assign(world, { now: NOW + minutes * MIN, renewal, online: !says, noaa: false, iem: false });
};
const reload = async () => {
  await act(async () => root.render(null));
  await draw();
};

it.each([["knows it", true], ["says that it has a connection", false]])("plays on without a connection and tells how old it is, where the device %s", async (_, says) => {
  await status(() => true);
  expect(loop).toMatchObject({ offline: false, old: null });
  cut(says, 14);
  await draw();
  expect(loop).toMatchObject({ offline: true, old: { at: NOW, look: "color" }, playing: true, unavailable: null });
  const seen = new Set<string>();
  for (let i = 0; i < 40; i++) {
    await pass(100);
    seen.add(at().id);
  }
  expect(seen.size).toBeGreaterThan(3);
  // Later than a source is given up while there's a connection.
  world.now = NOW + 40 * MIN;
  await draw();
  expect(loop).toMatchObject({ offline: true, old: { at: NOW, look: "gray" }, source: "noaa" });
  world.now = NOW + 121 * MIN;
  await draw();
  expect(loop).toMatchObject({ frames: [], old: { look: "gone" }, unavailable: "offline" });
});

it.each([["knows it", true], ["says that it has a connection", false]])("is there again after a reload without a connection, with the scans whose pictures were in, where the device %s", async (_, says) => {
  await status((_, i) => i > 1);
  cut(says, 14, "never");
  await reload();
  expect(loop.drawn.frames.map((f) => (NOW - f.time) / MIN)).toEqual([18, 12, 6, 0]);
  expect(loop.drawn.frames.some((f) => f.forecast)).toBe(false);
  await status(() => true);
  expect(loop).toMatchObject({ offline: true, old: { at: NOW } });
  cut(says, 121, "never");
  await reload();
  expect(loop).toMatchObject({ frames: [], unavailable: "offline" });
});

it("asks for its last pictures in the format they were kept in, also where the list of scans still came out of the browser's cache", async () => {
  // Opened right after the connection went: the list isn't a minute old, and NOAA hasn't said what it sends.
  for (const [small, format] of [[true, "image/png8"], [false, "image/png"]] as const) {
    localStorage.setItem("stormcentral:last-loop", JSON.stringify([{ layer: "conus_bref_qcd", small, times: world.times }]));
    cut(true);
    world.renewal = "ok";
    await reload();
    const scans = loop.drawn.frames.filter((f) => !f.forecast);
    expect([...new Set(scans.map((f) => /format=([^&]*)/.exec(f.tileUrl)![1]))]).toEqual([format]);
    expect(scans).toHaveLength(6);
  }
});

it("brings back a long loop too, which is IEM's", async () => {
  localStorage.setItem("stormcentral:last-loop", JSON.stringify([{ layer: "USCOMP-N0Q", product: "N0Q", times: [30, 15, 5].map((m) => new Date(NOW - m * MIN).toISOString()) }]));
  cut(false, 3, "never");
  await reload();
  await status(() => true);
  expect(loop).toMatchObject({ offline: true, source: "iem", old: { at: NOW - 5 * MIN, look: "color" } });
  expect(loop.drawn.frames.map((f) => /ridge::USCOMP-N0Q-\d{12}/.test(f.tileUrl))).toEqual([true, true, true]);
});

it("tells the age of the newest scan that's there, not of one whose pictures never came", async () => {
  await status((_, i) => i < 4);
  cut(true, 5);
  await draw();
  expect(loop.old?.at).toBe(NOW - 12 * MIN);
});

it("doesn't call it a missing connection when only our server is gone, and shows IEM's pictures of now", async () => {
  await status(() => true);
  Object.assign(world, { now: NOW + 16 * MIN, renewal: "failed" });
  await draw();
  expect(loop).toMatchObject({ offline: false, old: null, source: "iem" });
});

it("goes on without a gap when the connection is back", async () => {
  await status(() => true);
  cut(false, 3);
  await draw();
  await pass(100);
  expect(loop.offline).toBe(true);
  Object.assign(world, { renewal: "ok", noaa: true, iem: true });
  shown.length = 0;
  await draw();
  await pass(100);
  expect(loop).toMatchObject({ offline: false, old: null, source: "noaa" });
  expect(Math.min(...shown)).toBeGreaterThan(5);
});

it("is the radar of now again as soon as the list comes", async () => {
  await status(() => true);
  cut(false, 30, "never");
  await reload();
  expect(loop.old?.look).toBe("gray");
  Object.assign(world, { renewal: "ok", noaa: true, iem: true, times: [...world.times, new Date(NOW + 30 * MIN).toISOString()] });
  vi.resetModules();
  await draw();
  await status(() => true);
  expect(loop).toMatchObject({ offline: false, old: null });
});

it("leaves a weak line to the scan on screen: our estimate's pictures come after it, also where the map has gone since", async () => {
  await status(() => false);
  expect(world.later).toBe(false);
  world.weak = true;
  await reload();
  await status(() => false);
  expect([world.later, loop.busy]).toEqual([true, true]);
  await status((_, i) => i === 5);
  expect([world.later, loop.busy]).toEqual([false, false]);
  await status(() => false);
  expect(world.later).toBe(true);
});

it("waits for no picture on a weak line where none can come: without a map the words are all there is", async () => {
  world.draws = false;
  world.weak = true;
  await reload();
  await pass(5_000);
  expect(loop.busy).toBe(false);
});

it("takes the model's frames from the run that's there, each at its own time, and says when there's none", async () => {
  const model = () => loop.drawn.frames.filter((f) => f.forecast && !f.nowcast);
  const times = model().map((f) => f.time);
  expect(times).toHaveLength(10);
  expect(loop.noModel).toBeNull();
  expect(new Date(world.asked!).toISOString()).toBe("2026-12-23T16:00:00.000Z");
  // Iowa is late: the run of two hours before.
  world.run = Date.parse("2026-12-23T14:00:00Z");
  await draw();
  expect(model().map((f) => f.time)).toEqual(times);
  expect(model().every((f) => f.tileUrl.includes("-202612231400/"))).toBe(true);
  // Not known yet, and none at all: no frames that would pass for a dry map.
  world.run = undefined;
  await draw();
  await status(() => true);
  expect([model().length, loop.noModel]).toEqual([0, "coming"]);
  world.run = null;
  await draw();
  await status(() => true);
  expect([model().length, loop.noModel]).toEqual([0, "missing"]);
});

it("names the frame in view when nothing but errors came for it, and which one that is", async () => {
  const forecast = loop.drawn.frames.findLastIndex((f) => f.forecast);
  const bad = (which: number[]) => act(async () => loop.onStatus({ ready: loop.drawn.frames.map((_, i) => !which.includes(i)), holed: [], pictured: [], failed: loop.drawn.frames.map((_, i) => which.includes(i)), loaded: 1, total: loop.drawn.frames.length, pictures: true }));
  await act(async () => loop.setIndex(forecast));
  await bad([2]);
  expect(loop.lost).toBeUndefined();
  await bad([2, forecast]);
  expect(loop.lost).toMatchObject({ forecast: true, time: loop.drawn.frames[forecast]!.time });
  await act(async () => loop.setIndex(2));
  expect(loop.lost).toBe(loop.drawn.frames[2]);
  // Tried again: nothing of it has come yet, and the map is as empty as before.
  await status((f) => f !== loop.drawn.frames[2]);
  expect(loop.lost).toBe(loop.drawn.frames[2]);
  await act(async () => loop.setIndex(3));
  expect(loop.lost).toBeUndefined();
  await act(async () => loop.setIndex(2));
  await bad([2]);
  expect(loop.lost).toBe(loop.drawn.frames[2]);
  // And now it's here.
  await bad([]);
  expect(loop.lost).toBeUndefined();
});

it("names a frame with an empty square: the one on the map, or any while the loop plays", async () => {
  await draw();
  let some = true;
  const says = (bare: (f: RadarFrame, i: number) => boolean) =>
    act(async () => {
      const list = loop.drawn.frames;
      loop.onStatus({ ready: list.map(() => true), failed: list.map(() => false), holed: [], pictured: [], bare: new Map(list.filter(bare).map((f, i) => [f.id, some && !i])), loaded: list.length, total: list.length, pictures: true });
    });
  await says(() => false);
  expect(loop.bare).toBeUndefined();
  await act(async () => loop.setIndex(2));
  await says((_, i) => i === 0);
  expect(loop.playing).toBe(false);
  expect(loop.bare).toBeUndefined();
  await act(async () => loop.setIndex(0));
  expect(loop.bare?.id).toBe(loop.drawn.frames[0]!.id);
  await act(async () => loop.setIndex(2));
  await act(async () => loop.toggle());
  for (let i = 0; i < 6; i++) {
    expect(loop.bare?.id).toBe(loop.drawn.frames[0]!.id);
    await pass(400);
  }
  expect(loop.part).toBe(true);
  // Nothing of any of them is there: that isn't a part.
  some = false;
  await says(() => true);
  expect([loop.bare?.id, loop.part]).toEqual([loop.drawn.frames[0]!.id, false]);
});
