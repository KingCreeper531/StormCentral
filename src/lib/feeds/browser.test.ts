import { afterEach, describe, expect, it, vi } from "vitest";
import { BROWSER_FEED, HttpError } from "../api/http";
import { BROWSER_FEED_PATHS, browserFeed } from "./browser";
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

    it("comes from the server's copy, also while some shapes are still missing there", async () => {
      setUpstreamTransport(nws);
      const whole = answer();
      expect(await browserFeed(US, async () => whole)).toBe(whole);
      const partly = answer({ failed: ["nws"], missing: ["urn:late"] });
      expect(await browserFeed(US, async () => partly)).toBe(partly);
      expect(nws).not.toHaveBeenCalled();
    });

    it("is loaded from the NWS when the server can't be reached or doesn't know what's out", async () => {
      setUpstreamTransport(nws);
      for (const server of [fail, async () => answer({ failed: ["nws"] })]) {
        nws.mockClear();
        // Nothing to be had there either (an empty list is a failure), and it says so.
        expect(await browserFeed(US, server)).toMatchObject({ alerts: [], failed: ["nws"] });
      }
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
