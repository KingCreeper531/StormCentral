import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../api/http";
import { riversFeed } from "./rivers";
import { setUpstreamTransport } from "./upstream";

const NOW = Date.UTC(2026, 11, 23, 0, 10);
const iso = (t: number) => new Date(t).toISOString().replace(".000Z", "+00:00");

/** One feature as api.waterdata.usgs.gov sends it (shape from USGS's own recorded answers: values are strings, or null under ice). */
const reading = (site: string, code: string, t: number, value: string | null, extra: object = {}) => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [-96.7, 40.8] },
  id: `${site}-${code}-${t}`,
  properties: { monitoring_location_id: `USGS-${site}`, parameter_code: code, time: iso(t), time_series_id: `${site}-${code}`, unit_of_measure: code === "00060" ? "ft^3/s" : "ft", value, ...extra },
});
const answer = (features: object[]) => ({ type: "FeatureCollection", features, numberReturned: features.length });

/** Flow every 15 minutes for two days, doubling over the last one. */
const flow = (site: string) => Array.from({ length: 192 }, (_, i) => reading(site, "00060", NOW - i * 15 * 60_000 - 10 * 60_000, i < 96 ? "200" : "100"));

const legacy = {
  value: {
    timeSeries: [
      {
        sourceInfo: { siteName: "SALT CREEK AT LINCOLN, NEBR.", siteCode: [{ value: "06803500" }], geoLocation: { geogLocation: { latitude: 40.85, longitude: -96.68 } } },
        variable: { variableCode: [{ value: "00060" }], unit: { unitCode: "ft3/s" }, noDataValue: -999999 },
        values: [{ value: [{ dateTime: iso(NOW - 20 * 60_000), value: "321" }] }],
      },
    ],
  },
};

const isLegacy = (u: URL) => u.host === "waterservices.usgs.gov";
const isOldLatest = (u: URL) => u.pathname.includes("/v0/");
const collection = (u: URL) => u.pathname.match(/\/v1\/collections\/([\w-]+)\//)?.[1];

let asked: URL[] = [];
/** Answers each source after its own wait; anything not listed is down. */
function upstream(reply: (u: URL) => unknown, waitMs: (u: URL) => number = () => 0) {
  asked = [];
  setUpstreamTransport(async (url) => {
    const u = new URL(url);
    asked.push(u);
    await new Promise((r) => setTimeout(r, waitMs(u)));
    const out = reply(u);
    if (out === undefined) throw new HttpError("down", 404);
    return out;
  });
}

let place = 0;
/** A place of its own per test: the cache is shared by the whole process. */
const somewhere = () => new URLSearchParams({ lat: "40.8", lon: "-96.7", radiusKm: String(20 + place++) });
/** Lets the timers run until `p` settles, and says how long that took. */
async function timed<T>(p: Promise<T>): Promise<[T, number]> {
  const from = Date.now();
  let done = 0;
  void p.then(
    () => (done = Date.now()),
    () => (done = Date.now()),
  );
  while (!done) await vi.advanceTimersByTimeAsync(100);
  return [await p, done - from];
}

const working = (u: URL, site = "06803500") => {
  if (isLegacy(u)) return legacy;
  switch (collection(u)) {
    case "latest-continuous":
      return answer([
        reading(site, "00060", NOW - 10 * 60_000, "200"),
        reading(site, "00065", NOW - 10 * 60_000, "4.2"),
        reading("06803555", "00060", Date.UTC(2014, 9, 1), "74"), // ended in 2014
      ]);
    case "continuous":
      return answer([...flow(site), reading(site, "00065", NOW - 10 * 60_000, "4.2")]);
    case "monitoring-locations":
      return answer([{ type: "Feature", id: `USGS-${site}`, properties: { monitoring_location_name: "SALT CREEK AT LINCOLN, NEBR." } }]);
  }
};

beforeEach(() => vi.useFakeTimers({ now: NOW }));
afterEach(() => {
  setUpstreamTransport(async () => ({}));
  vi.useRealTimers();
});

describe("riversFeed", () => {
  it("answers from USGS's new service without waiting for the old one, with names, history and the 24 hour change", async () => {
    upstream((u) => working(u), (u) => (isLegacy(u) ? 11_000 : 500));
    const [r, ms] = await timed(riversFeed.load(somewhere()));
    expect(ms).toBeLessThan(1_500);
    expect(asked.some(isLegacy)).toBe(false);
    expect(r.sites).toHaveLength(1);
    const s = r.sites[0]!;
    expect(s).toMatchObject({ id: "06803500", name: "Salt Creek at Lincoln, Nebr." });
    expect(s.discharge).toMatchObject({ latest: 200, unit: "ft3/s", change24h: 1 });
    expect(s.discharge!.series.length).toBeGreaterThanOrEqual(47);
    expect(s.gageHeight).toMatchObject({ latest: 4.2, unit: "ft" });
  });

  it("asks only for streams, the three readings it shows, and the gauges it found", async () => {
    upstream((u) => working(u, "01234567")); // a gauge no other test has asked the name of
    await timed(riversFeed.load(somewhere()));
    const filter = (c: string) => asked.find((u) => collection(u) === c)!.searchParams.get("filter");
    expect(filter("latest-continuous")).toBe("parameter_code IN ('00060','00065','00010') AND site_type_code IN ('ST','ST-CA','ST-DCH','ST-TS')");
    expect(filter("continuous")).toBe("monitoring_location_id IN ('USGS-01234567') AND parameter_code IN ('00060','00065','00010')");
    expect(asked.find((u) => collection(u) === "continuous")!.searchParams.get("time")).toBe("P2D");
    expect(filter("monitoring-locations")).toBe("id IN ('USGS-01234567')");
  });

  it("falls back to the old service at once when the new one fails, or lacks the history", async () => {
    for (const broken of [undefined, answer([])]) {
      upstream((u) => (collection(u) === "continuous" ? broken : working(u)));
      const [r, ms] = await timed(riversFeed.load(somewhere()));
      expect(r).toMatchObject({ source: "usgs-iv", sites: [{ discharge: { latest: 321 } }] });
      expect(ms).toBeLessThan(500);
    }
  });

  it("asks the old service too when the new one is slow, and takes the first answer", async () => {
    upstream((u) => working(u), (u) => (isLegacy(u) ? 1_000 : 60_000));
    const [r, ms] = await timed(riversFeed.load(somewhere()));
    expect(r.source).toBe("usgs-iv");
    expect(ms).toBeLessThan(5_500);
  });

  it("still has the current readings when only the latest ones can be had", async () => {
    upstream((u) => (isOldLatest(u) ? answer([reading("06803500", "00060", NOW - 10 * 60_000, "200")]) : undefined));
    const [r] = await timed(riversFeed.load(somewhere()));
    expect(r).toMatchObject({ source: "usgs-ogc", sites: [{ name: "USGS 06803500", discharge: { latest: 200 } }] });
  });

  it("says there are no gauges as soon as both new queries agree", async () => {
    upstream(
      (u) => (isLegacy(u) ? { value: { timeSeries: [] } } : answer([])),
      (u) => (isLegacy(u) ? 11_000 : 300),
    );
    const [r, ms] = await timed(riversFeed.load(somewhere()));
    expect(r.sites).toEqual([]);
    expect(ms).toBeLessThan(1_000);
  });

  it("doesn't take the new service's word for no gauges when its plain list has some", async () => {
    upstream((u) => (isLegacy(u) ? legacy : isOldLatest(u) ? answer([reading("06803500", "00060", NOW - 10 * 60_000, "200")]) : answer([])));
    const [r] = await timed(riversFeed.load(somewhere()));
    expect(r).toMatchObject({ source: "usgs-iv", sites: [{ id: "06803500" }] });
  });

  it("gives the older copy at once for up to half an hour, and says the next one is coming", async () => {
    const at = somewhere();
    const age = (d: unknown) => (typeof riversFeed.maxAge === "number" ? riversFeed.maxAge : riversFeed.maxAge(at, d));
    upstream((u) => working(u), () => 1_000);
    const [first] = await timed(riversFeed.load(at));
    expect(first.refreshing).toBeUndefined();
    expect(age(first)).toBe(600);
    vi.advanceTimersByTime(15 * 60_000);
    const [old, ms] = await timed(riversFeed.load(at));
    expect(ms).toBe(0);
    expect(old).toEqual({ ...first, refreshing: true });
    // Nobody may keep the older copy: the next one is there in a moment.
    expect(age(old)).toBe(0);
    await vi.advanceTimersByTimeAsync(10_000);
    const [next] = await timed(riversFeed.load(at));
    expect(next.refreshing).toBeUndefined();
    // Readings from over half an hour ago aren't shown as the river now.
    vi.advanceTimersByTime(31 * 60_000);
    expect((await timed(riversFeed.load(at)))[1]).toBeGreaterThan(500);
  });
});
