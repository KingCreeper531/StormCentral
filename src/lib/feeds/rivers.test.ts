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
  setUpstreamTransport(async (url, { timeoutMs }) => {
    const u = new URL(url);
    asked.push(u);
    await new Promise((r) => setTimeout(r, Math.min(waitMs(u), timeoutMs)));
    if (waitMs(u) > timeoutMs) throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
    const out = reply(u);
    if (out === undefined) throw new HttpError("down", 404);
    if (out instanceof Error) throw out;
    return out;
  });
}
const isNew = (u: URL) => u.host === "api.waterdata.usgs.gov";
const cdnSeconds = (at: URLSearchParams, d: unknown) => (typeof riversFeed.maxAge === "number" ? riversFeed.maxAge : riversFeed.maxAge(at, d));
/** Minutes since the newest reading of the first gauge. */
const readingAge = (r: Awaited<ReturnType<typeof riversFeed.load>>) => (Date.now() - Date.parse(r.sites[0]!.discharge!.latestTime)) / 60_000;
/** USGS up to date at every moment of the clock, with these gauges. */
const upToDate = (u: URL, sites = ["06803500"]) => {
  const now = Date.now();
  if (isLegacy(u)) return { value: { timeSeries: legacy.value.timeSeries.map((s) => ({ ...s, values: [{ value: [{ dateTime: iso(now - 60_000), value: "321" }] }] })) } };
  if (collection(u) === "monitoring-locations") return answer(sites.map((s) => ({ type: "Feature", id: `USGS-${s}`, properties: { monitoring_location_name: "SALT CREEK" } })));
  if (collection(u) === "continuous") return answer(sites.flatMap((s) => Array.from({ length: 192 }, (_, i) => reading(s, "00060", now - i * 15 * 60_000, "200"))));
  return answer(sites.map((s) => reading(s, "00060", now, "200")));
};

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
    upstream((u) => working(u), () => 1_000);
    const [first] = await timed(riversFeed.load(at));
    expect(first.refreshing).toBeUndefined();
    expect(cdnSeconds(at, first)).toBe(600);
    vi.advanceTimersByTime(15 * 60_000);
    const [old, ms] = await timed(riversFeed.load(at));
    expect(ms).toBe(0);
    expect(old).toEqual({ ...first, refreshing: true });
    // Nobody may keep the older copy: the next one is there in a moment.
    expect(cdnSeconds(at, old)).toBe(0);
    await vi.advanceTimersByTimeAsync(10_000);
    const [next] = await timed(riversFeed.load(at));
    expect(next.refreshing).toBeUndefined();
    // Readings from over half an hour ago aren't shown as the river now.
    vi.advanceTimersByTime(31 * 60_000);
    expect((await timed(riversFeed.load(at)))[1]).toBeGreaterThan(500);
  });

  it("hands out the new readings as soon as USGS works again after a failed refresh", async () => {
    const at = somewhere();
    let up = true;
    upstream((u) => (up ? upToDate(u) : undefined), () => 500);
    await timed(riversFeed.load(at));
    vi.advanceTimersByTime(10 * 60_000);
    up = false;
    await timed(riversFeed.load(at));
    await vi.advanceTimersByTimeAsync(5_000);
    const [failed] = await timed(riversFeed.load(at));
    expect([failed.refreshing, cdnSeconds(at, failed)]).toEqual([undefined, 600]);
    up = true;
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    // This copy is over 20 minutes old: nobody may keep it, and the page asks again in a moment.
    const [old] = await timed(riversFeed.load(at));
    expect([old.refreshing, cdnSeconds(at, old)]).toEqual([true, 0]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(readingAge((await timed(riversFeed.load(at)))[0])).toBeLessThan(1);
  });

  it("asks for one thing per refresh, as the old service did: which gauges are near is known for an hour", async () => {
    const at = somewhere();
    upstream((u) => upToDate(u), () => 500);
    await timed(riversFeed.load(at));
    const before = asked.length;
    vi.advanceTimersByTime(35 * 60_000);
    const [r, ms] = await timed(riversFeed.load(at));
    expect(asked.slice(before).map(collection)).toEqual(["continuous"]);
    expect(ms).toBeLessThan(700);
    expect(readingAge(r)).toBeLessThan(1);
    vi.advanceTimersByTime(35 * 60_000);
    await timed(riversFeed.load(at));
    expect(asked.slice(before + 1).map(collection)).toEqual(["latest-continuous", "continuous"]);
  });

  it("never passes off the reading a gauge had when it was found as the river now", async () => {
    const at = somewhere();
    upstream((u) => upToDate(u, ["06803500", "06803555"]));
    expect((await timed(riversFeed.load(at)))[0].sites).toHaveLength(2);
    vi.advanceTimersByTime(35 * 60_000);
    upstream((u) => upToDate(u)); // the second gauge has nothing for the last two days
    expect((await timed(riversFeed.load(at)))[0].sites.map((s) => s.id)).toEqual(["06803500"]);
  });

  it("asks once when USGS says we asked too often, then leaves it alone for five minutes", async () => {
    vi.setSystemTime(NOW - 3 * 3_600_000); // over before the other tests start
    upstream((u) => (isNew(u) ? new HttpError("over the limit", 429) : upToDate(u)));
    const [r, ms] = await timed(riversFeed.load(somewhere()));
    expect(r.source).toBe("usgs-iv");
    expect(ms).toBeLessThan(500);
    expect(asked.filter(isNew)).toHaveLength(1);
    await timed(riversFeed.load(somewhere()));
    expect(asked.filter(isNew)).toHaveLength(1);
    vi.advanceTimersByTime(5 * 60_000);
    upstream((u) => upToDate(u));
    expect((await timed(riversFeed.load(somewhere())))[0].source).toBe("usgs-ogc");
  });

  it("says the service is busy, in words people read, when nothing else has the readings", async () => {
    vi.setSystemTime(NOW - 9 * 3_600_000);
    upstream((u) => (isNew(u) ? new HttpError("Upstream 429 for api.waterdata.usgs.gov", 429) : undefined));
    // The refused request, then one that isn't even sent.
    for (let i = 0; i < 2; i++) await expect(timed(riversFeed.load(somewhere()))).rejects.toMatchObject({ status: 429, message: "The river gauge service is busy. Try again in a few minutes." });
  });

  it("tries a dropped connection to the new service once more, as everywhere", async () => {
    let drop = true;
    upstream((u) => (isNew(u) && drop ? ((drop = false), new TypeError("fetch failed")) : upToDate(u)));
    expect((await timed(riversFeed.load(somewhere())))[0].source).toBe("usgs-ogc");
  });

  it("waits for the old service through its last weeks, when USGS holds every answer back a minute, if nothing else has the readings", async () => {
    vi.setSystemTime(NOW - 6 * 3_600_000);
    upstream((u) => (isNew(u) ? new HttpError("over the limit", 429) : upToDate(u)), (u) => (isLegacy(u) ? 76_000 : 100));
    const [r, ms] = await timed(riversFeed.load(somewhere()));
    expect([r.source, r.sites.length]).toEqual(["usgs-iv", 1]);
    expect(ms).toBeLessThan(77_000);
  });

  it("gives the current readings after 20 seconds when the old service is still busy", async () => {
    upstream((u) => (isLegacy(u) ? upToDate(u) : isOldLatest(u) ? answer([reading("06803500", "00060", NOW - 10 * 60_000, "200")]) : undefined), (u) => (isLegacy(u) ? 76_000 : 500));
    const [r, ms] = await timed(riversFeed.load(somewhere()));
    expect(r).toMatchObject({ source: "usgs-ogc", sites: [{ name: "USGS 06803500" }] });
    expect(ms).toBeLessThan(22_000);
  });
});
