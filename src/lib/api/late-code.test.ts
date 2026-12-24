import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The file with the feeds hangs: it never comes, and never fails either. */
vi.mock("../feeds/browser", () => new Promise(() => {}));
const { getJson } = await import("./http");

describe("a place's warnings while the code that reads them hangs", () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("come from our server after five seconds, and at once the next time", async () => {
    const list = { alerts: [{ id: "tornado" }] };
    const fetch = vi.fn<(url: string) => Promise<Response>>(async () => Response.json(list));
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", fetch);
    const url = "/api/alerts?lat=35.47&lon=-97.52";
    const first = getJson(url);
    await vi.advanceTimersByTimeAsync(4_900);
    expect(fetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(await first).toEqual(list);
    expect(fetch.mock.calls[0]![0]).toBe(url);
    const next = getJson(url);
    await vi.advanceTimersByTimeAsync(0);
    expect(await next).toEqual(list);
  });
});
