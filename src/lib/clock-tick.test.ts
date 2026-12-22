import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startClock } from "./clock-tick";

const MIN = 60_000;

describe("startClock", () => {
  const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const win = new EventTarget();
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse("2023-04-20T00:35:20Z") });
    vi.stubGlobal("document", page);
    vi.stubGlobal("window", win);
    page.visibilityState = "visible";
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("ticks on the minute", () => {
    const at: number[] = [];
    const stop = startClock(() => at.push(Date.now() % MIN), MIN);
    vi.advanceTimersByTime(40_000);
    expect(at).toEqual([0]);
    vi.advanceTimersByTime(2 * MIN);
    expect(at).toEqual([0, 0, 0]);
    stop();
    vi.advanceTimersByTime(5 * MIN);
    expect(at).toHaveLength(3);
  });

  it("ticks at once when the page is back, whatever the timer still waits for", () => {
    const tick = vi.fn();
    const stop = startClock(tick, MIN);
    // An hour in a pocket: the clock went on, the timers didn't.
    page.visibilityState = "hidden";
    page.dispatchEvent(new Event("visibilitychange"));
    vi.setSystemTime(Date.now() + 60 * MIN);
    expect(tick).not.toHaveBeenCalled();
    page.visibilityState = "visible";
    page.dispatchEvent(new Event("visibilitychange"));
    expect(tick).toHaveBeenCalledTimes(1);
    win.dispatchEvent(new Event("focus"));
    win.dispatchEvent(new Event("pageshow"));
    expect(tick).toHaveBeenCalledTimes(3);
    // One timer goes on, not one for each of them.
    vi.advanceTimersByTime(MIN);
    expect(tick).toHaveBeenCalledTimes(4);
    stop();
    win.dispatchEvent(new Event("focus"));
    expect(tick).toHaveBeenCalledTimes(4);
  });
});
