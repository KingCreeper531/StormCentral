import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cached } from "./cache";

const MIN = 60_000;
let n = 0;
/** A key of its own per test: the cache is shared by the whole process. */
const key = () => `cache-test:${n++}`;
const down = vi.fn(async () => {
  throw new Error("down");
});

beforeEach(() => vi.useFakeTimers({ now: Date.UTC(2026, 11, 21) }));
afterEach(() => {
  vi.useRealTimers();
  down.mockClear();
});

describe("cached", () => {
  it("shares one request between callers and keeps the value for its lifetime", async () => {
    const k = key();
    const load = vi.fn(async () => "a");
    expect(await Promise.all([cached(k, MIN, load), cached(k, MIN, load)])).toEqual(["a", "a"]);
    vi.advanceTimersByTime(MIN - 1);
    await cached(k, MIN, load);
    expect(load).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    await cached(k, MIN, load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("serves the old value while the source fails, asking it again only every 15 seconds", async () => {
    const k = key();
    await cached(k, MIN, async () => "old");
    vi.advanceTimersByTime(MIN);
    for (let i = 0; i < 5; i++) expect(await cached(k, MIN, down)).toBe("old");
    expect(down).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(15_000);
    expect(await cached(k, MIN, down)).toBe("old");
    expect(down).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(15_000);
    expect(await cached(k, MIN, async () => "new")).toBe("new");
  });

  it("stops passing off old data as current once it's past staleMs", async () => {
    const k = key();
    const opts = { staleMs: 3 * MIN };
    await cached(k, MIN, async () => "old", opts);
    vi.advanceTimersByTime(3 * MIN);
    expect(await cached(k, MIN, down, opts)).toBe("old");
    vi.advanceTimersByTime(MIN);
    await expect(cached(k, MIN, down, opts)).rejects.toThrow("down");
  });

  it("never serves an old value with staleMs 0", async () => {
    const k = key();
    await cached(k, MIN, async () => "old", { staleMs: 0 });
    vi.advanceTimersByTime(MIN);
    await expect(cached(k, MIN, down, { staleMs: 0 })).rejects.toThrow("down");
  });
});
