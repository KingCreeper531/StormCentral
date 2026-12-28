import { afterEach, describe, expect, it, vi } from "vitest";
import { alertCategory, hazardColor } from "../alerts";
import { visibleHazards } from "../map-hazards";
import type { WeatherAlert } from "../api/types";
import { hazardsFeed, parseDiscussions, parseDwd, parseEccc, parseStormPolygons, parseWatchOutlines, parseWwa, simplifyRing, withoutSpecks, type HazardsResponse } from "./hazards";
import { setUpstreamTransport } from "./upstream";

const NOW = Date.parse("2026-10-19T17:30:00Z");
const square = (x: number, y: number, d = 0.5) => [
  [
    [x, y],
    [x + d, y],
    [x + d, y + d],
    [x, y + d],
    [x, y],
  ],
];

describe("alert categories and colours", () => {
  it("groups products for the map filter", () => {
    expect(alertCategory("Winter Storm Warning")).toBe("warning");
    expect(alertCategory("Flood Watch")).toBe("watch");
    expect(alertCategory("Wind Advisory")).toBe("advisory");
    expect(alertCategory("Air Quality Alert")).toBe("advisory");
    expect(alertCategory("Rip Current Statement")).toBe("statement");
    expect(alertCategory("Small Craft Advisory")).toBe("marine");
    expect(alertCategory("Gale Warning")).toBe("marine");
    expect(alertCategory("Mesoscale Discussion")).toBe("discussion");
  });

  it("uses NWS map colours and falls back by kind", () => {
    expect(hazardColor("Tornado Warning")).toBe("#ff0000");
    expect(hazardColor("Small Craft Advisory")).toBe("#d8bfd8");
    expect(hazardColor("Made Up Watch")).toBe("#f5c518");
  });
});

describe("NWS hazard map (WWA)", () => {
  const fc = {
    features: [
      // One advisory drawn as two zone polygons.
      {
        geometry: { type: "Polygon", coordinates: square(-97, 35) },
        properties: { cap_id: "urn:oid:2.49.0.1.840.0.abc.001.1", prod_type: "Wind Advisory", wfo: "KOUN", issuance: "2026-10-19T13:05:00-04:00", expiration: "2026-10-19T20:00:00-04:00", ends: "2026-10-20T02:00:00-04:00", url: "https://api.weather.gov/alerts/urn:oid:2.49.0.1.840.0.abc.001.1" },
      },
      {
        geometry: { type: "MultiPolygon", coordinates: [square(-96, 35)] },
        properties: { cap_id: "urn:oid:2.49.0.1.840.0.abc.001.1", prod_type: "Wind Advisory", wfo: "KOUN", issuance: "2026-10-19T13:05:00-04:00", expiration: "2026-10-19T20:00:00-04:00", ends: "2026-10-20T02:00:00-04:00" },
      },
      // Expired.
      {
        geometry: { type: "Polygon", coordinates: square(-90, 40) },
        properties: { cap_id: "urn:oid:old", prod_type: "Frost Advisory", wfo: "KLOT", issuance: "2026-10-19T03:00:00-05:00", expiration: "2026-10-19T09:00:00-05:00", ends: "2026-10-19T09:00:00-05:00" },
      },
    ],
  };

  it("joins zone pieces into one lean alert and drops expired ones", () => {
    const out = parseWwa(fc, NOW);
    expect(out).toHaveLength(1);
    const a = out[0]!;
    expect(a.id).toBe("urn:oid:2.49.0.1.840.0.abc.001.1");
    expect(a.event).toBe("Wind Advisory");
    expect(a.category).toBe("advisory");
    expect(a.lean).toBe(true);
    expect(a.area).toBe(true);
    expect(a.sender).toBe("NWS OUN");
    expect(a.geometry?.type).toBe("MultiPolygon");
    expect(a.expires).toBe("2026-10-20T00:00:00.000Z");
    expect(a.ends).toBe("2026-10-20T06:00:00.000Z");
  });
});

describe("storm-based polygons from api.weather.gov", () => {
  const p = { id: "urn:oid:2.49.0.1.840.0.fl.001.1", event: "Flood Warning", messageType: "Update", sent: "2026-10-19T11:05:00-05:00", effective: "2026-10-19T11:05:00-05:00", onset: "2026-10-19T11:05:00-05:00", expires: "2026-10-19T19:00:00-05:00", ends: null, parameters: { WMOidentifier: ["WGUS84 KOUN 191605"] } };
  const ring = [[-97.41, 35.21], [-97.33, 35.2101], [-97.25, 35.21], [-97.25, 35.3], [-97.41, 35.21]];
  const raw = { geometry: { type: "Polygon" as const, coordinates: [ring] as [number, number][][] }, properties: p };

  it("read exactly as the map service has them, with every point of the polygon", () => {
    const [a] = parseStormPolygons([raw], NOW);
    const [b] = parseWwa({ features: [{ geometry: raw.geometry, properties: { cap_id: p.id, prod_type: p.event, wfo: "KOUN", issuance: p.sent, onset: p.onset, expiration: p.expires, ends: " ", url: `https://api.weather.gov/alerts/${p.id}` } }] }, NOW);
    expect(a).toEqual({ ...b, geometry: a!.geometry });
    expect(a!.geometry!.coordinates[0]).toHaveLength(5);
    expect(b!.geometry!.coordinates[0]).toHaveLength(4);
  });

  it("leave out cancellations, ended ones and those without a polygon", () => {
    const ran = { ...p, expires: "2026-10-19T12:00:00-05:00" };
    // Without an end only the message has run out: the flood goes on as long as it's listed.
    expect(parseStormPolygons([{ ...raw, properties: ran }], NOW)).toHaveLength(1);
    const over = { ...ran, ends: ran.expires };
    expect(parseStormPolygons([{ ...raw, properties: { ...p, messageType: "Cancel" } }, { ...raw, properties: over }, { ...raw, geometry: null }], NOW)).toEqual([]);
  });
});

describe("withoutSpecks", () => {
  const islet = [[[-70, 44], [-70, 44], [-70.01, 44], [-70, 44]]];
  it("drops flattened islets, but never the whole zone", () => {
    expect(withoutSpecks({ type: "MultiPolygon", coordinates: [square(-97, 35), islet] })).toEqual({ type: "MultiPolygon", coordinates: [square(-97, 35)] });
    const only = { type: "Polygon", coordinates: islet };
    expect(withoutSpecks(only)).toBe(only);
  });

  it("keeps the holes that come behind a flattened islet, in the zone they belong to", () => {
    const [sea] = square(-132, 55, 3);
    const [lake, island, islands] = [square(-131.5, 55.5)[0], square(-130.5, 56)[0], square(-130, 57)[0]];
    const [other] = square(-120, 50);
    expect(withoutSpecks({ type: "MultiPolygon", coordinates: [[sea, lake], [islet[0], island, islet[0], islands], [other]] })).toEqual({ type: "MultiPolygon", coordinates: [[sea, lake, island, islands], [other]] });
    // And they're still there on the map.
    const f = { geometry: { type: "MultiPolygon", coordinates: [[sea, lake], [islet[0], island]] }, properties: { cap_id: "urn:gale", prod_type: "Gale Warning", issuance: "2026-10-19T12:00:00Z", expiration: "2026-10-20T00:00:00Z" } };
    expect(parseWwa({ features: [{ ...f, geometry: withoutSpecks(f.geometry) }] }, NOW)[0]!.geometry).toEqual({ type: "Polygon", coordinates: [sea, lake, island] });
  });

  it("puts up with a zone that has no rings", () => {
    for (const coordinates of [[], [[]]]) expect(withoutSpecks({ type: "MultiPolygon", coordinates })).toEqual({ type: "MultiPolygon", coordinates });
  });
});

describe("SPC and WPC", () => {
  it("reads mesoscale discussions with their IEM text link", () => {
    const out = parseDiscussions(
      {
        features: [
          { geometry: { type: "Polygon", coordinates: square(-98, 36) }, properties: { product_id: "202610191720-KWNS-ACUS11-SWOMCD", year: 2026, num: 2350, issue: "2026-10-19T17:20:00Z", expire: "2026-10-19T19:00:00Z", watch_confidence: 40, concerning: "SEVERE POTENTIAL...WATCH POSSIBLE" } },
          { geometry: { type: "Polygon", coordinates: square(-98, 36) }, properties: { product_id: "x", year: 2026, num: 2300, issue: "2026-10-18T17:20:00Z", expire: "2026-10-18T19:00:00Z" } },
        ],
      },
      "spc",
      NOW,
    );
    expect(out).toHaveLength(1);
    expect(out[0]!.id).toBe("spc-md-2026-2350");
    expect(out[0]!.event).toBe("Mesoscale Discussion");
    expect(out[0]!.category).toBe("discussion");
    expect(out[0]!.description).toContain("40%");
    expect(out[0]!.url).toBe("https://mesonet.agron.iastate.edu/api/1/nwstext/202610191720-KWNS-ACUS11-SWOMCD");
  });

  it("reads watch boxes as outlines", () => {
    const out = parseWatchOutlines({ features: [{ geometry: { type: "MultiPolygon", coordinates: [square(-99, 34, 2)] }, properties: { type: "TOR", num: 612, utc_issued: "2026-10-19T17:00:00Z", utc_expired: "2026-10-20T01:00:00Z" } }] }, NOW);
    expect(out[0]!.event).toBe("Tornado Watch");
    expect(out[0]!.area).toBe(false);
    expect(out[0]!.url).toContain("ww0612.html");
  });
});

describe("other countries", () => {
  it("groups a Canadian statement's areas", () => {
    const base = { alert_code: "SPS", alert_type: "statement", alert_name_en: "special weather statement", alert_text_en: "Very strong winds expected.", province: "YT", publication_datetime: "2026-10-19T12:15:30Z", expiration_datetime: "2026-10-20T04:15:30Z", event_end_datetime: "2026-10-21T10:00:00Z", risk_colour_en: null };
    const out = parseEccc(
      {
        features: [
          { geometry: { type: "Polygon", coordinates: square(-135, 60) }, properties: { ...base, feature_name_en: "Whitehorse" } },
          { geometry: { type: "Polygon", coordinates: square(-134, 60) }, properties: { ...base, feature_name_en: "Teslin" } },
          { geometry: { type: "Polygon", coordinates: square(-57, 51) }, properties: { ...base, alert_code: "WW", alert_type: "warning", alert_name_en: "wind warning", alert_text_en: "Strong winds.", province: "NL", risk_colour_en: "yellow", feature_name_en: "Red Bay" } },
        ],
      },
      NOW,
    );
    expect(out).toHaveLength(2);
    // Over, though its own times say it goes on for hours.
    const ended = { geometry: { type: "Polygon" as const, coordinates: square(-135, 60) }, properties: { ...base, status_en: "ended" } };
    expect(parseEccc({ features: [ended] }, NOW)).toEqual([]);
    expect(parseEccc({ features: [{ ...ended, properties: { ...base, status_en: "continued" } }] }, NOW)).toHaveLength(1);
    const sps = out.find((a) => a.event === "Special Weather Statement")!;
    expect(sps.areaDesc).toBe("Whitehorse; Teslin");
    expect(sps.source).toBe("eccc");
    expect(sps.category).toBe("statement");
    const ww = out.find((a) => a.event === "Wind Warning")!;
    expect(ww.category).toBe("warning");
    expect(ww.color).toBe("#facc15");
    const named = (alert_name_en: string) => parseEccc({ features: [{ ...ended, properties: { ...base, status_en: "issued", alert_name_en } }] }, NOW)[0]!.event;
    expect([named("Les Suêtes wind warning"), named("snow squall watch")]).toEqual(["Les Suêtes Wind Warning", "Snow Squall Watch"]);
  });

  it("translates German warnings and keeps DWD's colour", () => {
    const out = parseDwd(
      {
        features: [
          {
            geometry: { type: "MultiPolygon", coordinates: [square(7.9, 54.1, 0.1)] },
            properties: { IDENTIFIER: "2.49.0.1.276.DWD.1", EVENT: "STURMBÖEN", SEVERITY: "Moderate", HEADLINE: "Amtliche WARNUNG vor STURMBÖEN", DESCRIPTION: "Es treten Sturmböen auf.", EC_AREA_COLOR: "255 153 0", SENT: "2026-10-19T17:23:00Z", EXPIRES: "2026-10-20T02:00:00Z" },
          },
        ],
      },
      NOW,
    );
    expect(out[0]!.event).toBe("Gale-force gusts warning (DWD)");
    expect(out[0]!.color).toBe("#ff9900");
    expect(out[0]!.category).toBe("warning");
    expect(out[0]!.severity).toBe("Moderate");
  });
});

describe("map filtering", () => {
  const a = (id: string, event: string, extra: Partial<WeatherAlert> = {}) =>
    ({ id, event, category: alertCategory(event), geometry: { type: "Polygon", coordinates: square(0, 0) }, ...extra }) as WeatherAlert;

  it("keeps picked kinds, skips what the warnings feed has, and honours the other-countries switch", () => {
    const hazards = [a("1", "Wind Advisory"), a("2", "Flood Watch"), a("3", "Small Craft Advisory"), a("4", "Tornado Warning"), a("5", "Wind Warning", { source: "eccc" })];
    const warnings = [a("4", "Tornado Warning")];
    expect(visibleHazards(hazards, warnings, ["advisory", "warning"], true).map((x) => x.id)).toEqual(["1", "5"]);
    expect(visibleHazards(hazards, warnings, ["advisory", "warning"], false).map((x) => x.id)).toEqual(["1"]);
    // Alone, the other countries' chip shows all of theirs and nothing of the US.
    expect(visibleHazards(hazards, warnings, [], true).map((x) => x.id)).toEqual(["5"]);
    expect(visibleHazards(hazards, warnings, [], false)).toEqual([]);
  });
});

describe("simplifyRing", () => {
  it("drops points on a straight edge and keeps the corners", () => {
    const ring: [number, number][] = [
      [0, 0],
      [0.5, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ];
    expect(simplifyRing(ring, 0.01)).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ]);
  });
});

describe("hazardsFeed", () => {
  it("gives the same answer after asking a source anew that had nothing new to say", async () => {
    vi.useFakeTimers({ now: NOW });
    try {
      let text = "Ice jams";
      const asked = vi.fn(async () => ({ features: [{ geometry: { type: "Polygon", coordinates: [[[-100, 50], [-99, 50], [-99, 51], [-100, 50]]] }, properties: { alert_code: "x", alert_type: "warning", alert_name_en: "flood warning", alert_text_en: text, province: "MB", publication_datetime: new Date(NOW).toISOString(), event_end_datetime: new Date(NOW + 86_400_000).toISOString() } }] }));
      setUpstreamTransport(asked);
      const load = () => hazardsFeed.load(new URLSearchParams("sources=eccc"));
      vi.setSystemTime(NOW + 3_600_000); // past what other tests have loaded
      const first = await load();
      const before = asked.mock.calls.length;
      vi.setSystemTime(NOW + 3_600_000 + 4 * 60_000);
      expect(await load()).toBe(first);
      expect(asked.mock.calls.length).toBeGreaterThan(before);
      text = "Water is rising";
      vi.setSystemTime(NOW + 3_600_000 + 8 * 60_000);
      expect((await load()).alerts[0]!.description).toBe("Water is rising");
    } finally {
      vi.useRealTimers();
    }
  });

  it("carries Environment Canada's own sentence of what to do with a warning for the coast, beside its whole text", async () => {
    vi.useFakeTimers({ now: NOW + 2 * 86_400_000 }); // past what other tests have loaded
    try {
      const at = Date.now();
      const own = "Do not attempt to travel across flooded roads as even shallow, fast-moving water can sweep a vehicle away.";
      // British Columbia, December 26, 2026, in orange: as its list writes it.
      const alert_text_en = [
        "This warning is in effect for parts of the coast due to the following hazard(s): \n- High storm surge\n- Large waves\n- Very high tides\n- Higher than normal water levels",
        "Unsafe driving conditions due to flooded roads and/or debris, such as driftwood and rocks, is likely. Coastal erosion is likely in sensitive areas, such as tidal flats, estuaries, dunes, beaches or barrier islands.",
        own,
        "Please continue to monitor alerts and forecasts issued by Environment Canada. To report severe weather, send an email to BCstorm@ec.gc.ca or post reports on social media using #BCStorm.",
      ].join("\n\n");
      const entry = (alert_name_en: string, x: number, risk_colour_en = "orange") => ({ geometry: { type: "Polygon", coordinates: square(x, 50) }, properties: { alert_code: `x${x}`, alert_type: "warning", alert_name_en, alert_text_en, risk_colour_en, province: "BC", publication_datetime: new Date(at).toISOString(), event_end_datetime: new Date(at + 86_400_000).toISOString() } });
      setUpstreamTransport(async () => ({ features: [entry("coastal flooding warning", -125), entry("storm surge warning", -127), entry("wind warning", -129)] }));
      const { alerts } = await hazardsFeed.load(new URLSearchParams("sources=eccc"));
      const of = (event: string) => alerts.find((a) => a.event === event)!;
      for (const event of ["Coastal Flooding Warning", "Storm Surge Warning"]) {
        expect(of(event).advice, event).toMatchObject({ level: "orange", action: "Do what officials tell you", own });
        expect(of(event).description).toBe(alert_text_en);
      }
      expect(of("Wind Warning").advice).not.toHaveProperty("own");
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives the very same answer until a source has something new", async () => {
    setUpstreamTransport(async () => ({ features: [] }));
    const sp = new URLSearchParams("sources=wpc,dwd");
    const first = await hazardsFeed.load(sp);
    expect(await hazardsFeed.load(sp)).toBe(first);
    expect(await hazardsFeed.load(new URLSearchParams("sources=wpc"))).not.toBe(first);
  });

  it("doesn't keep the rest of the map waiting for a source that is down, and adds it once it answers", async () => {
    vi.useFakeTimers();
    let answer = () => {};
    setUpstreamTransport((url) => (url.includes("weather.gc.ca") ? new Promise((r) => (answer = () => r({ features: [] }))) : Promise.resolve({ features: [] })));
    const sp = new URLSearchParams("sources=spc,eccc");
    const load = async () => {
      const t = Date.now();
      const p = hazardsFeed.load(sp).then((r) => ({ failed: r.failed, waited: Date.now() - t, ...(r.read?.eccc && { from: Math.round((t - r.read.eccc) / 60_000) }) }));
      await vi.advanceTimersByTimeAsync(10_000);
      return p;
    };
    expect(await load()).toEqual({ failed: ["eccc"], waited: 10_000 });
    // Late last time: only a moment now.
    expect(await load()).toEqual({ failed: ["eccc"], waited: 1_500 });
    answer();
    expect(await load()).toEqual({ failed: [], waited: 0 });

    // Slow again later: its last list stands in instead of dropping off the map, but not for long.
    await vi.advanceTimersByTimeAsync(4 * 60_000);
    // It says how old that is.
    expect(await load()).toEqual({ failed: [], waited: 10_000, from: 4 });
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(await load()).toEqual({ failed: ["eccc"], waited: 10_000 });
    vi.useRealTimers();
  });

  it("may only be kept for seconds: a cancelled warning mustn't linger in the CDN, and a half-loaded US map even less", () => {
    const maxAge = hazardsFeed.maxAge as (p: URLSearchParams, d: unknown) => number;
    const abroad = new URLSearchParams("sources=eccc,dwd");
    expect(maxAge(abroad, { alerts: [], failed: [] })).toBe(15);
    expect(maxAge(abroad, { alerts: [], failed: ["dwd"] })).toBe(15);
    expect(maxAge(new URLSearchParams(), { alerts: [], failed: [] })).toBe(15);
    expect(maxAge(new URLSearchParams("sources=nws"), { alerts: [], failed: ["nws"] })).toBe(5);
    expect(maxAge(new URLSearchParams("sources=nws"), { alerts: [], failed: [], asOf: NOW })).toBe(5);
  });
});

describe("the US map", () => {
  afterEach(() => void vi.useRealTimers());

  /** The map service with these rows, one per zone. It numbers them anew all the time, so only ids say which is which. */
  async function usMap(rows: { id: string; event?: string; shapeless?: boolean; wfo?: string }[], { empty = false, storms = [] as object[], more = false, past = [] as object[] } = {}) {
    vi.useFakeTimers({ now: NOW });
    vi.resetModules();
    const state = { rows, empty, urls: [] as string[], past, down: false };
    const properties = (r: { id: string; event?: string; wfo?: string }) => ({ cap_id: r.id, prod_type: r.event ?? "Wind Advisory", wfo: r.wfo ?? "KOUN", issuance: "2026-10-19T12:00:00Z", onset: "2026-10-19T12:00:00Z", expiration: "2026-10-20T00:00:00Z", ends: " ", url: "", idp_ingestdate: 1 });
    (await import("./upstream")).setUpstreamTransport(async (url) => {
      state.urls.push(url);
      const q = new URL(url).searchParams;
      if (q.get("urgency") === "Past") {
        if (state.down) throw new Error("503");
        return { features: state.past };
      }
      if (url.startsWith("https://api.weather.gov/")) return { features: storms, ...(more && { pagination: { next: "https://api.weather.gov/more" } }) };
      if (state.empty) return { features: [] };
      if (q.get("returnGeometry") === "false") {
        const from = Number(q.get("resultOffset"));
        return { features: state.rows.slice(from, from + 4000).map((r) => ({ attributes: properties(r) })), ...(from + 4000 < state.rows.length && { exceededTransferLimit: true }) };
      }
      expect(q.get("where")).toMatch(/^cap_id IN \(/);
      return { features: state.rows.filter((r) => q.get("where")!.includes(`'${r.id}'`)).map((r) => ({ geometry: r.shapeless ? null : { type: "Polygon", coordinates: square(-97, 35) }, properties: properties(r) })) };
    });
    const feed = (await import("./hazards")).hazardsFeed;
    return { state, load: () => feed.load(new URLSearchParams("sources=nws")) as Promise<HazardsResponse> };
  }

  it("answers in the form installed apps know", async () => {
    const { load } = await usMap([{ id: "urn:a" }, { id: "urn:a" }, { id: "urn:b", event: "Blizzard Warning" }]);
    const r = await load();
    // `made` is only read by pages that know it (newestHazards): an app from before leaves it alone.
    expect(Object.keys(r).sort()).toEqual(["alerts", "failed", "made", "updated"]);
    expect(r.failed).toEqual([]);
    expect(r.alerts.map((a) => a.event)).toEqual(["Blizzard Warning", "Wind Advisory"]);
    expect(r.alerts[1]).toMatchObject({ id: "urn:a", source: "nws", lean: true, area: true, ends: null, expires: "2026-10-20T00:00:00.000Z", geometry: { type: "MultiPolygon", coordinates: [square(-97, 35), square(-97, 35)] } });
  });

  it("leaves out a watch that the weather service says was replaced, by its id alone", async () => {
    // As it had the six of December 28, 2026.
    const past = (id: string, action = "UPG", o: object = {}) => ({ type: "Feature", geometry: null, properties: { id, event: "Coastal Flood Watch", status: "Actual", messageType: "Alert", severity: "Moderate", urgency: "Past", certainty: "Observed", areaDesc: "Suffolk, MA", senderName: "NWS Boston/Norton MA", headline: "The Coastal Flood Watch has been replaced.", description: "", instruction: null, sent: "2026-10-19T12:00:00-04:00", effective: "2026-10-19T12:00:00-04:00", onset: "2026-10-19T18:00:00-04:00", expires: "2026-10-19T12:15:00-04:00", ends: "2026-10-20T18:00:00-04:00", parameters: { VTEC: [`/O.${action}.KBOX.CF.A.0006.261019T2200Z-261020T2200Z/`] }, ...o } });
    const watch = (id: string) => ({ id, event: "Coastal Flood Watch" });
    const { state, load } = await usMap([watch("urn:replaced"), watch("urn:other"), watch("urn:cut"), { id: "urn:warning", event: "Coastal Flood Warning" }], { past: [past("urn:replaced"), past("urn:cut", "CAN"), past("urn:other", "CON")] });
    const ids = async () => (await load()).alerts.map((a) => a.id).sort();
    expect(await ids()).toEqual(["urn:other", "urn:warning"]);
    expect((await load()).failed).toEqual([]);
    // While that can't be asked the last answer counts for ten minutes, then nothing is left out.
    state.down = true;
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(await ids()).toEqual(["urn:other", "urn:warning"]);
    await vi.advanceTimersByTimeAsync(7 * 60_000);
    await load();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await ids()).toHaveLength(4);
  });
  it("leaves out nothing when it can't be asked what is past, or a message there can't be read", async () => {
    const { load } = await usMap([{ id: "urn:a", event: "Gale Watch" }], { past: [{ nonsense: true }] });
    expect((await load()).alerts).toHaveLength(1);
  });

  it("is one for all copies of this file on our server, with what its list says besides", async () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      const { state, load } = await usMap([{ id: "urn:a" }]);
      await load();
      const asked = state.urls.length;
      vi.resetModules();
      const other = await import("./hazards");
      expect((await other.loadNws()).alerts).toHaveLength(1);
      expect(state.urls).toHaveLength(asked);
      expect(other.wwaSays().made).toBe(1);
      // The water's address, in a copy of its own.
      vi.resetModules();
      const { waterAlertsFeed } = await import("./water-alerts");
      await waterAlertsFeed.load(new URLSearchParams({ lat: "36.6", lon: "-121.894" }));
      expect(state.urls).toHaveLength(asked);
    } finally {
      vi.unstubAllEnvs();
      delete (globalThis as { __stormcentralUsMap?: unknown }).__stormcentralUsMap;
    }
  });
  it("is each copy's own in tests and while developing", async () => {
    for (const mode of ["test", "development"]) {
      vi.stubEnv("NODE_ENV", mode);
      vi.resetModules();
      const one = await import("./hazards");
      vi.resetModules();
      const other = await import("./hazards");
      expect(other.loadNws, mode).not.toBe(one.loadNws);
      expect(globalThis, mode).not.toHaveProperty("__stormcentralUsMap");
    }
    vi.unstubAllEnvs();
  });

  it("knows the kind and the office of one whose outline is missing", async () => {
    const { load } = await usMap([{ id: "urn:a" }, { id: "urn:b", event: "Gale Warning", shapeless: true }, { id: "urn:c", event: "Gale Watch", shapeless: true, wfo: "  " }]);
    await load();
    const { missing, unseen } = await (await import("./hazards")).loadNws();
    expect([missing, unseen]).toEqual([["urn:b", "urn:c"], [{ event: "Gale Warning", office: "OUN" }, { event: "Gale Watch", office: "" }]]);
  });

  it("takes an empty list for a failure, never for a country without alerts", async () => {
    const { state, load } = await usMap([{ id: "urn:a" }], { empty: true });
    expect(await load()).toMatchObject({ alerts: [], failed: ["nws"] });
    state.empty = false;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await load()).toMatchObject({ alerts: [{ id: "urn:a" }], failed: [] });
    state.empty = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await load()).toMatchObject({ alerts: [{ id: "urn:a" }], failed: [] });
  });

  it("says from when the list is while the service has been down for longer than usual", async () => {
    const { state, load } = await usMap([{ id: "urn:a" }]);
    expect(await load()).not.toHaveProperty("asOf");
    state.empty = true;
    await vi.advanceTimersByTimeAsync(4 * 60_000);
    expect(await load()).toMatchObject({ alerts: [{ id: "urn:a" }], failed: [], asOf: NOW });
  });

  it("leaves out a storm warning that api.weather.gov no longer has, and only if its list is complete", async () => {
    const storm = (id: string, polygon = true) => ({ geometry: polygon ? { type: "Polygon", coordinates: square(-90, 35) } : null, properties: { id, event: "Special Weather Statement", messageType: "Alert", sent: "2026-10-19T17:00:00Z", expires: "2026-10-19T19:00:00Z" } });
    const rows = [{ id: "urn:replaced", event: "Severe Thunderstorm Warning" }, { id: "urn:plain", event: "Special Weather Statement" }, { id: "urn:wind" }];
    const storms = [storm("urn:storm"), storm("urn:plain", false)];
    const shown = async (more: boolean) => (await (await usMap(rows, { storms, more })).load()).alerts.map((a) => a.id).sort();
    expect(await shown(false)).toEqual(["urn:plain", "urn:storm", "urn:wind"]);
    expect(await shown(true)).toEqual(["urn:plain", "urn:replaced", "urn:storm", "urn:wind"]);
  });

  it("keeps a statement whose replacement can't be drawn yet: it has no polygon, and isn't on the map service", async () => {
    const plain = { geometry: null, properties: { id: "urn:next", event: "Special Weather Statement", messageType: "Update", sent: "2026-10-19T17:55:00Z", expires: "2026-10-19T19:00:00Z", references: [{ identifier: "urn:first" }] } };
    const other = { ...plain, properties: { ...plain.properties, id: "urn:other", references: [] } };
    const rows = [{ id: "urn:first", event: "Special Weather Statement" }, { id: "urn:cancelled", event: "Special Weather Statement" }];
    const { state, load } = await usMap(rows, { storms: [plain, other] });
    expect((await load()).alerts.map((a) => a.id)).toEqual(["urn:first"]);
    state.rows = [{ id: "urn:next", event: "Special Weather Statement" }];
    await vi.advanceTimersByTimeAsync(61_000);
    expect((await load()).alerts.map((a) => a.id)).toEqual(["urn:next"]);
  });

  it("draws an alert without the zones the service has no shape for, and says when it has none at all", async () => {
    const { load } = await usMap([{ id: "urn:a" }, { id: "urn:a", shapeless: true }, { id: "urn:b", shapeless: true }]);
    const r = await load();
    expect(r.alerts).toMatchObject([{ id: "urn:a", geometry: { type: "Polygon", coordinates: square(-97, 35) } }]);
    expect(r).toMatchObject({ failed: ["nws"], missing: ["urn:b"] });
  });

  it("reads every page of a list too long for one answer", async () => {
    const { state, load } = await usMap(Array.from({ length: 4_200 }, (_, i) => ({ id: `urn:${i % 210}.` })));
    const r = await load();
    expect(r.failed).toEqual([]);
    expect(r.alerts).toHaveLength(210);
    expect(state.urls.filter((u) => u.includes("resultOffset="))).toHaveLength(2);
  });
});
