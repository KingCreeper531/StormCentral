import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BROWSER_FEED, HttpError } from "../api/http";
import { BROWSER_FEED_PATHS, browserFeed } from "./browser";
import type { AlertsResponse } from "../api/types";
import type { HazardsResponse } from "./hazards";
import { setUpstreamTransport } from "./upstream";

const fail = async () => {
  throw new TypeError("Failed to fetch");
};
afterEach(() => setUpstreamTransport(async () => ({})));

describe("the browser feeds", () => {
  it("are exactly the paths getJson sends to the browser runner", () => {
    for (const p of BROWSER_FEED_PATHS) {
      expect(BROWSER_FEED.test(p)).toBe(true);
      expect(BROWSER_FEED.test(`${p}?a=1`)).toBe(true);
    }
    for (const other of ["/api/news", "/api/alerts-extra", "/api/storm-reports?hours=6", "https://example.com/api/alerts"]) expect(BROWSER_FEED.test(other)).toBe(false);
  });
});

describe("browserFeed", () => {
  it("runs the feed in the browser when its sources can be read", async () => {
    setUpstreamTransport(async () => ({ features: [] }));
    const server = vi.fn();
    const res = await browserFeed<{ alerts: unknown[] }>("/api/alerts?lat=35.1&lon=-97.4", server);
    expect(res.alerts).toEqual([]);
    expect(server).not.toHaveBeenCalled();
  });

  it("keeps a warning that's in effect when this device's clock is far ahead, by when the NWS's list last changed", async () => {
    const at = Date.now();
    const iso = (min: number) => new Date(at + min * 60_000).toISOString();
    const listed = (id: string, ends: string) => ({ geometry: null, properties: { id, event: "Tornado Warning", messageType: "Alert", sent: iso(-1), ends, expires: ends } });
    setUpstreamTransport(async () => ({ features: [listed("now", iso(45)), listed("over", iso(-10))], updated: iso(-2) }));
    vi.useFakeTimers({ toFake: ["Date"], now: at });
    try {
      // Another point each time: an answer is kept for a minute.
      for (const [i, ahead] of [0, 60, 24 * 60].entries()) {
        vi.setSystemTime(at + ahead * 60_000);
        const res = await browserFeed<AlertsResponse>(`/api/alerts?lat=36.${i + 1}&lon=-97.4`, vi.fn());
        expect(res.alerts.map((a) => a.id), `${ahead} minutes ahead`).toEqual(["now"]);
        expect(res.listChanged).toBe(iso(-2));
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("falls back to the server when the browser can't read a source", async () => {
    setUpstreamTransport(fail);
    const server = vi.fn(async (url: string) => ({ from: "server", url }));
    expect(await browserFeed("/api/alerts?lat=40.1&lon=-74.2", server)).toEqual({ from: "server", url: "/api/alerts?lat=40.1&lon=-74.2" });
  });

  it("doesn't ask the server again for a request that's simply bad", async () => {
    const server = vi.fn();
    await expect(browserFeed("/api/storm-history?lat=37&lon=-89&date=nope", server)).rejects.toBeInstanceOf(HttpError);
    expect(server).not.toHaveBeenCalled();
  });

  describe("a place's warnings, when the weather service takes the question and says nothing", () => {
    /** Another place each time: an answer is kept for a minute. */
    let n = 0;
    const place = () => `/api/alerts?lat=${(41 + ++n / 100).toFixed(2)}&lon=-90`;
    const from = (who: string) => ({ alerts: [], updated: who });
    const after = <T,>(ms: number, answer: T | Error) => new Promise<T>((ok, no) => setTimeout(() => (answer instanceof Error ? no(answer) : ok(answer)), ms));
    /** What comes, after how many seconds, and when our server was asked; both begin with the question. */
    async function ask(nws: () => Promise<object>, ours: () => Promise<object>, url = place()) {
      setUpstreamTransport(nws);
      const start = Date.now();
      const seconds = () => (Date.now() - start) / 1000;
      const asked: number[] = [];
      const server = async () => {
        asked.push(seconds());
        return ours();
      };
      let got: { who: string; at: number } | undefined;
      const later: { who: string; at: number }[] = [];
      const who = (r: AlertsResponse) => (r.updated === "server" ? "server" : "nws");
      browserFeed<AlertsResponse>(url, server as never, undefined, { part: (r) => void later.push({ who: who(r), at: seconds() }) }).then(
        (r) => (got = { who: who(r), at: seconds() }),
        (err: Error) => (got = { who: err.message, at: seconds() }),
      );
      await vi.advanceTimersByTimeAsync(30_000);
      return { ...got, asked, ...(later.length > 0 && { later }) };
    }
    const hangs = () => after(12_000, new DOMException("", "TimeoutError"));
    beforeEach(async () => {
      vi.stubGlobal("window", {}); // in a browser a place's list has no stand-in
      vi.useFakeTimers({ now: Date.now() + ++n * 3_600_000 });
      await ask(async () => ({ features: [] }), async () => from("server")); // it answers: nothing is left of the test before
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });

    it("come from our server, asked after two seconds and counting after four, and both at once for the next two minutes", async () => {
      const ours = () => after(500, from("server"));
      expect(await ask(hangs, ours)).toEqual({ who: "server", at: 4, asked: [2] });
      expect(await ask(hangs, ours)).toEqual({ who: "server", at: 0.5, asked: [0] });
      expect(await ask(hangs, ours, "/api/alerts?scope=national")).toEqual({ who: "server", at: 0.5, asked: [0] });
    });

    it("come from whichever answers first, and our server isn't asked when the weather service takes under two seconds", async () => {
      const slow = (ms: number) => () => after(ms, { features: [] });
      expect(await ask(slow(1900), async () => from("server"))).toEqual({ who: "nws", at: 1.9, asked: [] });
      expect(await ask(slow(3000), async () => from("server"))).toEqual({ who: "nws", at: 3, asked: [2] });
      expect(await ask(slow(6000), () => after(9000, from("server")))).toEqual({ who: "nws", at: 6, asked: [2] });
      // It's quick again: our server is left alone from the next question on.
      expect((await ask(slow(200), () => after(900, from("server")))).who).toBe("nws");
      expect((await ask(slow(200), async () => from("server"))).asked).toEqual([]);
    });

    it("come from the other one when one fails, and fail only when both do", async () => {
      const no = new HttpError("no", 503);
      expect(await ask(() => after(8000, { features: [] }), () => after(100, no))).toEqual({ who: "nws", at: 8, asked: [2] });
      expect(await ask(hangs, () => after(100, no))).toMatchObject({ at: 12, asked: [0] });
      expect(await ask(hangs, () => after(15_000, from("server")))).toEqual({ who: "server", at: 15, asked: [0] });
    });

    it("are handed over once more when the weather service still answers after our server, and only then", async () => {
      const slow = (ms: number) => () => after(ms, { features: [] });
      expect(await ask(slow(7000), () => after(200, from("server")))).toEqual({ who: "server", at: 4, asked: [2], later: [{ who: "nws", at: 7 }] });
      // Quick again, but our server was quicker.
      expect(await ask(slow(600), () => after(100, from("server")))).toEqual({ who: "server", at: 0.1, asked: [0], later: [{ who: "nws", at: 0.6 }] });
      // The weather service first, or our server not at all: there's one answer.
      expect(await ask(slow(5000), () => after(4000, from("server")))).toEqual({ who: "nws", at: 5, asked: [2] });
      expect(await ask(slow(5000), () => after(100, new HttpError("no", 503)))).toEqual({ who: "nws", at: 5, asked: [0] });
      expect(await ask(hangs, () => after(200, from("server")))).toEqual({ who: "server", at: 0.2, asked: [0] });
    });

    describe("where our server says something else", () => {
      const out = (event: string, more = {}) => ({ ...from("server"), alerts: [{ event }], ...more });
      const slow = (ms: number) => () => after(ms, { features: [] });
      it("show its warning as soon as it's there, and what the weather service still says after it", async () => {
        expect(await ask(slow(3000), () => after(100, out("Tornado Warning")))).toEqual({ who: "server", at: 2.1, asked: [2], later: [{ who: "nws", at: 3 }] });
        expect(await ask(hangs, () => after(100, out("Winter Storm Warning")))).toEqual({ who: "server", at: 2.1, asked: [2] });
      });
      it("never show its \"none\" for a moment before the weather service's own list: a new warning may be in that", async () => {
        for (const list of [from("server"), out("Flood Watch"), out("Tornado Warning", { old: 150 }), out("Tornado Warning", { from: "iem" })]) {
          await ask(slow(200), async () => list); // (quick again)
          expect(await ask(slow(3000), () => after(100, list))).toEqual({ who: "nws", at: 3, asked: [2] });
        }
      });
      it("wait as long as ever for the country's list", async () => {
        await ask(slow(200), async () => from("server"));
        expect(await ask(slow(6000), () => after(100, out("Tornado Warning")), "/api/alerts?scope=national")).toMatchObject({ who: "server", at: 4.1, asked: [4] });
      });
    });

    it("aren't asked of our server for a place the weather service says it can't answer for", async () => {
      expect(await ask(() => after(100, new HttpError("out of bounds", 400)), async () => from("server"))).toEqual({ who: "out of bounds", at: 0.2, asked: [] }); // (asked once more with the point alone)
      // The country's list has no place that could be outside: our server can ask for that in other words.
      expect(await ask(() => after(100, new HttpError("no such event", 400)), () => after(300, from("server")), "/api/alerts?scope=national")).toEqual({ who: "server", at: 0.4, asked: [0.1] });
      expect(await ask(() => after(6000, new HttpError("out of bounds", 400)), hangs as never)).toMatchObject({ who: "out of bounds", at: 12 });
    });
  });

  it("gets only the hazard sources that failed here from the server, and merges them", async () => {
    setUpstreamTransport(async (url) => {
      if (/weather\.gc\.ca|dwd\.de/.test(url)) throw new TypeError("Failed to fetch");
      return { features: [] };
    });
    const server = vi.fn(async (): Promise<HazardsResponse> => ({ alerts: [{ id: "x", rank: 5 } as HazardsResponse["alerts"][number]], failed: [], updated: "" }));
    const res = await browserFeed<HazardsResponse>("/api/hazards?sources=spc,eccc,dwd", server);
    expect(server).toHaveBeenCalledWith("/api/hazards?sources=eccc,dwd");
    expect(res.alerts.map((a) => a.id)).toEqual(["x"]);
    expect(res.failed).toEqual([]);
  });

  describe("the US map", () => {
    const US = "/api/hazards?sources=nws";
    const answer = (extra: Partial<HazardsResponse> = {}): HazardsResponse => ({ alerts: [{ id: "urn:held" } as HazardsResponse["alerts"][number]], failed: [], updated: "", ...extra });
    const nws = vi.fn(async () => ({ features: [] }));
    /** A page just opened: nothing is known of the server yet. */
    async function page(transport: (url: string) => Promise<unknown> = nws, codeComes = true) {
      nws.mockClear();
      vi.useFakeTimers();
      vi.resetModules();
      (await import("./upstream")).setUpstreamTransport(transport);
      const { browserFeed: load } = await import("./browser");
      return async (server: Parameters<typeof browserFeed<HazardsResponse>>[1]) => {
        const t = Date.now();
        let took = -1;
        const p = load<HazardsResponse>(US, server).finally(() => (took = Date.now() - t));
        // Files are read in real time, while the clock below runs ahead: one still on its way would look like a silent server.
        if (codeComes) await vi.dynamicImportSettled();
        while (took < 0) await vi.advanceTimersByTimeAsync(100);
        return { ...(await p), took };
      };
    }
    /** A server that begins to answer after `begin` ms and is done after `done`. */
    const slow = (begin: number, done: number) =>
      vi.fn(async (_url: string, begun?: () => void) => {
        await new Promise((r) => setTimeout(r, begin));
        begun?.();
        await new Promise((r) => setTimeout(r, done - begin));
        return answer();
      });
    const held = { alerts: [{ id: "urn:held" }], failed: [] };
    /** The NWS with one advisory out. */
    const works = async (url?: string) => {
      const p = { cap_id: "urn:here", prod_type: "Wind Advisory", issuance: new Date().toISOString(), expiration: new Date(Date.now() + 3_600_000).toISOString() };
      if (url!.startsWith("https://api.weather.gov/")) return { features: [] };
      return { features: [url!.includes("returnGeometry=false") ? { attributes: p } : { properties: p, geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } }] };
    };
    const here = { alerts: [{ id: "urn:here" }], failed: [] };
    afterEach(() => void vi.useRealTimers());

    it("comes from the server's copy, also while some shapes are still missing there", async () => {
      setUpstreamTransport(nws);
      const whole = answer();
      expect(await browserFeed(US, async () => whole)).toBe(whole);
      const partly = answer({ failed: ["nws"], missing: ["urn:late"] });
      expect(await browserFeed(US, async () => partly)).toBe(partly);
      expect(nws).not.toHaveBeenCalled();
    });

    it("comes whole when the code for the packs never arrives, and later looks don't wait for that again", async () => {
      vi.doMock("./hazard-packs-client", () => new Promise(() => {}));
      try {
        const load = await page(nws, false);
        const server = vi.fn(async (url: string, begun?: () => void) => (begun?.(), url.includes("as=packs") ? ({ ...answer(), alerts: undefined, packs: [], count: 0 } as unknown as HazardsResponse) : answer()));
        const first = await Promise.race([load(server), new Promise<null>((r) => setTimeout(() => r(null), 60_000))]);
        expect(first).toMatchObject(held);
        expect(first!.took).toBeLessThanOrEqual(10_100);
        expect(server).toHaveBeenLastCalledWith(US, expect.anything());
        expect((await load(server)).took).toBeLessThanOrEqual(100);
      } finally {
        vi.doUnmock("./hazard-packs-client");
      }
    });

    it("is loaded from the NWS at once when the server can't be reached, and says so when that fails too", async () => {
      const load = await page();
      const r = await load(fail);
      expect(r).toMatchObject({ alerts: [], failed: ["nws"] }); // an empty list is a failure
      expect(nws).toHaveBeenCalled();
    });

    it("is loaded from the NWS when the server doesn't know what's out, unless it has only just started", async () => {
      const load = await page();
      const unsure = async () => answer({ failed: ["nws"] });
      expect(await load(unsure)).toMatchObject({ alerts: [{ id: "urn:held" }], failed: ["nws"] });
      expect(nws).not.toHaveBeenCalled();
      expect(await load(unsure)).toMatchObject({ alerts: [], failed: ["nws"] });
      expect(nws).toHaveBeenCalled();
      nws.mockClear();
      await load(async () => answer());
      await load(unsure);
      expect(nws).not.toHaveBeenCalled();
    });

    it("is waited for on a slow connection once the server has begun to send it", async () => {
      const load = await page();
      expect(await load(slow(4_000, 40_000))).toMatchObject(held);
      expect(nws).not.toHaveBeenCalled();
    });

    it("is loaded from the NWS as well after 5 seconds without a sign from the server, and right away the next times", async () => {
      const load = await page(works);
      const silent = vi.fn(() => new Promise<HazardsResponse>(() => {}));
      const first = await load(silent);
      expect(first).toMatchObject(here);
      expect(first.took).toBeGreaterThanOrEqual(5_000);
      expect(first.took).toBeLessThan(5_500);
      await vi.advanceTimersByTimeAsync(10_000);
      expect((await load(silent)).took).toBeLessThan(500);
      expect(silent).toHaveBeenCalledTimes(1); // still the same request
      await vi.advanceTimersByTimeAsync(10_000);
      await load(silent);
      expect(silent).toHaveBeenCalledTimes(2); // that one is given up on

      // It's back: from the time after that, its answer is waited for again.
      await vi.advanceTimersByTimeAsync(30_000);
      expect(await load(slow(500, 1_000))).toMatchObject(here);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(await load(slow(4_000, 6_000))).toMatchObject(held);
    });

    it("waits for a silent server after all when it can't be loaded here either", async () => {
      const load = await page(fail);
      const silent = () => new Promise<HazardsResponse>(() => {});
      expect(await load(silent)).toMatchObject({ failed: ["nws"] });
      await vi.advanceTimersByTimeAsync(30_000);
      expect(await load(slow(4_000, 6_000))).toMatchObject(held);
    });

    it("is the server's after all when that comes while it's still being loaded here, or by the next time", async () => {
      const never = () => new Promise(() => {});
      let load = await page(never);
      const late = await load(slow(6_000, 7_000));
      expect(late).toMatchObject(held);
      expect(late.took).toBeLessThan(7_200);

      load = await page(never);
      const later = slow(9_000, 20_000);
      expect(await load(later)).toMatchObject({ alerts: [], failed: ["nws"] });
      await vi.advanceTimersByTimeAsync(5_000);
      const next = await load(later);
      expect(next).toMatchObject(held);
      expect(later).toHaveBeenCalledTimes(1);
    });
  });

  it("doesn't load the US map from the NWS for a page that's gone", async () => {
    const nws = vi.fn(async () => ({ features: [] }));
    setUpstreamTransport(nws);
    const ac = new AbortController();
    const p = browserFeed("/api/hazards?sources=nws", () => new Promise((_, reject) => ac.signal.addEventListener("abort", () => reject(ac.signal.reason))), ac.signal);
    ac.abort(new DOMException("gone", "AbortError"));
    await expect(p).rejects.toThrow("gone");
    expect(nws).not.toHaveBeenCalled();
  });

  it("stops waiting when the caller aborts", async () => {
    setUpstreamTransport(() => new Promise(() => {}));
    const ac = new AbortController();
    const p = browserFeed("/api/forecaster-notes?lat=30.1&lon=-90.1", vi.fn(), ac.signal);
    ac.abort(new DOMException("gone", "AbortError"));
    await expect(p).rejects.toThrow("gone");
  });
});
