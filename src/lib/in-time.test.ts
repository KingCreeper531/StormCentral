import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inTime } from "./in-time";

describe("inTime", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("has the code when it comes, and null when it can't be loaded", async () => {
    expect(await inTime(async () => "code")()).toBe("code");
    expect(await inTime(() => Promise.reject(new Error("gone")))()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("waits for code that hangs only once, and has it again once it's there", async () => {
    let arrive: (code: string) => void = () => {};
    const file = new Promise<string>((ok) => (arrive = ok));
    const code = inTime(() => file, 5_000);
    const said: unknown[] = [];
    void code().then((m) => said.push(m));
    await vi.advanceTimersByTimeAsync(4_999);
    expect(said).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(said).toEqual([null]);
    void code().then((m) => said.push(m));
    await vi.advanceTimersByTimeAsync(0);
    expect(said).toEqual([null, null]);
    arrive("code");
    expect(await code()).toBe("code");
    // It isn't late any more: a slow answer gets its time again.
    expect(vi.getTimerCount()).toBe(0);
  });
});
