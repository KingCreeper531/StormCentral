import { afterEach, describe, expect, it, vi } from "vitest";
import { hangs, watchPictures } from "./slow";

describe("a map that hangs without being moved", () => {
  afterEach(() => void vi.unstubAllGlobals());
  /** The page's pictures come `gap(i)` ms apart. How long it took until it was told, or null. */
  function told(gap: (i: number) => number, pictures = 5_000): number | null {
    let next: FrameRequestCallback | null = null;
    vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => ((next = f), 1));
    let at: number | null = null;
    let t = 0;
    watchPictures(() => (at = t));
    for (let i = 0; i < pictures && next && at === null; i++) {
      const f: FrameRequestCallback = next;
      next = null;
      f((t += gap(i)));
    }
    return at;
  }
  it("is told of within some seconds", () => {
    expect(told(() => 300)).toBeLessThan(6_000);
    expect(told(() => 900)).toBeLessThan(10_000);
    // A busy start of a quick one, and hiccups later on.
    expect(told((i) => (i < 5 ? 400 : 16))).toBeNull();
    expect(told((i) => (i % 60 ? 17 : 250))).toBeNull();
    expect(told(() => 33)).toBeNull();
    // Away for a while.
    expect(told((i) => (i % 3 ? 16 : 20_000))).toBeNull();
  });
  it("needs more than one long wait", () => expect(hangs([2_900, 1_500, 16])).toBe(false));
});
