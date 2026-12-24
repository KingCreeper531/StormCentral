import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import type { ReadingSaid } from "@/lib/radar/reading-words";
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

it("is shown at once and read out once, with what the airport reports", async () => {
  const page = barePage();
  const told: string[] = [];
  const made = document.createElement.bind(document);
  document.createElement = ((name: string) => Object.defineProperty(made(name), "textContent", { set: (text: string) => void (text && told.push(text)), get: () => "" })) as typeof document.createElement;
  const root = createRoot(page);
  const say = async (now: ReadingSaid) => {
    said.now = now;
    await act(async () => root.render(createElement(Reading, { archived: false, warned: false })));
    await act(async () => void (await vi.advanceTimersByTimeAsync(5_000)));
  };
  await say({ text: "Radar shows nothing.", meaning: "nothing", waiting: true });
  expect([said.shown.at(-1), told]).toEqual(["Radar shows nothing.", []]);
  await say({ text: "Radar shows nothing here, but the airport reports snow.", meaning: "airport--SN" });
  expect(told).toEqual(["Radar shows nothing here, but the airport reports snow."]);
  // The next scan, the same meaning: not again.
  await say({ text: "Radar shows nothing here, but the airport still reports snow.", meaning: "airport--SN" });
  expect(told).toHaveLength(1);
  await act(async () => root.unmount());
});
