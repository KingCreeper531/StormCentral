import { act, createElement, useEffect } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RadarFrame } from "@/lib/radar/frames";
import type { NowcastResponse } from "@/lib/radar/nowcast-view";
import { barePage } from "./test-page";
import { healthyScans, useNowcast, type NowcastBeside, type NowcastMap, type NowcastResult } from "./use-nowcast";

// The estimate on a map that goes to another place, with the worker's answers given by hand.

const answers = vi.hoisted(() => [] as ((r: object) => void)[]);
vi.mock("@/lib/radar/nowcast-client", () => ({ nowcastSupported: () => true, runNowcast: () => ({ promise: new Promise((ok) => answers.push(ok)), cancel: () => {} }) }));

const NOW = Date.parse("2026-12-24T18:00:00Z");
const scan = (min: number): RadarFrame => ({ id: `scan-${min}`, time: NOW + min * 60_000, tileUrl: "https://noaa.test/{z}/{x}/{y}", maxzoom: 7 });
const OLD = [scan(-15), scan(0)];
const NONE: never[] = [];
const SEES = { area: "conus" } as const;
/** [west, south, east, north], a degree and a half wide. */
const around = (lat: number, lon: number) => [lon - 0.75, lat - 1.2, lon + 0.75, lat + 1.2] as [number, number, number, number];

let bounds: [number, number, number, number];
let zoom: number;
let moved: () => void;
const map = {
  getBounds: () => ({ getWest: () => bounds[0], getSouth: () => bounds[1], getEast: () => bounds[2], getNorth: () => bounds[3] }),
  getZoom: () => zoom,
  on: (type: string, f: () => void) => void (type === "moveend" && (moved = f)),
  off: () => {},
} as unknown as NowcastMap;

let root: Root;
let now: NowcastResult;
const seen = (r: NowcastResult) => void (now = r);
type Shown = { live: RadarFrame[]; on?: boolean; sick?: ReadonlySet<number>; beside?: readonly NowcastBeside[] };
function Estimate({ live, on = true, sick, beside = NONE }: Shown) {
  const r = useNowcast(live, map, on, beside, SEES, sick);
  useEffect(() => seen(r));
  return null;
}
const draw = (live = OLD, more: Omit<Shown, "live"> = {}) => act(async () => root.render(createElement(Estimate, { live, ...more })));
const times = (...min: number[]) => new Set(min.map((m) => scan(m).time));
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const answer = (r: Partial<NowcastResponse> = { ok: true, frames: [{ lead: 10, image: new Blob(), unknown: 0 }], without: [] }) => act(async () => answers.pop()!(r));
const go = async (to: [number, number, number, number]) => {
  bounds = to;
  moved();
  await pass(900);
};

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW });
  answers.length = 0;
  zoom = 9;
  bounds = around(36.85, -76.29);
  const el = barePage();
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }));
  const { createRoot } = await import("react-dom/client");
  root = createRoot(el);
  await draw();
  await pass(10);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("takes the last place's pictures away once the map is somewhere else: they'd look like dry weather there", async () => {
  await answer();
  expect(now.frames).toHaveLength(1);
  await go(around(42.36, -71.06));
  expect(now).toMatchObject({ frames: [], gap: null, coming: true });
  await answer();
  expect(now).toMatchObject({ frames: [{ leadMinutes: 10 }], coming: false });
});

it("doesn't say of a new place that it's dry because the last one was", async () => {
  await answer({ ok: false, gap: "dry" });
  expect(now.gap).toBe("dry");
  await go(around(42.36, -71.06));
  expect(now).toMatchObject({ gap: null, coming: true });
});

it("keeps them up while they still reach the middle of the map: zoomed, moved a little, or with a new scan", async () => {
  await answer();
  zoom = 10;
  await go([-76.6, 36.3, -75.9, 37.4]);
  expect(now.frames).toHaveLength(1);
  await go(around(37.3, -76));
  expect(now.frames).toHaveLength(1);
  await draw([...OLD, scan(2)]);
  expect(now).toMatchObject({ frames: [{ leadMinutes: 10 }], coming: false });
});

it("shows what it has across the date line, where no picture reaches", async () => {
  await go([181, 50, 189, 56]);
  await answer();
  expect(now).toMatchObject({ frames: [{ leadMinutes: 10 }], coming: false });
});

it("takes no scan that shows the ground, and nothing older than 40 minutes in its place", () => {
  const minutes = (list: number[], sick: number[]) => healthyScans(list.map(scan), times(...sick)).map((f) => (f.time - NOW) / 60_000);
  expect(minutes([-50, -20, -10, 0], [])).toEqual([-50, -20, -10, 0]);
  expect(minutes([-50, -20, -10, -3, 0], [-10])).toEqual([-20, 0]);
  expect(minutes([-50, -20, -10, 0], [-20, -10])).toEqual([0]);
  expect(minutes([-20, -10, 0], [0])).toEqual([]);
});

it("forgets the estimate when the radar turns sick, and makes the next one from well scans only", async () => {
  await answer();
  expect(now.frames).toHaveLength(1);
  // Sick at 5 and 10; before anybody has said so of 5, there may be an estimate of it.
  await draw([...OLD, scan(5)]);
  await draw([...OLD, scan(5)], { on: false, sick: times(5) });
  expect(now).toMatchObject({ frames: [], coming: false });
  await draw([...OLD, scan(5), scan(10)], { on: false, sick: times(5, 10) });
  // Well again: the one of 0 isn't shown meanwhile, though its pictures are still there.
  await draw([...OLD, scan(5), scan(10), scan(15)], { sick: times(5, 10) });
  expect(now).toMatchObject({ frames: [], coming: true });
  await answer();
  expect(now).toMatchObject({ frames: [{ id: "nowcast-scan-15-10" }], coming: false });
});

it("has none after a long outage until there's a second well scan", async () => {
  const sick = times(5, 15, 25, 35);
  const list = [...OLD, ...[5, 15, 25, 35, 45].map(scan)];
  answers.length = 0;
  await draw(list, { sick });
  expect(now).toMatchObject({ frames: [], gap: "none", coming: false });
  expect(answers).toHaveLength(0);
  await draw([...list, scan(50)], { sick });
  await answer();
  expect(now).toMatchObject({ frames: [{ id: "nowcast-scan-50-10" }], coming: false });
});

it("takes away one whose older scan turns out to show the ground", async () => {
  await draw([scan(-25), ...OLD]);
  await answer();
  expect(now.frames).toHaveLength(1);
  await draw([scan(-25), ...OLD], { sick: times(-15) });
  expect(now).toMatchObject({ frames: [], coming: true });
  await answer();
  expect(now.frames).toHaveLength(1);
});

it("tries again before the next scan when it couldn't be worked out, and leaves a dry one alone", async () => {
  await answer({ ok: false, gap: "failed" });
  expect(now.gap).toBe("failed");
  expect(answers).toHaveLength(0);
  await pass(21_000);
  // It still says so until there's something better.
  expect(now.gap).toBe("failed");
  expect(answers).toHaveLength(1);
  // The second time only after twice as long.
  await answer({ ok: false, gap: "failed" });
  await pass(21_000);
  expect(answers).toHaveLength(0);
  await pass(20_000);
  expect(answers).toHaveLength(1);
  await answer({ ok: false, gap: "dry" });
  expect(now.gap).toBe("dry");
  await pass(300_000);
  expect(answers).toHaveLength(0);
});

it("doesn't call it dry while another radar on the map is missing or still asked for", async () => {
  await draw(OLD, { beside: [{ id: "eccc", frames: null }] });
  await answer({ ok: false, gap: "dry" });
  expect(now).toMatchObject({ gap: null, coming: true });
  await draw(OLD, { beside: [{ id: "eccc", frames: [] }] });
  expect(now).toMatchObject({ gap: "failed", coming: false, without: ["eccc"] });
  // Trying the others again wouldn't bring it.
  answers.length = 0;
  await pass(300_000);
  expect(answers).toHaveLength(0);
});

it("starts anew with its tries at another place and with another scan", async () => {
  for (const s of [20, 40]) {
    await answer({ ok: false, gap: "failed" });
    await pass(s * 1000 + 100);
  }
  await answer({ ok: false, gap: "failed" });
  await go(around(42.36, -71.06));
  await answer({ ok: false, gap: "failed" });
  await pass(20_100);
  expect(answers).toHaveLength(1);
  await answer({ ok: false, gap: "failed" });
  await draw([...OLD, scan(2)]);
  await answer({ ok: false, gap: "failed" });
  await pass(20_100);
  expect(answers).toHaveLength(1);
});

it("says nothing of dry ground after a sick scan while another radar is missing, and still forgets the spoiled one", async () => {
  await answer();
  expect(now.frames).toHaveLength(1);
  const list = [...OLD, scan(5), scan(15)];
  await draw(list, { sick: times(5), beside: [{ id: "eccc", frames: [] }] });
  expect(now).toMatchObject({ frames: [], gap: null, coming: true });
  await answer({ ok: false, gap: "dry" });
  expect(now).toMatchObject({ frames: [], gap: "failed", without: ["eccc"], coming: false });
});

it("doesn't call it dry from the answer before another radar's scans were there", async () => {
  await draw(OLD, { beside: [{ id: "eccc", frames: null }] });
  await answer({ ok: false, gap: "dry" });
  expect(now).toMatchObject({ gap: null, coming: true });
  await draw(OLD, { beside: [{ id: "eccc", frames: OLD }] });
  expect(now).toMatchObject({ gap: null, coming: true });
  await answer({ ok: false, gap: "dry" });
  expect(now).toMatchObject({ gap: "dry", coming: false });
});

it("after two hours asleep doesn't call the next hour dry by the scan from before, while the new one is worked on", async () => {
  await answer({ ok: false, gap: "dry" });
  expect([now.coming, now.gap]).toEqual([false, "dry"]);
  // A new scan as they come: the last word stands until the next.
  await draw([...OLD, scan(6)]);
  expect([now.coming, now.gap]).toEqual([false, "dry"]);
  // The first after two hours.
  await draw([scan(114), scan(120)]);
  expect([now.coming, now.gap]).toEqual([true, null]);
  await answer({ ok: false, gap: "dry" });
  expect([now.coming, now.gap]).toEqual([false, "dry"]);
});
