import { act, createElement } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import "@/lib/radar/intl-far";
import { barePage } from "@/hooks/test-page";
import type { RadarFrame } from "@/lib/radar/frames";
import { useAbroad } from "@/store/abroad-store";
import { MatchedFrames } from "./intl-radar-layer";
import { IntlRadarLayers } from "./intl-radar-part";

// Which frames of another country's radar are on the map, and which one shows, by a manager that only takes notes.
const on = vi.hoisted(() => ({ list: [] as string[], shown: null as string | null, says: (() => {}) as (ready: string[], failed?: string[]) => void, retries: 0, holed: [] as string[], bare: [] as string[], gaps: [] as string[] }));
vi.mock("@/lib/radar/layer-manager", () => ({
  RadarLayerManager: class {
    frameList: { id: string }[] = [];
    constructor(_: unknown, opts: { onStatus: (s: object) => void }) {
      on.says = (ready, failed = []) => opts.onStatus({ ready: this.frameList.map((f) => ready.includes(f.id)), failed: this.frameList.map((f) => failed.includes(f.id)), holed: this.frameList.map((f) => failed.includes(f.id) || on.holed.includes(f.id)), pictured: this.frameList.map((f) => !on.bare.includes(f.id)), bare: new Map(on.gaps.map((id) => [id, true])) });
    }
    sync(frames: { id: string }[]) {
      this.frameList = frames;
      on.list = frames.map((f) => f.id);
    }
    show(i: number) {
      on.shown = this.frameList[i]?.id ?? null;
    }
    setOpacity() {}
    setCrossfade() {}
    retry() {
      on.retries++;
    }
    destroy() {}
  },
}));
vi.mock("@/hooks/use-page-hidden", () => ({ usePageHidden: () => false }));
vi.mock("../map-context", () => ({ mapAlive: () => true, SLOTS: { heat: "heat" }, useMapContext: () => MAP }));
vi.mock("@/hooks/use-safe-colors", () => ({ useCanRecolor: () => true }));
vi.mock("@/lib/radar/recolor-client", () => ({ paintedFrames: (f: object[]) => f }));
const listed = vi.hoisted(() => ({ times: [] as string[] }));
vi.mock("@/hooks/radar-queries", () => ({ useIntlTimes: (ids: string[]) => ids.map(() => ({ data: listed.times.length ? { times: listed.times } : undefined })) }));
const MAP = vi.hoisted(() => ({ map: {} }));

const frame = (min: number): RadarFrame => ({ id: `f${min}`, time: min * 60_000, tileUrl: "", maxzoom: 9 });
const waits: boolean[] = [];
const onWait = (_: string, w: boolean) => void waits.push(w);
let root: Root;
const draw = (minutes: number[], index: number, more: object = {}) => act(async () => root.render(createElement(MatchedFrames, { frames: minutes.map(frame), index, opacity: 1, crossfadeMs: 0, onWait, ...more })));
const inNow = (...ids: string[]) => act(async () => on.says(ids));

beforeEach(async () => {
  waits.length = 0;
  const el = barePage();
  const { createRoot } = await import("react-dom/client");
  root = createRoot(el);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

it.each([true, false])("keeps the picture there is until a new scan's is in (data saved: %s)", async (shownOnly) => {
  await draw([0, 6], 1, { shownOnly });
  await inNow("f0", "f6");
  await draw([6, 12], 1, { shownOnly });
  expect(on.shown).toBe("f6");
  expect(on.list).toEqual(["f6", "f12"]);
  await inNow("f6", "f12");
  expect(on.shown).toBe("f12");
  if (shownOnly) expect(on.list).toEqual(["f12"]);
});

it("keeps it too when the scan has left the list, but not under a time that's far from its own", async () => {
  await draw([6], 0);
  await inNow("f6");
  await draw([12], 0);
  expect(on).toMatchObject({ shown: "f6", list: ["f6", "f12"] });
  await inNow("f6", "f12");
  expect(on).toMatchObject({ shown: "f12", list: ["f12"] });
  await draw([12, 60], 1);
  expect(on.shown).toBe("f60");
  await draw([12, 60], -1);
  expect(on.shown).toBeNull();
});

it("loads the scan the loop is going to, and says when it's in", async () => {
  await draw([0, 6, 12], 2, { shownOnly: true });
  await inNow("f12");
  expect(waits.at(-1)).toBe(false);
  await draw([0, 6, 12], 2, { shownOnly: true, going: 0 });
  expect(on).toMatchObject({ shown: "f12", list: ["f12", "f0"] });
  expect(waits.at(-1)).toBe(true);
  await inNow("f12", "f0");
  expect(waits.at(-1)).toBe(false);
  await draw([0, 6, 12], 0, { shownOnly: true });
  expect(on.shown).toBe("f0");
});

it("keeps Canada's picture while a longer list of its scans is on its way", async () => {
  const T = Date.parse("2026-12-25T03:18:00Z");
  const canada = () => act(async () => root.render(createElement(IntlRadarLayers, { view: [-115, 54, -107, 59], loopTimes: [T], index: 0, opacity: 1, crossfadeMs: 0 })));
  listed.times = ["2026-12-25T03:18:00Z"];
  await canada();
  const there = on.shown;
  expect(there).toMatch(/eccc/);
  await inNow(there!);
  listed.times = [];
  await canada();
  expect(on.shown).toBe(there);
});

it("tells when the picture that should show failed, which would look like dry weather, and asks for it again", async () => {
  vi.useFakeTimers();
  try {
    listed.times = ["2026-12-28T20:30:00Z", "2026-12-28T20:40:00Z"];
    const at = (iso: string) => Date.parse(iso);
    const map = (loopTimes: number[]) => act(async () => root.render(createElement(IntlRadarLayers, { view: [2, 48, 3, 49], loopTimes, index: loopTimes.length - 1, opacity: 1, crossfadeMs: 0 })));
    const state = () => useAbroad.getState().states.opera;
    await map([at("2026-12-28T20:31:00Z"), at("2026-12-28T20:41:00Z")]);
    const [first, second] = on.list as [string, string];
    expect(state()).toBe("loading");
    await act(async () => on.says([first], [second]));
    expect(state()).toBe("failed");
    const before = on.retries;
    await act(async () => vi.advanceTimersByTime(26_000));
    expect(on.retries).toBe(before + 1);
    await inNow(first, second);
    expect(state()).toBe("in");
    // Some of its tiles are missing: there it would look dry as well.
    on.holed = [second];
    await inNow(first, second);
    expect(state()).toBe("failed");
    on.holed = [];
    await inNow(first, second);
    // Loaded, not failed, and yet no tile ever came.
    on.bare = [second];
    await inNow(first, second);
    expect(state()).toBe("failed");
    on.bare = [];
    await inNow(first, second);
    // The one before stands in for the next: that isn't the next one's time.
    listed.times = [...listed.times, "2026-12-28T20:50:00Z"];
    await map([at("2026-12-28T20:41:00Z"), at("2026-12-28T20:51:00Z")]);
    expect([on.shown, state()]).toEqual([second, "loading"]);
  } finally {
    vi.useRealTimers();
    listed.times = [];
  }
});

it("tells of an empty square while other tiles are still on their way, and without a break while the loop plays", async () => {
  listed.times = ["2026-12-28T20:30:00Z", "2026-12-28T20:36:00Z"];
  const loopTimes = listed.times.map((iso) => Date.parse(iso) + 60_000);
  const map = (index: number, playing: boolean) => act(async () => root.render(createElement(IntlRadarLayers, { view: [-115, 54, -107, 59], loopTimes, index, playing, opacity: 1, crossfadeMs: 0 })));
  const state = () => useAbroad.getState().states.eccc;
  await map(0, false);
  const [first, second] = on.list as [string, string];
  expect(state()).toBe("loading");
  on.gaps = [first];
  await inNow();
  expect(state()).toBe("failed");
  await inNow(second);
  await map(1, false);
  expect(state()).toBe("in");
  await map(1, true);
  expect(state()).toBe("failed");
  on.gaps = [];
  await inNow(first, second);
  expect(state()).toBe("in");
  listed.times = [];
});
