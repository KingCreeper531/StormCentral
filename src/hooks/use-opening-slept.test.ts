import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { lookAtClock } from "@/lib/device-clock";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
import { qk } from "./queries";
import { barePage } from "./test-page";
import { useOpening, type OpeningModel } from "./use-opening";

const NOW = Date.UTC(2026, 11, 24, 18);
const MIN = 60_000;
let client: QueryClient;
let root: ReturnType<typeof createRoot>;
const seen: { model?: OpeningModel } = {};
function Page() {
  const model = useOpening({ estimate: false });
  useEffect(() => void (seen.model = model));
  return null;
}
/** The place's empty list, from just now. */
const answer = () =>
  act(async () => {
    client.setQueryData(qk.localAlerts(DEFAULT_LOCATION), { alerts: [], updated: "" });
    await vi.advanceTimersByTimeAsync(10);
  });
const after = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
/** Only the clock on the wall goes on. */
const sleep = (min: number) =>
  act(async () => {
    vi.setSystemTime(Date.now() + min * MIN);
    lookAtClock();
  });
const says = () => [seen.model!.opening.kind, seen.model!.tone];

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW });
  lookAtClock();
  const page = barePage();
  Object.assign(document, { visibilityState: "visible" });
  // Nothing is asked for here: the answers are given.
  useAppStore.setState({ hydrated: false, location: { ...DEFAULT_LOCATION, source: "search" } });
  client = new QueryClient();
  await answer();
  root = createRoot(page);
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(Page))));
});
afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("a few minutes in another app don't turn the sky dark for the moment until the new answer", async () => {
  expect(says()).toEqual(["quiet", "sky"]);
  await sleep(5);
  expect(says()).toEqual(["quiet", "sky"]);
  expect(seen.model!.opening.noWarnings!.detail).toMatch(/checked 5 min ago/);
  await after(400);
  await answer();
  await after(2_000);
  expect(says()).toEqual(["quiet", "sky"]);
});

it("one that takes longer is said to be on its way, and after a long sleep at once", async () => {
  await sleep(5);
  await after(1_100);
  expect(says()).toEqual(["checking", "frame"]);
  await answer();
  expect(says()).toEqual(["quiet", "sky"]);
  await sleep(11);
  expect(says()).toEqual(["checking", "frame"]);
});
