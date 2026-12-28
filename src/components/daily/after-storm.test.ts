import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import { lookAtStorms, setOverhead, useOverhead } from "@/hooks/use-overhead";
import type { Forecast } from "@/lib/api/open-meteo";
import { setClock } from "@/lib/feeds/true-time";
import { useAppStore } from "@/store/app-store";
import { Doubt } from "./doubt";
import { useSay } from "./now";
import { RainTotalLine } from "./rain-total-line";

const MIN = 60_000;
const NOW = Date.parse("2026-12-24T20:00:00Z");
const HERE = useAppStore.getState().location;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  setClock(0, true);
});
afterEach(() => {
  setOverhead(HERE, 0);
  vi.useRealTimers();
});

/** The line under "Rain", with an airport's report of rain that counts until then. */
async function line(until: number): Promise<string> {
  const time = Array.from({ length: 24 }, (_, i) => NOW / 1000 + i * 3600);
  const f = {
    timezone: "America/Chicago",
    utcOffsetSeconds: -21_600,
    current: { reported: { until, near: true } },
    hourly: { time, temp: time.map(() => 12), precip: time.map((_, i) => (i > 0 && i < 6 ? 2 : 0)), precipProb: time.map(() => 90), snowfall: time.map(() => 0), isDay: time.map(() => 1), code: time.map(() => 61) },
    minutely15: { time: [], precip: [] },
  } as unknown as Forecast;
  let said = "";
  const seen: { overhead?: number } = {};
  const Line = () => {
    seen.overhead = useOverhead(HERE, NOW);
    const drawn = RainTotalLine({ f, say: useSay(NOW), end: NOW + 8 * 60 * MIN });
    said = JSON.stringify(drawn?.props.children ?? null);
    return null;
  };
  const root = createRoot(barePage());
  const client = new QueryClient();
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(Doubt, { value: Math.max(until, seen.overhead ?? 0) }, createElement(Line)))));
  await act(async () => (root.unmount(), client.clear()));
  return said;
}

it("says how much more rain comes beside an airport's report, and not in the hour after a storm was here", async () => {
  const until = NOW + 60 * MIN;
  expect(await line(until)).toMatch(/About .* more/);
  // It came 25 minutes ago and has left the tracking. The report counts longer than the hour after it.
  lookAtStorms(HERE, [{ at: NOW - 25 * MIN, from: "arriving" }], NOW - 40 * MIN, NOW - 40 * MIN);
  expect(await line(until)).not.toMatch(/About/);
});
