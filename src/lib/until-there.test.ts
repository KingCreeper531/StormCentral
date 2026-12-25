import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askAgain, untilThere } from "./until-there";

const device = { onLine: true };
let page: EventTarget;
let tries: number;
let there: boolean;
const load = untilThere(async () => {
  tries++;
  if (!there) throw new Error("ChunkLoadError");
  return "code";
});

beforeEach(() => {
  vi.useFakeTimers();
  page = new EventTarget();
  tries = 0;
  there = false;
  vi.stubGlobal("addEventListener", page.addEventListener.bind(page));
  vi.stubGlobal("removeEventListener", page.removeEventListener.bind(page));
  vi.stubGlobal("navigator", device);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a file that didn't come", () => {
  it("isn't asked for again and again without a connection, and comes the moment it's back", async () => {
    device.onLine = false;
    const got = load();
    await vi.advanceTimersByTimeAsync(59_000);
    expect(tries).toBe(1);
    device.onLine = there = true;
    page.dispatchEvent(new Event("online"));
    await expect(got).resolves.toBe("code");
    expect(tries).toBe(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("is asked for when somebody comes back to the page, though the device still says it has no connection", async () => {
    device.onLine = false;
    const doc = Object.assign(new EventTarget(), { hidden: true });
    vi.stubGlobal("document", doc);
    const got = load();
    await vi.advanceTimersByTimeAsync(5000);
    doc.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(tries).toBe(1);
    there = true;
    doc.hidden = false;
    doc.dispatchEvent(new Event("visibilitychange"));
    await expect(got).resolves.toBe("code");
    expect(tries).toBe(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("comes within a minute when the device is wrong about having no connection", async () => {
    device.onLine = false;
    const got = load();
    await vi.advanceTimersByTimeAsync(10_000);
    there = true;
    await vi.advanceTimersByTimeAsync(50_000);
    await expect(got).resolves.toBe("code");
  });

  it("is asked for quickly again when the first try after the connection is back fails", async () => {
    device.onLine = false;
    const got = load();
    await vi.advanceTimersByTimeAsync(200_000);
    device.onLine = true;
    page.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(0);
    there = true;
    await vi.advanceTimersByTimeAsync(1000);
    await expect(got).resolves.toBe("code");
  });

  it("is asked for every four seconds with a connection, while our server doesn't answer", async () => {
    device.onLine = true;
    const got = load();
    await vi.advanceTimersByTimeAsync(3500);
    const before = tries;
    await vi.advanceTimersByTimeAsync(40_000);
    expect(tries - before).toBe(10);
    there = true;
    await vi.advanceTimersByTimeAsync(4000);
    await expect(got).resolves.toBe("code");
  });

  it("isn't asked for any more once it's called off", async () => {
    for (const onLine of [true, false]) {
      device.onLine = onLine;
      const ask = vi.fn();
      askAgain(ask, 4000)();
      page.dispatchEvent(new Event("online"));
      await vi.advanceTimersByTimeAsync(120_000);
      expect(ask).not.toHaveBeenCalled();
    }
  });
});
