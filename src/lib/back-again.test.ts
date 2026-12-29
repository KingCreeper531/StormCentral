import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { qk } from "@/hooks/queries";
import { useAppStore } from "@/store/app-store";
import { HttpError } from "./api/http-error";
import { watchForLine } from "./back-again";

/** Whether there's a line, and what comes over it. */
let line: "none" | "silent" | "our server is down" | "good";
let asked: string[];
let woke: number;
let client: QueryClient;
let stops: (() => void)[];
let doc: EventTarget & { hidden: boolean };

/** AbortSignal.timeout() by the test's clock. */
function late(ms: number): AbortSignal {
  const c = new AbortController();
  setTimeout(() => c.abort(), ms);
  return c.signal;
}
/** Takes the question and says nothing, as most dead zones do: until the page gives up. */
const silence = (signal?: AbortSignal | null) => new Promise<never>((_, no) => signal?.addEventListener("abort", () => no(new DOMException("late", "TimeoutError"))));
const answers = <T>(name: string, data: T) => async ({ signal }: { signal: AbortSignal }) => {
  asked.push(name);
  if (line === "silent") return silence(AbortSignal.any([signal, late(15_000)]));
  if (line === "none") throw new TypeError("Failed to fetch");
  return data;
};
/** The page has this question on screen, and asks it again only every ten minutes: what comes sooner is the watcher's doing. */
const shows = (queryKey: readonly unknown[], name: string) => stops.push(new QueryObserver(client, { queryKey, queryFn: answers(name, { alerts: [] }), refetchInterval: 600_000, retry: false }).subscribe(() => {}));
const place = () => qk.localAlerts(useAppStore.getState().location);
const cut = async () => {
  line = "none";
  await client.refetchQueries({ type: "active" });
  asked = [];
};

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 28, 18) });
  [line, asked, woke, stops] = ["good", [], 0, []];
  doc = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("document", doc);
  const win = new EventTarget();
  win.addEventListener("online", () => woke++);
  vi.stubGlobal("window", win);
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("fetch", async (url: string, { signal }: RequestInit) => {
    asked.push(url);
    if (line === "silent") return silence(signal);
    if (line === "none") throw new TypeError("Failed to fetch");
    return new Response(null, { status: line === "good" ? 200 : 521 });
  });
  vi.spyOn(AbortSignal, "timeout").mockImplementation(late);
  client = new QueryClient();
  shows(place(), "warnings");
  shows(["noaa-times", "conus"], "radar");
  await vi.advanceTimersByTimeAsync(10);
  stops.push(watchForLine(client));
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const stop of stops) stop();
  client.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// The waits are thrown by dice, a quarter more or less, so that not everybody asks at once. Here with the lowest throw and the
// highest: what holds for both isn't a matter of luck.
describe.each([["shortest", 0], ["longest", 1 - 1e-9]])("with the %s waits", (_, dice) => {
  beforeEach(() => void vi.spyOn(Math, "random").mockReturnValue(dice));

  it("has everything catch up within seconds of the line's return, the warnings first, though the phone never said that it was gone", async () => {
    await cut();
    await vi.advanceTimersByTimeAsync(90_000);
    expect(new Set(asked)).toEqual(new Set(["/api/health"]));
    expect(client.getQueryState(place())!.status).toBe("error");
    [line, asked] = ["good", []];
    await vi.advanceTimersByTimeAsync(12_600);
    expect(asked).toEqual(["/api/health", "warnings", "radar"]);
    expect(woke).toBe(1);
    expect(client.getQueryState(place())!.status).toBe("success");
    // And then it's quiet.
    asked = [];
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toEqual([]);
  });

  it("comes back within a few seconds after a short hole", async () => {
    await cut();
    line = "good";
    await vi.advanceTimersByTimeAsync(2_600);
    expect(asked).toEqual(["/api/health", "warnings", "radar"]);
  });

  it("takes any answer for a line, also that our server is down", async () => {
    await cut();
    line = "our server is down";
    await vi.advanceTimersByTimeAsync(2_600);
    expect(asked).toContain("warnings");
  });

  it("asks nothing more when somebody has answered, if only with an error: thousands of pages would press a server in trouble", async () => {
    asked = [];
    client.getQueryCache().find({ queryKey: place() })!.setState({ status: "error", error: new HttpError("busy", 503, "/api/alerts"), fetchStatus: "idle" });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toEqual([]);
  });

  it("spares the battery: nothing while nobody looks, or while the phone knows of no connection, and less after ten minutes", async () => {
    await cut();
    doc.hidden = true;
    await vi.advanceTimersByTimeAsync(5_000);
    asked = [];
    await vi.advanceTimersByTimeAsync(120_000);
    expect(asked).toEqual([]);
    doc.hidden = false;
    doc.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(asked.length).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    asked = [];
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(asked.filter((u) => u === "/api/health").length).toBeLessThan(15);
  });

  it("has the radar look too, once, so that it says how old it is: its own turn comes only every minute or two", async () => {
    await vi.advanceTimersByTimeAsync(30_000);
    line = "none";
    await client.refetchQueries({ queryKey: place() });
    asked = [];
    await vi.advanceTimersByTimeAsync(2_600);
    expect(asked).toEqual(["/api/health", "radar"]);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(asked.filter((a) => a === "radar")).toHaveLength(1);
  });

  it("notices a line that was gone before it began to watch", async () => {
    await cut();
    stops.pop()!();
    stops.push(watchForLine(client));
    line = "good";
    await vi.advanceTimersByTimeAsync(2_600);
    expect(client.getQueryState(place())!.status).toBe("success");
  });

  it("lets the radar's question run out where nothing answers: always asked anew it would never fail, and nobody would hear how old it is", async () => {
    await vi.advanceTimersByTimeAsync(30_000);
    line = "silent";
    void client.refetchQueries({ queryKey: place() });
    asked = [];
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked.filter((a) => a === "/api/health").length).toBeGreaterThan(2);
    expect(asked.filter((a) => a === "radar")).toHaveLength(1);
    expect(client.getQueryState(["noaa-times", "conus"])!.status).toBe("error");
    // And the line's return is still noticed: at the latest once an open question is given up (4 s) and the longest wait is over.
    line = "good";
    await vi.advanceTimersByTimeAsync(16_600);
    expect(client.getQueryState(["noaa-times", "conus"])!.status).toBe("success");
  });
});
