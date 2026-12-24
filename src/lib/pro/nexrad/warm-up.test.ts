import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unfoldSweep } from "./dealias";
import { madeUpTilt, WARM_UP, WhenIdle } from "./warm-up";

describe("getting the decode worker ready before anyone asks", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const idle = () => {
    const ran: string[] = [];
    return { ran, idle: new WhenIdle([() => ran.push("one"), () => ran.push("two")]) };
  };

  it("runs its steps once, one at a time, after the first picture and a quiet moment", () => {
    const { ran, idle: i } = idle();
    vi.advanceTimersByTime(10_000);
    i.begin();
    i.end();
    vi.advanceTimersByTime(10_000);
    // No picture yet: that job failed.
    expect(ran).toEqual([]);
    i.begin();
    i.end(true);
    vi.advanceTimersByTime(300);
    expect(ran).toEqual([]);
    vi.advanceTimersByTime(200);
    expect(ran).toEqual(["one"]);
    vi.advanceTimersByTime(60_000);
    expect(ran).toEqual(["one", "two"]);
    i.begin();
    i.end(true);
    vi.advanceTimersByTime(60_000);
    expect(ran).toEqual(["one", "two"]);
  });

  it("lets every real job go first, however many there are", () => {
    const { ran, idle: i } = idle();
    i.begin();
    i.begin();
    i.end(true);
    vi.advanceTimersByTime(60_000);
    expect(ran).toEqual([]);
    i.end(true);
    vi.advanceTimersByTime(350);
    // Another one just before the first step.
    i.begin();
    vi.advanceTimersByTime(60_000);
    expect(ran).toEqual([]);
    i.end(true);
    vi.advanceTimersByTime(450);
    // And one between the two.
    i.begin();
    vi.advanceTimersByTime(60_000);
    expect(ran).toEqual(["one"]);
  });

  it("leaves it when a real one did the same", () => {
    const { ran, idle: i } = idle();
    i.begin();
    i.drop();
    i.end(true);
    vi.advanceTimersByTime(60_000);
    expect(ran).toEqual([]);
  });

  it("unfolds a tilt that has folds", () => {
    const tilt = madeUpTilt(360, 300);
    expect(unfoldSweep(tilt)).not.toBe(tilt);
    for (const step of WARM_UP) step();
  });
});
