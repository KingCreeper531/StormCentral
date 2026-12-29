import type { UseQueryResult } from "@tanstack/react-query";
import { act, createElement, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AlertsResponse } from "@/lib/api/types";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
import { lookAtClock } from "@/lib/device-clock";
import { barePage } from "./test-page";
import { usePlaceUnknown } from "./use-place-unknown";

type Local = UseQueryResult<AlertsResponse>;
/** A question on its way that nobody has answered and none has failed. */
const waiting = { data: undefined, error: null, errorUpdateCount: 0, failureCount: 0, fetchStatus: "fetching", dataUpdatedAt: 0, isEnabled: true } as unknown as Local;

const heard = { said: false };
const NOW = Date.UTC(2026, 11, 24, 18);
let root: ReturnType<typeof createRoot>;
function Page({ local, answered }: { local: Local; answered: boolean }) {
  const said = usePlaceUnknown(local, answered, NOW);
  useEffect(() => void (heard.said = said));
  return null;
}
const show = (local: Local, answered = false) => act(async () => root.render(createElement(Page, { local, answered })));
const after = async (seconds: number) => {
  await act(async () => void (await vi.advanceTimersByTimeAsync(seconds * 1000)));
  return heard.said;
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  root = createRoot(barePage());
});
afterEach(async () => {
  await act(async () => root.unmount());
  useAppStore.setState({ location: DEFAULT_LOCATION });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("that the place's warnings can't be checked", () => {
  it("is said after 20 seconds without any answer, also when nothing has failed yet, until one comes", async () => {
    await show(waiting);
    expect([await after(19), await after(1.5), await after(60)]).toEqual([false, true, true]);
    await show({ ...waiting, data: { alerts: [], updated: "" }, dataUpdatedAt: NOW, fetchStatus: "idle" } as unknown as Local, true);
    expect([heard.said, await after(60)]).toEqual([false, false]);
  });

  it("is said as soon after a sleep, when nobody answers and the last answer is from before it", async () => {
    const before = { ...waiting, data: { alerts: [], updated: "" }, dataUpdatedAt: Date.now() } as unknown as Local;
    lookAtClock();
    await show(before, true);
    expect(await after(60)).toBe(false);
    // Only the clock on the wall went on.
    vi.setSystemTime(Date.now() + 60 * 60_000);
    lookAtClock();
    await show({ ...before }, true);
    expect([await after(19), await after(1.5)]).toEqual([false, true]);
    await show({ ...before, dataUpdatedAt: Date.now() } as Local, true);
    expect(heard.said).toBe(false);
  });

  it("isn't taken back when the next question starts, only by an answer", async () => {
    const old = { ...waiting, data: { alerts: [], updated: "" }, dataUpdatedAt: NOW - 3 * 60_000 } as unknown as Local;
    await show({ ...old, failureCount: 2 } as Local, true);
    expect(heard.said).toBe(true);
    await show({ ...old, failureCount: 0 } as Local, true);
    expect(heard.said).toBe(true);
    await show({ ...old, dataUpdatedAt: NOW, fetchStatus: "idle" } as unknown as Local, true);
    expect(heard.said).toBe(false);
  });

  it("is said sooner when two tries have failed", async () => {
    await show({ ...waiting, failureCount: 2 } as unknown as Local);
    expect(heard.said).toBe(true);
  });

  it("isn't said of another place before that one had its time, nor before anything is asked", async () => {
    await show(waiting);
    expect(await after(15)).toBe(false);
    await act(async () => useAppStore.setState({ location: { lat: 40, lon: -90, name: "Elsewhere", source: "search" } }));
    expect([await after(15), await after(6)]).toEqual([false, true]);
    await show({ ...waiting, isEnabled: false } as unknown as Local);
    expect(await after(60)).toBe(false);
  });
});
