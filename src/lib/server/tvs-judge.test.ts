import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AlertsResponse, WeatherAlert } from "../api/types";
import type { StormCell } from "../feeds/storm-cells";
import { destination } from "../geo";
import { radarSite } from "../radar/site-utils";
import { BUCKET, MOST_BYTES, readable, timeOf } from "./prob-severe";

const lists = vi.hoisted(() => ({ us: null as unknown, canada: null as unknown, reports: null as unknown }));
vi.mock("../feeds/alerts", () => ({ national: async () => (lists.us instanceof Error ? Promise.reject(lists.us) : lists.us) }));
vi.mock("../feeds/hazards", () => ({ hazardsFeed: { load: async () => (lists.canada instanceof Error ? Promise.reject(lists.canada) : lists.canada) } }));
vi.mock("../feeds/storm-reports", () => ({ stormReportsFeed: { load: async () => (lists.reports instanceof Error ? Promise.reject(lists.reports) : { reports: lists.reports }) } }));
const { forget, judge, middleMotion, rotationsOf, scansOf } = await import("./tvs-judge");

const NOW = Date.parse("2031-05-04T00:03:00Z");
const ago = (min: number, at = NOW) => new Date(at - min * 60_000).toISOString();
const TLX = radarSite("TLX")!;
const spot = destination(TLX, 90, 60);
const cell = (o: Partial<StormCell> = {}): StormCell => ({ id: "TLX-A3", radar: "TLX", stormId: "A3", ...spot, time: ago(3), tvs: "TVS", rangeKm: 60, motion: { fromDeg: 270, speedKt: 20 }, hailProb: 0, severeHailProb: 0, maxHailIn: 0, meso: null, vil: 40, maxDbz: 55, topKft: 40, ...o });
const small = (ids: ReadonlySet<string>) => [...ids];

const square = ({ lat, lon }: { lat: number; lon: number }, r: number) => ({ type: "Polygon" as const, coordinates: [[[lon - r, lat - r], [lon + r, lat - r], [lon + r, lat + r], [lon - r, lat + r], [lon - r, lat - r]]] });
const storm = (pct: string, at = spot) => ({ geometry: square(at, 0.05), models: { probtor: { PROB: pct } } });
const file = (features: object[], product = "ProbSevere 3.0") => JSON.stringify({ product, features });
const us = (o: Partial<AlertsResponse> = {}): AlertsResponse => ({ alerts: [], updated: ago(0), ...o });
const warning = (o: Partial<WeatherAlert> = {}) => ({ id: "w", event: "Tornado Warning", tags: [], source: "nws", geometry: square(spot, 0.4), ends: ago(-30), expires: ago(-30), ...o }) as WeatherAlert;

/** The bucket at `min` minutes before now. */
const key = (min = 2, at = NOW) => {
  const s = ago(min, at).replace(/[-:]/g, "");
  return `ProbSevere/${s.slice(0, 8)}/MRMS_PROBSEVERE_${s.slice(0, 8)}_${s.slice(9, 15)}.json`;
};
const listing = (...keys: string[]) => `<ListBucketResult>${keys.map((k) => `<Contents><Key>${k}</Key></Contents>`).join("")}</ListBucketResult>`;
let asked: string[] = [];
function bucket(body: BodyInit | (() => Response | Promise<Response>), keys = [key(4), key()], names = listing(...keys)) {
  asked = [];
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    if (url.startsWith(`${BUCKET}/?`)) return new Response(names);
    return typeof body === "function" ? body() : new Response(body);
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  delete (globalThis as { __stormcentralProbSevere?: { file: unknown } }).__stormcentralProbSevere?.file;
  lists.us = us();
  lists.canada = { alerts: [], failed: [], updated: ago(0) };
  lists.reports = [];
  forget([]);
  bucket(file([storm("0")]));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("which triangles our server calls small", () => {
  it("is one where NOAA's newest file sees nothing", async () => {
    const cells = [cell(), cell({ id: "TLX-B1", stormId: "B1", tvs: null }), cell({ id: "TLX-C1", tvs: "ETVS", ...destination(TLX, 0, 60) })];
    expect(small(await judge(cells))).toEqual(["TLX-A3"]);
    expect(asked).toHaveLength(2);
    expect(asked[1]).toBe(`${BUCKET}/${key()}`);
    // The night before is asked for too: it's three minutes past midnight.
    expect(decodeURIComponent(asked[0]!)).toContain("start-after=ProbSevere/20310503/MRMS_PROBSEVERE_20310503_235800.json");
  });

  it("asks nobody without a TVS, nor right after a start", async () => {
    await judge([cell({ tvs: null }), cell({ id: "TLX-C1", tvs: "ETVS" })]);
    forget();
    expect(small(await judge([cell()]))).toEqual([]);
    expect(asked).toEqual([]);
    // What was there then stays large for half an hour, another storm doesn't.
    const other = cell({ id: "TLX-Z9", ...destination(TLX, 270, 60) });
    expect(small(await judge([cell(), other]))).toEqual(["TLX-Z9"]);
    vi.setSystemTime(NOW + 31 * 60_000);
    lists.us = us({ updated: ago(-31) });
    bucket(file([storm("0")]), [key(2, NOW + 31 * 60_000)]);
    expect(small(await judge([cell({ time: ago(-28) })]))).toEqual(["TLX-A3"]);
  });

  it("reads a file once for everybody", async () => {
    await Promise.all([judge([cell()]), judge([cell()])]);
    expect(asked).toHaveLength(2);
    await judge([cell()]);
    // The list again, for a newer one. There is none.
    expect(asked.filter((u) => !u.includes("?"))).toHaveLength(1);
  });

  it.each<[string, () => void]>([
    ["the storm has 1%", () => bucket(file([storm("1")]))],
    ["a storm's outline is empty", () => bucket(file([storm("0"), { ...storm("70"), geometry: { type: "Polygon", coordinates: [[]] } }]))],
    ["a storm's outline is missing", () => bucket(file([storm("0"), { ...storm("70"), geometry: { type: "Polygon", coordinates: null } }]))],
    ["a storm's outline has lat and lon swapped", () => bucket(file([storm("0"), storm("70", { lat: spot.lon, lon: spot.lat })]))],
    ["a storm's percentage is no number of one", () => bucket(file([storm("0 (40)")]))],
    ["a tornado was reported beside it", () => (lists.reports = [{ kind: "tornado", time: ago(5), ...destination(spot, 0, 8) }])],
    ["the reports can't be had", () => (lists.reports = new Error("no"))],
    ["the file is cut off", () => bucket(file([storm("0")]).slice(0, 60))],
    ["the file is another version's", () => bucket(file([storm("0")], "ProbSevere 4.0"))],
    ["the file has no storms", () => bucket(file([]))],
    ["the file is too large and says so", () => bucket(() => new Response("{}", { headers: { "content-length": String(MOST_BYTES + 1) } }))],
    ["the file is too large and doesn't say so", () => bucket(() => new Response(file([storm("0")]) + " ".repeat(MOST_BYTES)))],
    ["the file isn't there", () => bucket(() => new Response("no", { status: 404 }))],
    ["the newest is 6 minutes old", () => bucket(file([storm("0")]), [key(6)])],
    ["the list has none", () => bucket(file([storm("0")]), [])],
    ["the list is something else", () => bucket(file([storm("0")]), [], "<html>sorry</html>")],
    ["nobody can be reached", () => vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("fetch failed")))],
    ["a Tornado Warning holds there", () => (lists.us = us({ alerts: [warning()] }))],
    ["a Severe Thunderstorm Warning there says that a tornado is possible", () => (lists.us = us({ alerts: [warning({ event: "Severe Thunderstorm Warning", tags: ["TORNADO POSSIBLE"] })] }))],
    ["a Tornado Warning's end can't be read", () => (lists.us = us({ alerts: [warning({ ends: "soon" })] }))],
    ["the warnings can't be had", () => (lists.us = new Error("no"))],
    ["the warnings are old", () => (lists.us = us({ updated: ago(6) }))],
    ["the warnings are an archive's", () => (lists.us = us({ from: "iem" }))],
    ["a warning can't be read", () => (lists.us = us({ unread: 1 }))],
    ["a Tornado Warning has no outline", () => (lists.us = us({ noOutline: [warning({ geometry: null })] }))],
  ])("is none when %s", async (_, given) => {
    given();
    expect(small(await judge([cell()]))).toEqual([]);
  });

  it("goes by Tornado Warnings alone, those in effect", async () => {
    lists.us = us({ alerts: [warning({ event: "Severe Thunderstorm Warning" }), warning({ ends: ago(1) }), warning({ geometry: square(destination(spot, 0, 200), 0.4) })], noOutline: [warning({ event: "Flash Flood Warning", geometry: null })] });
    expect(small(await judge([cell()]))).toEqual(["TLX-A3"]);
  });

  it("goes by a report where the storm was then, and by none of another kind, place or time", async () => {
    // 60 knots to the east for 25 minutes: 46 km.
    const fast = cell({ motion: { fromDeg: 270, speedKt: 60 } });
    const then = destination(spot, 270, 41);
    lists.reports = [{ kind: "funnel", time: ago(25), ...then }];
    expect(small(await judge([fast]))).toEqual([]);
    forget([]);
    lists.reports = [{ kind: "tornado", time: ago(40), ...spot }, { kind: "hail", time: ago(5), ...spot }, { kind: "tornado", time: ago(5), ...destination(spot, 0, 60) }];
    expect(small(await judge([fast]))).toEqual(["TLX-A3"]);
    // It stays large when the report has grown old, as after a sign in NOAA's file.
    lists.reports = [{ kind: "tornado", time: ago(5), ...spot }];
    expect(small(await judge([fast]))).toEqual([]);
    lists.reports = [];
    expect(small(await judge([fast]))).toEqual([]);
  });

  it("finds a fast storm where it was reported, however long NOAA takes", async () => {
    const fast = cell({ motion: { fromDeg: 270, speedKt: 70 } });
    lists.reports = [{ kind: "tornado", time: ago(1), ...destination(spot, 90, 6.5) }];
    bucket(() => {
      vi.setSystemTime(NOW + 3_700);
      return new Response(file([storm("0")]));
    });
    expect(small(await judge([fast]))).toEqual([]);
  });

  it("asks for Canada's warnings beside the border, and is none without them", async () => {
    const DTX = radarSite("DTX")!;
    const at = destination(DTX, 90, 90); // in Ontario
    const there = () => judge([cell({ id: "DTX-A1", radar: "DTX", ...at, rangeKm: 90 })]).then(small);
    bucket(file([storm("0", at)]));
    expect(await there()).toEqual(["DTX-A1"]);
    for (const canada of [new Error("no"), { alerts: [], failed: ["eccc"], updated: ago(0) }, { alerts: [], failed: [], unsure: true, updated: ago(0) }, { alerts: [warning({ source: "eccc", geometry: square(at, 0.4) })], failed: [], updated: ago(0) }]) {
      lists.canada = canada;
      forget([]);
      expect(await there()).toEqual([]);
    }
  });

  it("becomes large at once when there is a sign, and stays so", async () => {
    expect(small(await judge([cell()]))).toEqual(["TLX-A3"]);
    bucket(file([storm("3")]), [key(1)]);
    expect(small(await judge([cell()]))).toEqual([]);
    bucket(file([storm("0")]), [key(0)]);
    expect(small(await judge([cell()]))).toEqual([]);
  });
});

describe("what the rule is told", () => {
  it("gives a storm without a way of its own the middle one of its radar's", () => {
    const m = (fromDeg: number, speedKt: number) => ({ fromDeg, speedKt });
    expect(middleMotion([])).toBeNull();
    const turned = middleMotion([m(350, 10), m(10, 40), m(20, 30)])!;
    expect(turned.fromDeg).toBeCloseTo(10);
    expect(turned.speedKt).toBe(30);
    expect(middleMotion([m(200, 10), m(220, 20)])!).toEqual({ fromDeg: expect.closeTo(210), speedKt: 15 });
    const cells = [cell({ motion: null }), cell({ id: "TLX-B1", tvs: null, motion: m(240, 30) }), cell({ id: "FWS-B1", radar: "FWS", tvs: null, motion: m(90, 5) })];
    expect(rotationsOf(cells)[0]!.motion).toEqual({ fromDeg: expect.closeTo(240), speedKt: 30 });
    expect(rotationsOf([cell({ motion: null })])[0]!.motion).toBeNull();
  });

  it("knows the radars of the 48 states, each with its newest scan, storms without rotation too", () => {
    const scans = scansOf([cell(), cell({ id: "TLX-B1", tvs: null, time: ago(1) }), ...["JUA", "HKI", "AHG", "GUA", "XYZ"].map((radar) => cell({ id: `${radar}-A1`, radar }))]);
    expect(scans).toEqual([{ radar: "TLX", lat: TLX.lat, lon: TLX.lon, scan: NOW - 60_000 }]);
  });

  it("takes a file only when each of its storms can be read", () => {
    const of = (...features: object[]) => readable({ features });
    expect(of(storm("0"), storm("70"), storm("2.5"))).toBe(true);
    const part = storm("5").geometry.coordinates;
    expect(of({ ...storm("5"), geometry: { type: "MultiPolygon", coordinates: [part, part] } })).toBe(true);
    expect(of({ ...storm("5"), geometry: { type: "MultiPolygon", coordinates: [part, [[]]] } })).toBe(false);
    for (const pct of ["-1", "", "<1", "101", "0 (40)", "NaN"]) expect(of(storm(pct))).toBe(false);
    expect([null, {}, { features: [{}] }].map(readable)).toEqual([false, false, false]);
  });

  it("reads the time from a file's name", () => {
    expect(timeOf("ProbSevere/20261228/MRMS_PROBSEVERE_20261228_225038.json")).toBe(Date.parse("2026-12-28T22:50:38Z"));
    expect(timeOf("ProbSevere/20261228/other.json")).toBeNaN();
  });
});
