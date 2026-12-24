import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import type { ReadingSaid, Weather } from "@/lib/radar/reading-words";
import { useAppStore } from "@/store/app-store";
import { Reading } from "./radar-reading";

const said = vi.hoisted(() => ({ now: null as ReadingSaid | null, shown: [] as (string | undefined)[] }));
vi.mock("@/hooks/use-radar-reading", () => ({ useRadarReading: () => said.now }));
vi.mock("./loop-context", () => ({ useLoop: () => ({ loop: {} }) }));
vi.mock("./reading-line", () => ({ setReading: (s: ReadingSaid | null) => void said.shown.push(s?.text) }));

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
  const say = async (text: string, weather: Weather, { warned = false, minutes = 1, ...more }: { warned?: boolean; minutes?: number; waiting?: boolean } = {}) => {
    said.now = { text, meaning: text, weather, ...more };
    await act(async () => root.render(createElement(Reading, { archived: false, warned })));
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

it("tells of weather that comes and goes once in half an hour, but always of ice, strong storms and another place", async () => {
  const { told, say, close } = open();
  await say("rain 1", "rain");
  await say("dry 1", "dry", { minutes: 5 });
  await say("rain 2", "rain", { minutes: 5 });
  // What was told last holds again: nothing to say.
  await say("dry 2", "dry", { minutes: 5 });
  expect(told).toEqual(["rain 1", "dry 1"]);
  // Still raining half an hour after it was told of: then it's said, so nobody goes on believing it's dry.
  await say("rain 3", "rain", { minutes: 20 });
  expect(told).toEqual(["rain 1", "dry 1", "rain 3"]);
  for (const text of ["ice 1", "snow 1", "ice 2"]) await say(text, text.startsWith("ice") ? "ice-near" : "snow");
  expect(told.slice(3)).toEqual(["ice 1", "snow 1", "ice 2"]);
  await say("storm", "storm-here", { warned: true });
  expect(told).toHaveLength(6);
  await act(async () => useAppStore.setState({ location: { ...useAppStore.getState().location, lat: 12.34 } }));
  await say("ice there", "ice-near");
  expect(told.at(-1)).toBe("ice there");
  await close();
});

it("tells of each step a strong storm or freezing rain gets nearer, and not each one it goes back", async () => {
  const { told, say, close } = open();
  for (const weather of ["storm-coming", "storm-soon", "storm-coming", "storm-soon", "storm-here", "storm-soon", "storm-here"] as const) await say(weather, weather);
  expect(told).toEqual(["storm-coming", "storm-soon", "storm-here"]);
  await say("the next one", "storm-coming", { minutes: 31 });
  expect(told.at(-1)).toBe("the next one");
  for (const weather of ["dry", "ice-near", "ice-here", "ice-near", "ice-here"] as const) await say(weather, weather);
  expect(told.slice(4)).toEqual(["dry", "ice-near", "ice-here"]);
  await close();
});
