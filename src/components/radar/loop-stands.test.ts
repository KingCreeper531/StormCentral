import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import type { RadarFrame } from "@/lib/radar/frames";
import { LoopStands, standsAsPut } from "./loop-stands";

const map = vi.hoisted(() => ({ loop: null as object | null }));
vi.mock("./loop-context", () => ({ useLoopMaybe: () => ({ loop: map.loop }) }));
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const frames = ["a", "b", "c", "d", "ahead"].map((id) => ({ id }) as RadarFrame);
const loop = (index: number, playing = false) => ({ frames, index, playing, liveCount: 4 });

it("goes on by itself only when nobody used the player while the card was open", () => {
  expect(standsAsPut(loop(3), "d")).toBe(true);
  // A newer scan came in, and the map hasn't gone on to it yet.
  expect(standsAsPut(loop(2), "c")).toBe(true);
  // Stepped back, on to our estimate, or played.
  expect(standsAsPut(loop(1), "d")).toBe(false);
  expect(standsAsPut(loop(4), "d")).toBe(false);
  expect(standsAsPut(loop(3, true), "d")).toBe(false);
});

/** A player with a card over it: opens at once, and `close` tells whether the loop plays then. */
async function card(playing: boolean) {
  const at = { playing, index: 1 };
  const root = createRoot(barePage());
  const draw = () => act(async () => {
    map.loop = { frames, liveCount: 4, ready: [true, true, true, true], ...at, pause: () => void (at.playing = false), play: () => void (at.playing = true), setIndex: (i: number) => void (at.index = i) };
    root.render(createElement(LoopStands));
  });
  const press = async (x: Partial<typeof at>) => {
    Object.assign(at, x);
    await draw();
  };
  await draw();
  await draw();
  await act(async () => void vi.advanceTimersByTime(2_000));
  await draw();
  return { at, press, close: async () => (await act(async () => root.unmount()), at.playing) };
}

it("stands at the newest scan while a card is open, and goes on when it closes, if it was playing before", async () => {
  const was = await card(true);
  expect(was.at).toEqual({ playing: false, index: 3 });
  expect(await was.close()).toBe(true);
  // Paused before: nothing moves, and it stays paused.
  const paused = await card(false);
  expect(paused.at).toEqual({ playing: false, index: 1 });
  expect(await paused.close()).toBe(false);
});

it("never goes on by itself after somebody paused it, also with the card open", async () => {
  const c = await card(true);
  await c.press({ playing: true });
  await c.press({ playing: false });
  expect(await c.close()).toBe(false);
  // Stepped back to look at an older picture.
  const d = await card(true);
  await d.press({ index: 0 });
  expect(await d.close()).toBe(false);
});
