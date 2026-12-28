import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cached, keepWarm, refreshing } from "./cache";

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

  describe("behindMs", () => {
    const opts = { behindMs: 2 * MIN };
    const slow = (v: string) => vi.fn(() => new Promise<string>((r) => setTimeout(() => r(v), 5_000)));

    it("answers at once with the older copy while one refresh runs behind it", async () => {
      const k = key();
      await cached(k, MIN, async () => "old", opts);
      expect(refreshing(k)).toBe(false);
      vi.advanceTimersByTime(MIN);
      const load = slow("new");
      expect(await cached(k, MIN, load, opts)).toBe("old");
      expect(refreshing(k)).toBe(true);
      expect(await cached(k, MIN, load, opts)).toBe("old");
      await vi.advanceTimersByTimeAsync(5_000);
      expect(load).toHaveBeenCalledTimes(1);
      expect(refreshing(k)).toBe(false);
      expect(await cached(k, MIN, down, opts)).toBe("new");
    });

    it("waits for the source once the copy is older than that", async () => {
      const k = key();
      await cached(k, MIN, async () => "old", opts);
      vi.advanceTimersByTime(3 * MIN);
      const p = cached(k, MIN, slow("new"), opts);
      await vi.advanceTimersByTimeAsync(5_000);
      expect(await p).toBe("new");
    });

    it("is never longer than an old copy may stand in for a failed refresh", async () => {
      const k = key();
      const short = { behindMs: 60 * MIN, staleMs: MIN };
      await cached(k, MIN, async () => "old", short);
      vi.advanceTimersByTime(2 * MIN);
      await expect(cached(k, MIN, down, short)).rejects.toThrow("down");
    });

    it("keeps a failed refresh to itself, and promises a newer copy only while the next one is on its way", async () => {
      const k = key();
      await cached(k, MIN, async () => "old", opts);
      vi.advanceTimersByTime(MIN);
      expect(await cached(k, MIN, down, opts)).toBe("old");
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await cached(k, MIN, down, opts)).toBe("old");
      expect(refreshing(k)).toBe(false);
      // The source works again: the earlier failure says nothing about this try.
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await cached(k, MIN, slow("new"), opts)).toBe("old");
      expect(refreshing(k)).toBe(true);
      await vi.advanceTimersByTimeAsync(5_000);
      expect(await cached(k, MIN, down, opts)).toBe("new");
      expect(down).toHaveBeenCalledTimes(1);
    });

    it("is for the server: a browser shows its last answer itself while it asks", async () => {
      vi.stubGlobal("window", {});
      const k = key();
      await cached(k, MIN, async () => "old", opts);
      vi.advanceTimersByTime(MIN);
      expect(await cached(k, MIN, async () => "new", opts)).toBe("new");
      vi.unstubAllGlobals();
    });
  });

  describe("a source that hangs", () => {
    const hangs = () => new Promise<string>(() => {});

    it("keeps nobody longer than 12 seconds while the copy may still stand in, and the next ones not at all", async () => {
      const k = key();
      const opts = { staleMs: 3 * MIN };
      await cached(k, MIN, async () => "old", opts);
      vi.advanceTimersByTime(MIN);
      const load = vi.fn(hangs);
      const first = cached(k, MIN, load, opts);
      await vi.advanceTimersByTimeAsync(12_000);
      expect(await first).toBe("old");
      expect(await cached(k, MIN, load, opts)).toBe("old");
      expect(load).toHaveBeenCalledTimes(1);
    });

    it("keeps them only a moment each time after that, until it answers again", async () => {
      const k = key();
      const opts = { staleMs: 5 * MIN };
      const fails = () => new Promise<string>((_, no) => setTimeout(() => no(new Error("timeout")), 20_000));
      await cached(k, MIN, async () => "old", opts);
      vi.advanceTimersByTime(MIN);
      const first = cached(k, MIN, fails, opts);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(await first).toBe("old");
      vi.advanceTimersByTime(15_000);
      const second = cached(k, MIN, fails, opts);
      await vi.advanceTimersByTimeAsync(500);
      expect(await second).toBe("old");
      await vi.advanceTimersByTimeAsync(35_000);
      expect(await cached(k, MIN, async () => "new", opts)).toBe("new");
      // Forgotten: a slow answer is waited for again.
      vi.advanceTimersByTime(MIN);
      const slow = cached(k, MIN, () => new Promise<string>((r) => setTimeout(() => r("newer"), 5_000)), opts);
      await vi.advanceTimersByTimeAsync(5_000);
      expect(await slow).toBe("newer");
    });

    it("waits for one that is only slow: what's new counts more than being quick", async () => {
      const k = key();
      await cached(k, MIN, async () => "old");
      vi.advanceTimersByTime(MIN);
      const p = cached(k, MIN, () => new Promise((r) => setTimeout(() => r("new"), 11_000)));
      await vi.advanceTimersByTimeAsync(11_000);
      expect(await p).toBe("new");
    });

    it("never makes the copy last longer than `staleMs`", async () => {
      const k = key();
      const opts = { staleMs: 3 * MIN };
      await cached(k, MIN, async () => "old", opts);
      vi.advanceTimersByTime(4 * MIN);
      const answered = vi.fn();
      void cached(k, MIN, hangs, opts).then(answered);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(answered).not.toHaveBeenCalled();
    });

    it("gives the new answer when it comes in time, and keeps it when it comes late", async () => {
      const k = key();
      await cached(k, MIN, async () => "old");
      vi.advanceTimersByTime(MIN);
      const p = cached(k, MIN, () => new Promise((r) => setTimeout(() => r("new"), 14_000)));
      await vi.advanceTimersByTimeAsync(12_000);
      expect(await p).toBe("old");
      await vi.advanceTimersByTimeAsync(2_000);
      expect(await cached(k, MIN, down)).toBe("new");
      expect(down).not.toHaveBeenCalled();
    });
  });

  it("lets go of the place that was asked for longest ago, not of one that somebody still comes for", async () => {
    const asked = vi.fn(async (n: number) => n);
    const ask = (n: number) => cached(`recent-test:${n}`, 60 * MIN, () => asked(n));
    for (let n = 0; n < 250; n++) await ask(n);
    await ask(0);
    await ask(250);
    asked.mockClear();
    for (const n of [0, 2, 249, 250]) await ask(n);
    expect(asked).not.toHaveBeenCalled();
    await ask(1);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it("keeps what everybody shares when thousands of places are asked for", async () => {
    const kind = key().replace(/\d/g, "x");
    await cached(`${kind}:national`, MIN, async () => "warnings");
    for (let i = 0; i < 1_000; i++) await cached(`${kind}:${i}`, MIN, async () => i);
    vi.advanceTimersByTime(MIN);
    expect(await cached(`${kind}:national`, MIN, down)).toBe("warnings");
  });
});

describe("an entry kept warm", () => {
  const opts = { aheadMs: 20_000, staleMs: 3 * MIN };
  beforeEach(() => keepWarm());
  afterEach(() => keepWarm(false));
  /** A source that takes a second and says when it was asked. */
  const slow = () =>
    vi.fn(async () => {
      const at = Date.now();
      await new Promise((r) => setTimeout(r, 1_000));
      return at;
    });

  it("is there at once for everyone after the first, and never older than its lifetime", async () => {
    const k = key();
    const load = slow();
    void cached(k, 45_000, load, opts);
    await vi.advanceTimersByTimeAsync(1_000);
    for (let i = 0; i < 300; i++) {
      await vi.advanceTimersByTimeAsync(1_000);
      let got: number | undefined;
      void cached(k, 45_000, load, opts).then((v) => (got = v));
      await vi.advanceTimersByTimeAsync(0); // no time passes: nobody waits
      expect(got, `second ${i}`).toBeDefined();
      expect(Date.now() - got!).toBeLessThanOrEqual(30_000); // 45 seconds and the source's own one, without this
    }
    expect(load.mock.calls.length).toBeLessThan(15);
  });

  it("goes on trying when the source fails, every 15 seconds, and lets the old one stand in no longer than before", async () => {
    const k = key();
    let works = true;
    const load = vi.fn(async () => (works ? "old" : down()));
    await cached(k, 45_000, load, opts);
    works = false;
    await vi.advanceTimersByTimeAsync(45_000 + 3 * MIN - 1_000);
    expect(await cached(k, 45_000, load, opts)).toBe("old");
    expect(load.mock.calls.length).toBeGreaterThanOrEqual(12);
    expect(load.mock.calls.length).toBeLessThanOrEqual(16);
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(cached(k, 45_000, load, opts)).rejects.toThrow("down");
  });

  it("is left alone 12 hours after somebody last asked", async () => {
    const k = key();
    const load = vi.fn(async () => "x");
    await cached(k, 45_000, load, opts);
    await vi.advanceTimersByTimeAsync(12 * 60 * MIN + MIN);
    const asked = load.mock.calls.length;
    expect(asked).toBeGreaterThan(1_000);
    await vi.advanceTimersByTimeAsync(60 * MIN);
    expect(load).toHaveBeenCalledTimes(asked);
  });

  it("isn't refreshed by itself where nobody said so: on a phone, or in the desktop app", async () => {
    keepWarm(false);
    const k = key();
    const load = vi.fn(async () => "x");
    await cached(k, 45_000, load, opts);
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
