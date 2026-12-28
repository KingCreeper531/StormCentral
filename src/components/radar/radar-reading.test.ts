import { act, createElement, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import type { Danger, ReadingSaid, Weather } from "@/lib/radar/reading-words";
import { useAppStore } from "@/store/app-store";
import { Reading } from "./radar-reading";

const said = vi.hoisted(() => ({ now: null as ReadingSaid | null, shown: [] as (string | undefined)[] }));
vi.mock("@/lib/map/can-draw", () => ({ useCanDraw: () => true }));
vi.mock("@/hooks/use-radar-reading", () => ({ useRadarReading: () => said.now }));
vi.mock("./loop-context", () => ({ useLoop: () => ({ loop: {} }) }));
vi.mock("./reading-line", () => ({ setReading: (s: ReadingSaid | null) => void said.shown.push(s?.text) }));

const NO_STORM = { opening: { storm: null }, tracks: [] } as unknown as ComponentProps<typeof Reading>["model"];

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A page with the sentence's code on it: what it tells a screen reader. */
function open() {
  const page = barePage();
  const told: string[] = [];
  const made = document.createElement.bind(document);
  document.createElement = ((name: string) => Object.defineProperty(made(name), "textContent", { set: (text: string) => void (text && told.push(text)), get: () => "" })) as typeof document.createElement;
  const root = createRoot(page);
  const say = async (text: string, weather: Weather, { warned = false, minutes = 1, ...more }: { warned?: boolean; minutes?: number; waiting?: boolean; danger?: Danger } = {}) => {
    said.now = { text, meaning: text, weather, ...more };
    await act(async () => root.render(createElement(Reading, { archived: false, warned, model: NO_STORM })));
    await act(async () => void (await vi.advanceTimersByTimeAsync(minutes * 60_000)));
  };
  return { told, say, close: () => act(async () => root.unmount()) };
}

it("is shown at once and read out once, with what the airport reports", async () => {
  const { told, say, close } = open();
  await say("Radar shows nothing.", "dry", { waiting: true });
  expect([said.shown.at(-1), told]).toEqual(["Radar shows nothing.", []]);
  await say("The airport reports snow.", "snow");
  expect(told).toEqual(["The airport reports snow."]);
  // The next scan is surer of the same weather: not again.
  await say("Light snow here now.", "snow");
  expect(told).toHaveLength(1);
  await close();
});

it("follows the rules of reading-told.ts, and starts again at another place and after a warning", async () => {
  const { told, say, close } = open();
  await say("rain 1", "rain");
  await say("dry 1", "dry", { minutes: 5 });
  await say("rain 2", "rain", { minutes: 5 });
  await say("dry 2", "dry", { minutes: 5 });
  expect(told).toEqual(["rain 1", "dry 1"]);
  // Still raining half an hour after it was told of: then it's said, so nobody goes on believing it's dry.
  await say("rain 3", "rain", { minutes: 20 });
  expect(told.slice(2)).toEqual(["rain 3"]);
  const storm = (minutes: number) => ({ danger: { minutes, hail: false, ice: false } });
  await say("storm in 40", "storm", storm(40));
  await say("storm in 25", "storm", { ...storm(25), minutes: 6 });
  await say("storm in 20", "storm", { ...storm(20), warned: true });
  await say("storm in 19", "storm", storm(19));
  expect(told.slice(3)).toEqual(["storm in 40", "storm in 19"]);
  await act(async () => useAppStore.setState({ location: { ...useAppStore.getState().location, lat: 12.34 } }));
  await say("rain there", "rain");
  expect(told.at(-1)).toBe("rain there");
  await close();
});
