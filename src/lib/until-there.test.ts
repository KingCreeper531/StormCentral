import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const device = { onLine: true };
let page: EventTarget;
let server: boolean;
let questions: number[];
let start: number;
let lib: typeof import("./until-there");
const s = (n: number) => vi.advanceTimersByTimeAsync(n * 1000);
/** A part of the page: its file is asked for, and when that fails, again. */
const part = (urgent = false) => {
  const p = { asked: 0, there: false, off: () => {} };
  const ask = () => {
    p.asked++;
    if (server) p.there = true;
    else p.off = lib.askAgain(ask, urgent);
  };
  ask();
  return p;
};

beforeEach(async () => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.resetModules();
  page = new EventTarget();
  [device.onLine, server, questions, start] = [true, false, [], Date.now()];
  vi.stubGlobal("addEventListener", page.addEventListener.bind(page));
  vi.stubGlobal("removeEventListener", page.removeEventListener.bind(page));
  vi.stubGlobal("navigator", device);
  vi.stubGlobal("fetch", async () => {
    questions.push((Date.now() - start) / 1000);
    if (!server) throw new TypeError("Failed to fetch");
    return new Response(null);
  });
  lib = await import("./until-there");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("files that didn't come", () => {
  it("cost our server one small question for all of them, less often each time", async () => {
    const parts = Array.from({ length: 9 }, () => part());
    await s(134);
    expect(questions).toEqual([5, 15, 35, 75]);
    expect(parts.map((p) => p.asked)).toEqual(Array(9).fill(1));
    server = true;
    await s(1);
    expect(questions).toEqual([5, 15, 35, 75, 135]);
    expect(parts.every((p) => p.there)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("aren't asked for by every page in the same second", async () => {
    vi.mocked(Math.random).mockReturnValue(0);
    part();
    await s(4);
    expect(questions).toEqual([3.75]);
  });

  it("are asked for now and then even while the small question fails: that alone may be broken", async () => {
    const p = part();
    await s(200);
    expect(p.asked).toBe(2);
  });

  it("wait for no more than about 20 seconds when one tells of a warning", async () => {
    const [other, warning] = [part(), part(true)];
    await s(76);
    expect(questions).toEqual([5, 15, 35, 55, 75]);
    // It's asked for itself each time: the small question may be all that's broken.
    expect([other.asked, warning.asked]).toEqual([1, 6]);
  });

  it("come though the small question fails, when they tell of a warning", async () => {
    const p = part(true);
    vi.stubGlobal("fetch", async () => new Response(null, { status: 503 }));
    await s(5);
    server = true;
    await s(10);
    expect(p.there).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    // Nor is it held up by a small question that is never answered.
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    server = false;
    const [, next] = [part(), part(true)];
    await s(60);
    server = true;
    await s(20);
    expect(next.there).toBe(true);
  });

  it("begin with the short waits at the next outage", async () => {
    part();
    await s(76);
    server = true;
    await s(61);
    server = false;
    await s(400);
    [questions, start] = [[], Date.now()];
    part();
    await s(16);
    expect(questions).toEqual([5, 15]);
  });

  it("aren't asked for any more once they're called off", async () => {
    for (const onLine of [true, false]) {
      device.onLine = onLine;
      const p = part();
      p.off();
      page.dispatchEvent(new Event("online"));
      await s(200);
      expect([p.asked, questions]).toEqual([1, []]);
      expect(vi.getTimerCount()).toBe(0);
    }
  });

  it("come the moment the connection is back, also when the device never said that it was gone", async () => {
    for (const onLine of [true, false]) {
      [device.onLine, server] = [onLine, false];
      const p = part();
      await s(3);
      device.onLine = server = true;
      page.dispatchEvent(new Event("online"));
      expect(p.there).toBe(true);
    }
  });

  it("come when somebody comes back to the page, though the device still says it has no connection", async () => {
    device.onLine = false;
    const doc = Object.assign(new EventTarget(), { hidden: true });
    vi.stubGlobal("document", doc);
    const p = part();
    server = true;
    doc.dispatchEvent(new Event("visibilitychange"));
    await s(0);
    expect(p.there).toBe(false);
    doc.hidden = false;
    doc.dispatchEvent(new Event("visibilitychange"));
    await s(0);
    expect(p.there).toBe(true);
  });

  it("come within a minute when the device is wrong about having no connection", async () => {
    device.onLine = false;
    const p = part();
    server = true;
    await s(59);
    expect(p.there).toBe(false);
    await s(1);
    expect(p.there).toBe(true);
  });
});

it("code that's wanted with every question is asked for with the other missing files, or when a question can't wait", async () => {
  let tries = 0;
  const get = lib.held(async () => {
    tries++;
    if (!server) throw new Error("ChunkLoadError");
    return "code";
  });
  for (let i = 0; i < 5; i++) await expect(get()).rejects.toThrow("ChunkLoadError");
  expect(tries).toBe(1);
  await expect(get(true)).rejects.toThrow();
  expect(tries).toBe(1);
  await s(10);
  await expect(get(true)).rejects.toThrow();
  expect(tries).toBe(2);
  server = true;
  await expect(get()).rejects.toThrow();
  await s(10);
  await expect(get()).resolves.toBe("code");
  expect([tries, questions]).toEqual([3, []]);
  // One that couldn't wait has brought it for all.
  server = false;
  await expect(get()).rejects.toThrow();
  server = true;
  vi.setSystemTime(Date.now() + 10_000);
  await get(true);
  await expect(get()).resolves.toBe("code");
});

describe("code the app can't do without", () => {
  let tries: number;
  const get = (urgent = false) =>
    lib.untilThere(async () => {
      tries++;
      if (!server) throw new Error("ChunkLoadError");
      return "code";
    }, urgent)();
  beforeEach(() => void (tries = 0));

  it("is asked for quickly again after a connection that dropped for a moment", async () => {
    const got = get();
    await s(0.4);
    server = true;
    await s(0.1);
    await expect(got).resolves.toBe("code");
    expect([tries, questions]).toEqual([2, []]);
  });

  it("then waits with the others, and doesn't give up", async () => {
    const got = get();
    await s(3.5);
    expect(tries).toBe(4);
    await s(130);
    expect(tries).toBe(4);
    expect(questions).toHaveLength(4);
    server = true;
    await s(60);
    await expect(got).resolves.toBe("code");
  });

  it("isn't asked for without a connection, and quickly again when the first try after it's back fails", async () => {
    device.onLine = false;
    const got = get();
    await s(50);
    expect(tries).toBe(1);
    device.onLine = true;
    page.dispatchEvent(new Event("online"));
    await s(0);
    expect(tries).toBe(2);
    server = true;
    await s(0.5);
    await expect(got).resolves.toBe("code");
  });
});
