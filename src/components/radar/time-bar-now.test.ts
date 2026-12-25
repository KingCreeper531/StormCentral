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
const loop = { frames, index: 0, ready: frames.map(() => true), buffered: frames.length, playing: false, gap: null, setIndex } as unknown as RadarLoop;
vi.mock("./loop-context", () => ({ useLoop: () => ({ loop }) }));

afterEach(() => void vi.unstubAllGlobals());

it("a press on the word Now: the newest scan, and the model's frame once the scans are hours old", async () => {
  const page = barePage();
  const make = document.createElement.bind(document);
  const made: object[] = [];
  document.createElement = ((name: string) => {
    const el = Object.assign(make(name), { clientWidth: 1000, getContext: () => null });
    made.push(el);
    return el;
  }) as unknown as typeof document.createElement;
  Object.assign(document, { fonts: { addEventListener() {}, removeEventListener() {} } });
  vi.stubGlobal("getComputedStyle", () => ({ fontSize: "13px", fontFamily: "x" }));
  vi.stubGlobal("ResizeObserver", class { constructor(private look: () => void) {} observe() { this.look(); } disconnect() {} });
  const root = createRoot(page);
  const press = async (age: number) => {
    setIndex.mockClear();
    await act(async () => root.render(createElement(TimeScale, { size: "wide", now: T0 + age * MIN, timeZone: "UTC" })));
    const props = made.map((el) => (el as Record<string, { onClick?: () => void; children?: unknown }>)[Object.keys(el).find((k) => k.startsWith("__reactProps"))!]);
    props.findLast((p) => p?.onClick && /^Now/.test(String(p.children)))!.onClick!();
    return frames[setIndex.mock.lastCall![0] as number]!.time;
  };
  expect(await press(4)).toBe(T0);
  expect(Math.abs((await press(120)) - (T0 + 120 * MIN))).toBeLessThanOrEqual(30 * MIN);
  await act(async () => root.unmount());
});
