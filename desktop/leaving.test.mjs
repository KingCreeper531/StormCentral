// @ts-check
import { expect, it, vi } from "vitest";
import { createLeaving } from "./leaving.mjs";

it("stays when a shutdown is called off, and leaves when the app really ends", () => {
  vi.useFakeTimers();
  try {
    const leaving = createLeaving();
    leaving.perhaps();
    expect(leaving.is()).toBe(true);
    vi.advanceTimersByTime(59_000);
    // Asked again: the minute starts anew.
    leaving.perhaps();
    vi.advanceTimersByTime(59_000);
    expect(leaving.is()).toBe(true);
    vi.advanceTimersByTime(2_000);
    expect(leaving.is()).toBe(false);
    leaving.perhaps();
    leaving.now();
    leaving.perhaps();
    vi.advanceTimersByTime(3_600_000);
    expect(leaving.is()).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});
