import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { inEffect } from "../alerts";
import { HttpError } from "../api/http";
import { localApi } from "../native/local-api";
import { alertsFeed } from "./alerts";
import { normalizeAlert } from "../alerts";
import { parseIemWarnings } from "./iem-warnings";
import { FEEDS } from "./index";
import { radarScansFeed } from "./radar";
import { stormReportsFeed } from "./storm-reports";
import type { Feed } from "./types";

const API = path.resolve(import.meta.dirname, "../../app/api");

/** Every route.ts under src/app/api that serves a feed, as its URL path. */
function feedRoutes(dir = API): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) return feedRoutes(p);
    if (name !== "route.ts" || !readFileSync(p, "utf8").includes("feedRoute(")) return [];
    return ["/api/" + path.relative(API, dir).split(path.sep).join("/")];
  });
}

describe("feed registry", () => {
  it("serves exactly the feed routes, so the Android bundle stays in step with the server", () => {
    expect([...FEEDS.keys()].sort()).toEqual(feedRoutes().sort());
    for (const p of FEEDS.keys()) expect(existsSync(path.join(API, p.slice("/api/".length), "route.ts"))).toBe(true);
  });

  it("rejects bad parameters with a 400 before touching the network", async () => {
    await expect(alertsFeed.load(new URLSearchParams())).rejects.toMatchObject({ status: 400 });
    await expect(radarScansFeed.load(new URLSearchParams("site=../x&product=N0B"))).rejects.toMatchObject({ status: 400 });
  });
});

describe("localApi (Android bundle)", () => {
  it("routes /api paths to feeds and reports non-feed routes as unavailable", async () => {
    await expect(localApi("/api/alerts")).rejects.toMatchObject({ status: 400 });
    await expect(localApi("/api/rivers/?lat=x")).rejects.toMatchObject({ status: 400 });
    const err = await localApi("/api/posts?sort=new").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(503);
  });

  it("honours an already-aborted signal", async () => {
    const ctl = new AbortController();
    ctl.abort();
    await expect(localApi("/api/space-weather", ctl.signal)).rejects.toBeDefined();
  });
});

describe("one message by its id", () => {
  afterEach(() => vi.unstubAllGlobals());
  /** NWS Tallahassee's Tornado Warning of 23 December 2026 as api.weather.gov went on giving it, and the message that cancelled it. */
  const id = (n: string) => `urn:oid:2.49.0.1.840.0.${n}.001.1`;
  const WARNING = { id: id("160b1f53c39b743a082d59d380fb95a883616256"), event: "Tornado Warning", messageType: "Update", sent: "2026-12-23T17:37:00-05:00", effective: "2026-12-23T17:37:00-05:00", expires: "2026-12-23T18:00:00-05:00", ends: "2026-12-23T18:00:00-05:00" };
  const REPLACED = { replacedBy: `https://api.weather.gov/alerts/${id("e2265c550a16cea861fc7330035f39ca048c6713")}`, replacedAt: "2026-12-23T17:45:00-05:00" };
  const load = (properties: { id: string }) => {
    vi.stubGlobal("fetch", async () => Response.json({ geometry: null, properties }));
    return alertsFeed.load(new URLSearchParams({ id: properties.id }));
  };

  it("says when the NWS has replaced or cancelled it: until its end it reads as in effect", async () => {
    expect(await load({ ...WARNING, ...REPLACED })).toMatchObject({ alert: { event: "Tornado Warning", ends: WARNING.ends }, replaced: true });
    expect(await load({ ...WARNING, id: id("e2265c550a16cea861fc7330035f39ca048c6713"), messageType: "Cancel" } as typeof WARNING)).toMatchObject({ replaced: true });
    expect(await load({ ...WARNING, id: id("0") })).toMatchObject({ replaced: false });
  });

  it("is asked for anew by the time an open warning asks again, a minute later", async () => {
    vi.useFakeTimers({ now: Date.parse(WARNING.sent), toFake: ["Date"] });
    const mine = { ...WARNING, id: id("1") };
    expect(await load(mine)).toMatchObject({ replaced: false });
    vi.setSystemTime(Date.now() + 60_000);
    expect(await load({ ...mine, ...REPLACED })).toMatchObject({ replaced: true });
    vi.useRealTimers();
  });
});

describe("the radar archive", () => {
  it("rejects times outside it", async () => {
    await expect(alertsFeed.load(new URLSearchParams("at=1990-01-01T00:00Z"))).rejects.toMatchObject({ status: 400 });
    await expect(alertsFeed.load(new URLSearchParams("at=soon"))).rejects.toMatchObject({ status: 400 });
    await expect(radarScansFeed.load(new URLSearchParams("site=USCOMP&product=N0Q&end=2999-01-01T00:00Z"))).rejects.toMatchObject({ status: 400 });
    await expect(stormReportsFeed.load(new URLSearchParams("hours=6&end=nope"))).rejects.toMatchObject({ status: 400 });
    await expect(stormReportsFeed.load(new URLSearchParams("hours=6&lat=95&lon=0"))).rejects.toMatchObject({ status: 400 });
  });

  it("is cached for a day once the time has settled", () => {
    const maxAge = (f: Pick<Feed, "maxAge">, q: string) => (typeof f.maxAge === "number" ? f.maxAge : f.maxAge(new URLSearchParams(q), null));
    expect(maxAge(alertsFeed, "at=2013-05-20T20:00Z")).toBe(86_400);
    expect(maxAge(alertsFeed, `at=${new Date().toISOString()}`)).toBe(60);
    expect(maxAge(radarScansFeed, "site=USCOMP&product=N0Q&end=2013-05-20T20:00Z")).toBe(86_400);
    expect(maxAge(radarScansFeed, "site=USCOMP&product=N0Q")).toBe(30);
    expect(maxAge(stormReportsFeed, "hours=6&end=2013-05-20T20:00Z")).toBe(86_400);
    // Late reports still come in the day after.
    expect(maxAge(stormReportsFeed, `hours=6&end=${new Date(Date.now() - 3 * 3_600_000).toISOString()}`)).toBe(120);
  });

  it("keeps an archived warning that was extended for as long as its shape", () => {
    // Issued until 20:30, extended later: IEM's record still has the first end, and the shape's own is after it.
    const properties = { phenomena: "FF", significance: "W", ps: "Flash Flood Warning", wfo: "HUN", eventid: 25, year: 2011, polygon_begin: "2011-04-27T20:12:00Z", polygon_end: "2011-04-27T22:00:00Z", issue: "2011-04-27T17:30:00Z", expire_utc: "2011-04-27T20:30:00Z" };
    const geometry = { type: "Polygon", coordinates: [[[-86.8, 34.6], [-86.4, 34.6], [-86.4, 34.9], [-86.8, 34.6]]] };
    const [extended] = parseIemWarnings([{ geometry, properties } as never]);
    expect(extended!.ends).toBe("2011-04-27T22:00:00Z");
    expect(inEffect([extended!], Date.parse("2011-04-27T21:00:00Z"))).toHaveLength(1);
    // Without either there's only its beginning.
    expect(parseIemWarnings([{ geometry, properties: { ...properties, polygon_end: null, expire_utc: null } } as never])[0]!.ends).toBe("2011-04-27T17:30:00Z");
  });

  it("reads IEM's archived warnings like live ones", () => {
    const sv = {
      geometry: { type: "MultiPolygon", coordinates: [[[[-95.08, 38.11], [-95.08, 38.26], [-94.8, 38.56], [-95.08, 38.11]]]] },
      properties: {
        phenomena: "SV",
        significance: "W",
        ps: "Severe Thunderstorm Warning",
        wfo: "EAX",
        eventid: 53,
        year: 2013,
        polygon_begin: "2013-05-20T20:00:00Z",
        // An update replaced this polygon before the warning's end.
        polygon_end: "2013-05-20T20:30:00Z",
        product_id: "201305202000-KEAX-WUUS53-SVREAX",
        issue: "2013-05-20T20:00:00Z",
        expire_utc: "2013-05-20T20:45:00Z",
        windtag: 60.0,
        hailtag: 1.0,
        tornadotag: null,
        damagetag: null,
        is_emergency: false,
        is_pds: false,
        floodtag_damage: null,
      },
    };
    const to = {
      geometry: { type: "Polygon", coordinates: [[[-88.9, 36.6], [-88.5, 36.6], [-88.5, 36.9], [-88.9, 36.6]]] },
      properties: { ...sv.properties, phenomena: "TO", ps: "Tornado Warning", wfo: "PAH", eventid: 51, product_id: "202112110323-KPAH-WFUS53-TORPAH", windtag: null, tornadotag: "OBSERVED", damagetag: "CATASTROPHIC", is_emergency: true },
    };
    const river = { geometry: sv.geometry, properties: { ...sv.properties, phenomena: "FL", ps: "Flood Warning" } };
    const noShape = { geometry: null, properties: sv.properties };
    const [first, second, ...rest] = parseIemWarnings([sv, river, to, noShape]);
    expect(rest).toEqual([]);
    expect(first).toMatchObject({ id: "iem-PAH-TO.W-2013-51", event: "Tornado Warning", tags: ["TORNADO EMERGENCY", "OBSERVED"], sender: "NWS PAH", lean: true });
    expect(first!.rank).toBeGreaterThan(second!.rank);
    expect(second).toMatchObject({
      id: "iem-EAX-SV.W-2013-53",
      ends: "2013-05-20T20:45:00Z",
      hazards: { maxHail: "1.00", maxWind: "60 MPH" },
      url: "https://mesonet.agron.iastate.edu/api/1/nwstext/201305202000-KEAX-WUUS53-SVREAX",
    });
    expect(second!.geometry?.type).toBe("MultiPolygon");
    // They rank as the weather service's own do: the two stand in one list during an outage.
    const live = (event: string, severity: string) => normalizeAlert({ geometry: null, properties: { id: event, event, severity, sent: "", effective: "", expires: "" } }).rank;
    const [plain] = parseIemWarnings([{ ...to, properties: { ...to.properties, tornadotag: null, damagetag: null, is_emergency: false } }] as never);
    expect([plain!.rank, second!.rank]).toEqual([live("Tornado Warning", "Extreme"), live("Severe Thunderstorm Warning", "Severe")]);
    // With an updated polygon, the warning still began when it was issued.
    expect(second!.issued).toBeUndefined();
    const updated = parseIemWarnings([{ ...sv, properties: { ...sv.properties, polygon_begin: "2013-05-20T20:20:00Z" } }]);
    expect(updated[0]).toMatchObject({ sent: "2013-05-20T20:20:00Z", issued: "2013-05-20T20:00:00Z" });
  });
});
