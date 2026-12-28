import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isTransient, retryDelay, HttpError } from "@/lib/api/http";
import { isModeId } from "./registry";
import { pollAgain } from "./poll-again";

const MIN = 60_000;

describe("pollAgain", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", { addEventListener() {}, removeEventListener() {} }); // the query library decides at import whether it runs in a page
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** One open page with the app's own retries; `answer` is asked each time. */
  async function page(answer: () => object) {
    const { QueryClient, QueryObserver } = await import("@tanstack/query-core");
    const queryFn = vi.fn(async (): Promise<{ refreshing?: true }> => answer());
    const client = new QueryClient({ defaultOptions: { queries: { retry: (n, err) => n < 4 && isTransient(err), retryDelay } } });
    const stop = new QueryObserver(client, { queryKey: ["rivers"], queryFn, refetchInterval: (q) => pollAgain(10 * MIN, q.state) }).subscribe(() => {});
    await vi.advanceTimersByTimeAsync(1_000);
    return { queryFn, stop: () => (stop(), client.clear()) };
  }

  it("asks again after 10 seconds when the answer was an older copy, then at its usual pace", async () => {
    let first = true;
    const p = await page(() => (first ? ((first = false), { refreshing: true }) : {}));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(p.queryFn).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(9 * MIN);
    expect(p.queryFn).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(MIN);
    expect(p.queryFn).toHaveBeenCalledTimes(3);
    p.stop();
  });

  it("goes back to its usual pace while our server can't be reached, whatever the last answer was", async () => {
    let up = true;
    const p = await page(() => {
      if (!up) throw new HttpError("Bad gateway", 502);
      return { refreshing: true };
    });
    up = false;
    p.queryFn.mockClear();
    await vi.advanceTimersByTimeAsync(30 * MIN);
    // A handful of tries each time it asks, every ten minutes: not one every few seconds.
    expect(p.queryFn.mock.calls.length).toBeLessThanOrEqual(20);
    up = true;
    await vi.advanceTimersByTimeAsync(10 * MIN);
    p.queryFn.mockClear();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(p.queryFn).toHaveBeenCalledTimes(1);
    p.stop();
  });

  it("doesn't ask at all in a mode without gauges", () => {
    expect(pollAgain(undefined, { status: "success", data: { refreshing: true } })).toBe(false);
  });
});

it("every link into the app names a mode there is: \"/?mode=radar\" opened Daily behind the word Radar", () => {
  const src = path.resolve(import.meta.dirname, "..");
  const links = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))
    .flatMap((f) => [...readFileSync(path.join(src, f), "utf8").matchAll(/[?&]mode=([a-z]+)/g)].map((m) => ({ f, mode: m[1] })));
  expect(links.length).toBeGreaterThan(3);
  expect(links.filter((x) => !isModeId(x.mode))).toEqual([]);
});
