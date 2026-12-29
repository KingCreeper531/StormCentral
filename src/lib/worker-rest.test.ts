import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { restWorker } from "./worker-rest";

let hidden = false;
let seen: (() => void)[] = [];
const show = (on: boolean) => {
  hidden = !on;
  seen.forEach((f) => f());
};

beforeEach(() => {
  vi.useFakeTimers();
  hidden = false;
  seen = [];
  vi.stubGlobal("document", {
    get hidden() {
      return hidden;
    },
    addEventListener: (_: string, f: () => void) => seen.push(f),
    removeEventListener: (_: string, f: () => void) => (seen = seen.filter((x) => x !== f)),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a worker with nothing to do", () => {
  it("goes after five minutes, counted from the last answer, and leaves nothing behind", () => {
    const end = vi.fn();
    const rest = restWorker(end, () => false);
    vi.advanceTimersByTime(4 * 60_000);
    rest.used();
    vi.advanceTimersByTime(4 * 60_000);
    expect(end).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(end).toHaveBeenCalledTimes(1);
    expect(seen).toHaveLength(0);
    vi.advanceTimersByTime(60 * 60_000);
    expect(end).toHaveBeenCalledTimes(1);
  });

  it("goes after one minute out of sight, not after a quick look elsewhere", () => {
    const end = vi.fn();
    restWorker(end, () => false);
    show(false);
    vi.advanceTimersByTime(30_000);
    show(true);
    vi.advanceTimersByTime(60_000);
    expect(end).not.toHaveBeenCalled();
    show(false);
    vi.advanceTimersByTime(60_000);
    expect(end).toHaveBeenCalledTimes(1);
  });

  it("is never stopped at work", () => {
    const end = vi.fn();
    let busy = true;
    restWorker(end, () => busy);
    show(false);
    vi.advanceTimersByTime(10 * 60_000);
    expect(end).not.toHaveBeenCalled();
    busy = false;
    vi.advanceTimersByTime(60_000);
    expect(end).toHaveBeenCalledTimes(1);
  });
});
