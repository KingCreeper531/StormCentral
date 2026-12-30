import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { swipeOn } from "./bar-swipe";

const page = { scrollTop: 200, scrollHeight: 900, clientHeight: 480, there: true, matches: () => page.there };
let frames: (() => void)[] = [];
let clock = 0;
const bar = new EventTarget();
const touch = (type: string, ys: number[], at: number) => Object.assign(new Event(type), { touches: ys.map((clientY) => ({ clientY })), at });
/** What the finger does at each moment, ms. */
const send = (type: string, ys: number[], at: number) => {
  const e = touch(type, ys, at);
  Object.defineProperty(e, "timeStamp", { value: at });
  bar.dispatchEvent(e);
};
const down = (ys: number[], at = 0) => {
  const e = touch("touchstart", ys, at);
  Object.defineProperty(e, "timeStamp", { value: at });
  Object.defineProperty(e, "target", { value: bar });
  swipeOn(e as unknown as TouchEvent);
};
const run = () => {
  let n = 0;
  while (frames.length && n++ < 500) {
    clock += 16;
    for (const f of frames.splice(0)) f();
  }
  return n;
};
let doc: EventTarget;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  [frames, clock] = [[], 0];
  Object.assign(page, { scrollTop: 200, there: true });
  doc = Object.assign(new EventTarget(), { querySelector: () => (page.there ? page : null) });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", { visualViewport: { scale: 1 }, matchMedia: () => ({ matches: false }) });
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
  vi.stubGlobal("cancelAnimationFrame", () => (frames = []));
  vi.spyOn(performance, "now").mockImplementation(() => clock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("moves the page by the finger's way, and stops at its ends", () => {
  down([100]);
  send("touchmove", [80], 16);
  expect(page.scrollTop).toBe(200);
  send("touchmove", [50], 32);
  expect(page.scrollTop).toBe(230);
  send("touchmove", [900], 48);
  expect(page.scrollTop).toBe(0);
  // Turning around at the end counts at once.
  send("touchmove", [880], 64);
  expect(page.scrollTop).toBe(20);
});

it("moves nothing for a tap that trembles", () => {
  down([100]);
  send("touchmove", [110], 16);
  send("touchend", [], 32);
  expect([page.scrollTop, frames.length]).toEqual([200, 0]);
});

it("runs out a little after a flick, and stands still after a finger that did", () => {
  down([300]);
  for (const [y, at] of [[280, 16], [260, 32], [240, 48]] as const) send("touchmove", [y], at);
  const left = page.scrollTop;
  send("touchend", [], 50);
  expect(run()).toBeLessThan(60);
  expect(page.scrollTop).toBeGreaterThan(left + 50);
  Object.assign(page, { scrollTop: 200 });
  down([300]);
  for (const [y, at] of [[280, 16], [260, 32]] as const) send("touchmove", [y], at);
  send("touchend", [], 400);
  expect(frames).toHaveLength(0);
});

it("ends at once at any new touch, and where the page goes or its panel opens", () => {
  const flick = () => {
    down([300]);
    for (const [y, at] of [[280, 16], [260, 32]] as const) send("touchmove", [y], at);
    send("touchend", [], 34);
    vi.runAllTimers();
  };
  flick();
  expect(frames).toHaveLength(1);
  doc.dispatchEvent(new Event("touchstart"));
  expect(frames).toHaveLength(0);
  flick();
  page.there = false;
  expect(run()).toBe(1);
});

it("leaves two fingers, and a page made larger, to the browser", () => {
  down([100, 200]);
  send("touchmove", [20, 300], 16);
  down([100]);
  vi.runAllTimers();
  doc.dispatchEvent(new Event("touchstart"));
  send("touchmove", [20, 300], 32);
  window.visualViewport = { scale: 2 } as VisualViewport;
  down([100]);
  send("touchmove", [20], 48);
  expect(page.scrollTop).toBe(200);
});

it("runs out no farther where the pictures come seldom, or the phone was locked meanwhile", () => {
  const way = (ms: number) => {
    Object.assign(page, { scrollTop: 200, scrollHeight: 2000 });
    down([300]);
    for (const [y, at] of [[280, 16], [260, 32], [240, 48]] as const) send("touchmove", [y], at);
    send("touchend", [], 50);
    const from = page.scrollTop;
    clock += ms;
    for (const f of frames.splice(0)) f();
    run();
    return page.scrollTop - from;
  };
  const smooth = way(16);
  expect(smooth).toBeGreaterThan(50);
  expect(Math.abs(way(800) - smooth)).toBeLessThan(10);
  expect(Math.abs(way(3000) - smooth)).toBeLessThan(10);
  page.scrollHeight = 900;
});
