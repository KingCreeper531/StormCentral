import { afterEach, describe, expect, it, vi } from "vitest";
import { look, plan, stillNews, type Cache } from "./retry";

const at = (s: string) => Date.parse(s);
let n = 0;
const cache = (key: string, created_at: string): Cache => ({ id: ++n, key, created_at });

describe("making a video again when no voice could read it", () => {
  it("starts the kind again every hour until it's posted", () => {
    const m = cache("shorts-retry-snow-2026-12-22-101", "2026-12-22T14:58:00Z");
    expect(plan([m], at("2026-12-22T15:25:00Z"))).toEqual({ retry: ["snow"], lost: [], drop: [] });
    expect(plan([m], at("2026-12-22T21:25:00Z"))).toEqual({ retry: ["snow"], lost: [], drop: [] });
    const posted = cache("shorts-posted-et-snow-2026-12-22", "2026-12-22T21:31:00Z");
    expect(plan([m, posted], at("2026-12-22T22:25:00Z"))).toEqual({ retry: [], lost: [], drop: [m.id] });
  });

  it("lets go of it once a later try found no news", () => {
    const m = cache("shorts-retry-snow-2026-12-26-101", "2026-12-26T14:58:00Z");
    const quiet = cache("shorts-posted-et-snow-2026-12-26-quiet-102", "2026-12-26T15:31:00Z");
    expect(plan([m, quiet], at("2026-12-26T16:25:00Z"))).toEqual({ retry: [], lost: [], drop: [m.id] });
    // The next day's trouble is its own.
    const next = cache("shorts-retry-snow-2026-12-27-103", "2026-12-27T14:58:00Z");
    expect(plan([next, quiet], at("2026-12-27T15:25:00Z")).retry).toEqual(["snow"]);
  });

  it("starts a kind once however often it failed, and isn't stopped by yesterday's post", () => {
    const a = cache("shorts-retry-outlook-2026-12-22-101", "2026-12-22T14:20:00Z");
    const b = cache("shorts-retry-outlook-2026-12-22-102", "2026-12-22T15:30:00Z");
    const yesterday = cache("shorts-posted-et-outlook-2026-12-21", "2026-12-21T14:20:00Z");
    expect(plan([a, b, yesterday], at("2026-12-22T16:25:00Z"))).toEqual({ retry: ["outlook"], lost: [], drop: [a.id] });
  });

  it("stops when the news is old", () => {
    // 5 PM Eastern for the morning outlook and the week ahead; the end of the day for the others.
    expect(stillNews("outlook", "2026-12-22", at("2026-12-22T21:25:00Z"))).toBe(true);
    expect(stillNews("outlook", "2026-12-22", at("2026-12-22T22:25:00Z"))).toBe(false);
    expect(stillNews("weekly", "2026-12-20", at("2026-12-20T21:25:00Z"))).toBe(true);
    expect(stillNews("weekly", "2026-12-20", at("2026-12-21T00:25:00Z"))).toBe(false);
    expect(stillNews("snow", "2026-12-22", at("2026-12-23T04:25:00Z"))).toBe(true);
    expect(stillNews("snow", "2026-12-22", at("2026-12-23T05:25:00Z"))).toBe(false);
    // A lesson keeps for its week, a seasonal outlook for three days.
    expect(stillNews("lesson", "2026-12-23", at("2026-12-28T18:25:00Z"))).toBe(true);
    expect(stillNews("lesson", "2026-12-23", at("2026-12-30T18:25:00Z"))).toBe(false);
    const s = cache("shorts-retry-seasonal-2026-12-101", "2026-12-17T15:10:00Z");
    expect(plan([s], at("2026-12-19T15:25:00Z")).retry).toEqual(["seasonal"]);
    expect(plan([s], at("2026-12-21T15:25:00Z"))).toEqual({ retry: [], lost: ["seasonal of 2026-12"], drop: [s.id] });
  });

  it("never makes a new day's recap out of last night's, even when the last try ended after 12Z", () => {
    // Dec 22's storm day ended at 12Z on the 23rd; that try started at 11:50 and gave up at 12:10.
    const m = cache("shorts-retry-recap-2026-12-22-101", "2026-12-23T12:10:00Z");
    expect(plan([m], at("2026-12-23T12:25:00Z"))).toEqual({ retry: [], lost: ["recap of 2026-12-22"], drop: [m.id] });
    expect(plan([m], at("2026-12-23T11:25:00Z")).retry).toEqual(["recap"]);
    // Nor starts one so late that the new run falls in the next day.
    expect(plan([m], at("2026-12-23T11:55:00Z")).retry).toEqual([]);
  });

  it("clears markers it can't read", () => {
    const m = cache("shorts-retry-snow-101", "2026-12-22T14:58:00Z");
    expect(plan([m], at("2026-12-22T15:25:00Z"))).toEqual({ retry: [], lost: [], drop: [m.id] });
  });
});

describe("asking GitHub", () => {
  const now = "2026-12-22T16:25:00Z";
  const markers = [
    cache("shorts-retry-snow-2026-12-22-101", "2026-12-22T14:58:00Z"),
    cache("shorts-retry-fire-2026-12-22-102", "2026-12-22T15:10:00Z"),
    cache("shorts-retry-recap-2026-12-20-103", "2026-12-21T04:10:00Z"),
    cache("shorts-retry-lesson-104", "2026-12-21T04:10:00Z"),
  ];
  /** GitHub's API, answering `status` to what `fails` picks; `asked` is what it was asked to do. */
  const github = (fails: (method: string, what: string) => number | undefined) => {
    const asked: string[] = [];
    const ask = async (url: string, init: RequestInit) => {
      const [method, body] = [init.method!, String(init.body ?? "")];
      const what = url.replace(/.*\/actions\//, "") + body;
      const status = fails(method, what);
      if (method !== "GET") asked.push(`${method} ${/"kind":"(\w+)"/.exec(body)?.[1] ?? markers.find((m) => what.endsWith(`/${m.id}`))?.key.split("-")[2]}`);
      if (status) return new Response("Bad gateway", { status });
      if (method !== "GET") return new Response(null, { status: 204 });
      return Response.json({ actions_caches: what.includes("shorts-retry-") ? markers : [] });
    };
    return { asked, ask: ask as unknown as typeof fetch };
  };
  const go = async (fails: Parameters<typeof github>[0]) => {
    vi.useFakeTimers({ now: at(now), toFake: ["Date"] });
    const warned = vi.spyOn(console, "warn").mockClear().mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    const g = github(fails);
    const lost = await look({ GITHUB_REPOSITORY: "o/r" }, g.ask);
    return { lost, asked: g.asked, warnings: warned.mock.calls.map((c) => String(c[0])) };
  };
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("starts what's waiting, clears what's done, and names what never went up", async () => {
    expect(await go(() => undefined)).toEqual({ lost: ["recap of 2026-12-20"], asked: ["POST snow", "POST fire", "DELETE lesson", "DELETE recap"], warnings: [] });
  });

  it("leaves it to the next hour when GitHub doesn't answer, without a failed run", async () => {
    const list = await go((method) => (method === "GET" ? 502 : undefined));
    expect(list).toMatchObject({ lost: [], asked: [] });
    expect(list.warnings).toEqual([expect.stringMatching(/^::warning::Couldn't look .*502/)]);
    // One kind that can't be started doesn't stop the others.
    const start = await go((method, what) => (method === "POST" && what.includes("snow") ? 502 : undefined));
    expect(start.asked).toEqual(["POST snow", "POST fire", "DELETE lesson", "DELETE recap"]);
    expect(start.warnings).toEqual([expect.stringMatching(/^::warning::Couldn't start snow.*502/)]);
  });

  it("doesn't mind a marker that's gone already", async () => {
    const r = await go((method) => (method === "DELETE" ? 404 : undefined));
    expect(r).toMatchObject({ lost: ["recap of 2026-12-20"], warnings: [] });
  });
});
