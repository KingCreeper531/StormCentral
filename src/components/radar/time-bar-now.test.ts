import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import type { RadarLoop } from "@/hooks/use-radar-loop";
import { hrrrFrames } from "@/lib/radar/hrrr";
import { TimeScale } from "./time-bar";

const T0 = Date.parse("2026-12-24T06:00:00Z");
const MIN = 60_000;
const frames = [...Array.from({ length: 12 }, (_, i) => ({ id: `${i}`, time: T0 - (11 - i) * 5 * MIN, tileUrl: "", maxzoom: 7 })), ...hrrrFrames(T0, T0, 6)];
const setIndex = vi.fn();
const loop = { frames, index: 0, ready: frames.map(() => true), buffered: frames.length, playing: false, gap: null as string | null, setIndex } as unknown as { -readonly [K in keyof RadarLoop]: RadarLoop[K] };
vi.mock("./loop-context", () => ({ useLoop: () => ({ loop }) }));

afterEach(() => void vi.unstubAllGlobals());

/** The bar as drawn at this time: what a press on "Now" goes to, and its words. */
async function bar(size: "wide" | "row" | "slim" = "wide", wide = 1000) {
  const page = barePage();
  const make = document.createElement.bind(document);
  const made: object[] = [];
  document.createElement = ((name: string) => {
    const el = Object.assign(make(name), { clientWidth: wide, getContext: () => null });
    made.push(el);
    return el;
  }) as unknown as typeof document.createElement;
  Object.assign(document, { fonts: { addEventListener() {}, removeEventListener() {} } });
  vi.stubGlobal("getComputedStyle", () => ({ fontSize: "13px", fontFamily: "x" }));
  vi.stubGlobal("ResizeObserver", class { constructor(private look: () => void) {} observe() { this.look(); } disconnect() {} });
  const root = createRoot(page);
  const props = () => made.map((el) => (el as Record<string, { onClick?: () => void; children?: unknown }>)[Object.keys(el).find((k) => k.startsWith("__reactProps"))!]);
  return {
    draw: (age: number) => act(async () => root.render(createElement(TimeScale, { size, now: T0 + age * MIN, timeZone: "UTC" }))),
    press: () => {
      setIndex.mockClear();
      props().findLast((p) => p?.onClick && /^Now/.test(String(p.children)))!.onClick!();
      return loop.frames[setIndex.mock.lastCall![0] as number]!.time;
    },
    words: () => props().flatMap((p) => (typeof p?.children === "string" ? [p.children] : [])),
    away: () => act(async () => root.unmount()),
  };
}
const without = (time: number) => [...frames.slice(0, 12), ...hrrrFrames(time, time, 6)];

it("a press on the word Now: the newest scan, and the model's frame once the scans are hours old", async () => {
  const b = await bar();
  await b.draw(4);
  expect(b.press()).toBe(T0);
  await b.draw(120);
  expect(Math.abs(b.press() - (T0 + 120 * MIN))).toBeLessThanOrEqual(30 * MIN);
  await b.away();
});

it("a press on Now with the empty hour on the bar never brings the hours-old scan again", async () => {
  loop.gap = "failed";
  const b = await bar();
  for (const age of [61, 62, 120, 180, 300]) {
    const quarter = Math.floor((T0 + age * MIN) / (15 * MIN)) * 15 * MIN;
    loop.frames = without(quarter);
    loop.ready = loop.frames.map(() => true);
    await b.draw(age);
    expect(b.press(), `${age} min`).toBeGreaterThanOrEqual(T0 + age * MIN);
  }
  await b.away();
  Object.assign(loop, { frames, gap: null });
});

it("one silent radar doesn't look current: with old scans the time of the newest stands at their end, before all else", async () => {
  loop.gap = "failed";
  for (const [size, wide] of [["wide", 1000], ["row", 330]] as const) {
    const b = await bar(size, wide);
    await b.draw(4);
    expect(b.words().join("|")).not.toContain("6:00 AM");
    await b.away();
    const old = await bar(size, wide);
    await old.draw(25);
    expect(old.words().join("|"), size).toMatch(/\b6:00\b/);
    // Beside "Now", not in its place.
    expect(old.words().join("|"), size).toMatch(/\bNow\b/);
    await old.away();
  }
  // The small bar has the scan's age beside its time instead.
  Object.assign(loop, { index: 11 });
  const slim = await bar("slim", 214);
  await slim.draw(19);
  expect(slim.words().join("|")).not.toContain("ago");
  await slim.draw(25);
  expect(slim.words()).toContain("25 min ago");
  await slim.away();
  Object.assign(loop, { gap: null, index: 0 });
});

it("says of a forecast hour without its picture that it isn't loaded: an empty map would look dry", async () => {
  Object.assign(loop, { index: 14, ready: frames.map((_, i) => i !== 14) });
  const b = await bar("slim", 214);
  await b.draw(4);
  expect(b.words()).toContain("not loaded yet");
  Object.assign(loop, { ready: frames.map(() => true) });
  await b.draw(5);
  expect(b.words()).not.toContain("not loaded yet");
  await b.away();
  Object.assign(loop, { index: 0 });
});
