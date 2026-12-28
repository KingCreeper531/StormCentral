import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AlertsResponse } from "../api/types";
import { newest } from "../warnings-age";
import { newsFor, remember, type Told } from "../alerting/told";

/** What the weather service's map has, and when it got its newest. */
const map = vi.hoisted(() => ({ alerts: [] as object[], made: 0 }));
vi.mock("./hazards", () => ({ loadNws: vi.fn(async () => ({ alerts: map.alerts, missing: [] })), wwaSays: () => ({ made: map.made, vtec: new Map() }) }));

const MIN = 60_000;
let start = 0;
const iso = (min: number) => new Date(start + min * MIN).toISOString();
const square = { type: "Polygon", coordinates: [[[-98, 34], [-96, 34], [-96, 36], [-98, 36], [-98, 34]]] };
/** As the weather service has it. */
const nws = (n: number, sent: number, ends: number, over: object = {}) => ({
  geometry: square,
  properties: { id: `nws-${n}-${sent}`, event: "Tornado Warning", sent: iso(sent), expires: iso(ends), ends: iso(ends), description: "Take cover.", parameters: { VTEC: [`/O.NEW.KOUN.TO.W.${String(n).padStart(4, "0")}.261224T0000Z-261224T0100Z/`] }, ...over },
});
/** As the archive has it. */
const iem = (n: number, sent: number, ends: number, over: object = {}) => ({
  id: `OUN.TO.W.${n}.${sent}`,
  geometry: square,
  properties: { ps: "Tornado Warning", wfo: "OUN", phenomena: "TO", significance: "W", eventid: n, year: 2026, issue: iso(sent), polygon_begin: iso(sent), polygon_end: iso(ends), expire_utc: iso(ends), product_id: "202612240000-KOUN-WFUS54-TOROUN", ...over },
});
const river = { ...iem(9, -60, 9_000), properties: { ...iem(9, -60, 9_000).properties, ps: "Flood Warning", phenomena: "FL" } };

let hour = 0;
let service: object[] | null | "hangs";
let archive: object | null;
let asked: string[];
/** The national list's answers one by one, and how long each takes. */
let next: (() => object[] | null) | undefined;
let slow = 0;
let alertsFeed: typeof import("./alerts").alertsFeed;
beforeEach(async () => {
  // Each with nothing kept from the test before. The clock here runs faster than a file is read: all are read first.
  vi.resetModules();
  const [feeds, { setUpstreamTransport }, { HttpError }] = await Promise.all([import("./alerts"), import("./upstream"), import("../api/http-error"), import("./archive-list"), import("./everything")]);
  alertsFeed = feeds.alertsFeed;
  start = Date.UTC(2026, 11, 24, 2 * hour++);
  vi.useFakeTimers({ now: start });
  asked = [];
  next = undefined;
  setUpstreamTransport(async (url, { timeoutMs }) => {
    asked.push(url);
    if (url.includes("mesonet")) {
      if (!archive) throw new HttpError("no", 503, url);
      return archive;
    }
    if (next && url.includes("event=")) {
      const features = next();
      if (slow) await new Promise((r) => setTimeout(r, slow));
      if (!features) throw new HttpError("no", 503, url);
      return { features, updated: iso(0) };
    }
    if (service === "hangs") return new Promise((_, no) => setTimeout(() => no(new DOMException("", "TimeoutError")), timeoutMs));
    if (!service || !url.includes("event=")) throw new HttpError("no", 503, url);
    return { features: service, updated: iso(0) };
  });
});
afterEach(() => void vi.useRealTimers());
const at = async (min: number, query = "scope=national") => {
  vi.setSystemTime(start + min * MIN);
  const p = alertsFeed.load(new URLSearchParams(query)) as Promise<AlertsResponse>;
  p.catch(() => {});
  await vi.advanceTimersByTimeAsync(8_000);
  return p;
};
const list = (min: number, ...features: object[]) => (archive = { generated_at: iso(min), features: [...features, river] });
const ids = (r: AlertsResponse) => r.alerts.map((a) => a.id).sort();

it("asks the archive only once the weather service's list is over 2 minutes old, and is gone with its first answer", async () => {
  service = [nws(1, -5, 40)];
  expect(await at(0)).not.toHaveProperty("from");
  service = null;
  list(1.5, iem(1, -5, 40), iem(2, 1, 45));
  expect(await at(1.5)).not.toHaveProperty("from");
  expect(asked.some((u) => u.includes("mesonet"))).toBe(false);
  list(2.6, iem(1, -5, 40), iem(2, 1, 45));
  const got = await at(2.6);
  expect(got).toMatchObject({ from: "iem", listChanged: iso(0) });
  // The weather service's own words where nothing newer was sent.
  expect(ids(got)).toEqual(["iem-OUN.TO.W.2.1", "nws-1--5"]);
  expect(await at(2.8)).toBe(got);
  expect(asked.filter((u) => u.includes("mesonet"))).toHaveLength(1);
  // Long after, too.
  list(30, iem(1, -5, 40), iem(2, 1, 45));
  expect((await at(30)).from).toBe("iem");
  service = [nws(2, 1, 45)];
  const back = await at(31);
  expect(back).not.toHaveProperty("from");
  expect(newest(back, { data: got, dataUpdatedAt: Date.now() - MIN }, Date.now())).toBe(back);
});

it("knows a warning by the weather service's number: a new end is told, one that's gone is over, and nothing is told twice", async () => {
  service = [nws(1, -20, 40), nws(3, -20, 40), nws(4, 0, 40), nws(5, -5, 40, { event: "Special Weather Statement", parameters: {} })];
  const own = await at(0);
  service = null;
  list(2.6, iem(1, 2, 70, { is_emergency: true }));
  // Missing from one list, that could be half of one.
  expect(ids(await at(2.6))).toContain("nws-3--20");
  expect(await at(2.9)).toMatchObject({ from: "iem", alerts: expect.arrayContaining([expect.objectContaining({ id: "nws-3--20" })]) as unknown });
  list(4, iem(1, 2, 70, { is_emergency: true }));
  const got = await at(4);
  // 3 is over; 4 had only just come and may be missing from the archive; it has no statements at all.
  expect(ids(got)).toEqual(["iem-OUN.TO.W.1.2", "nws-4-0", "nws-5--5"]);
  const first = got.alerts.find((a) => a.id.startsWith("iem"))!;
  expect(first).toMatchObject({ ends: iso(70), references: ["nws-1--20"], tags: ["TORNADO EMERGENCY"], issued: iso(-20) });
  const told: Told = { ends: {}, levels: {} };
  for (const n of newsFor(told, own.alerts, "home", Date.now())) remember(told, n);
  expect(newsFor(told, [{ ...first, tags: [] }], "home", Date.now())).toEqual([]);
  expect(newsFor(told, [first], "home", Date.now())).toHaveLength(1);
});

it("doesn't bring back what the weather service had dropped when the archive's list was made", async () => {
  service = [nws(1, -20, 40)];
  await at(3);
  service = null;
  // 2 was cancelled; 3 was sent after the weather service's last list.
  list(2.5, iem(1, -20, 40), iem(2, -30, 40), iem(3, 2.5, 40));
  await at(5.6);
  expect(ids(await at(5.9))).toEqual(["iem-OUN.TO.W.3.2.5", "nws-1--20"]);
  list(6.8, iem(1, -20, 40), iem(3, 2.5, 40));
  expect(ids(await at(6.9))).toEqual(["iem-OUN.TO.W.3.2.5", "nws-1--20"]);
});

it("comes within seconds when the weather service hangs, also for a place", async () => {
  service = [];
  await at(0);
  service = "hangs";
  list(6, iem(1, 4, 40));
  vi.setSystemTime(start + 6 * MIN);
  const took = async (query: string) => {
    const from = Date.now();
    let done = 0;
    const p = (alertsFeed.load(new URLSearchParams(query)) as Promise<AlertsResponse>).finally(() => (done = Date.now() - from));
    for (let i = 0; i < 100 && !done; i++) await vi.advanceTimersByTimeAsync(200);
    expect((await p).from).toBe("iem");
    return done;
  };
  // It may only be slow, until it has failed.
  expect(await took("scope=national")).toBeLessThanOrEqual(5_200);
  expect(await took("lat=35&lon=-97")).toBeLessThanOrEqual(8_000);
  await vi.advanceTimersByTimeAsync(25_000);
  expect(await took("scope=national")).toBeLessThanOrEqual(3_200);
  await vi.advanceTimersByTimeAsync(25_000);
  expect(await took("scope=national")).toBeLessThanOrEqual(1_200);
});

describe("on a server that only asks when somebody looks", () => {
  const looks = async () => {
    const p = alertsFeed.load(new URLSearchParams("scope=national")) as Promise<AlertsResponse>;
    p.catch(() => {});
    await vi.advanceTimersByTimeAsync(12_000);
    return p;
  };
  it.each(["just started", "idle for an hour"])("isn't used for one failure, nor because the weather service is slow (%s)", async (which) => {
    const idle = which !== "just started";
    if (idle) {
      service = [nws(1, -5, 90)];
      await at(0);
      vi.setSystemTime(start + 60 * MIN);
    }
    list(idle ? 60 : 0, iem(1, -5, 90));
    // Its answer and the second try right after it fail, the next is there; then it takes 4 seconds.
    const answers = [null, null, [nws(1, -5, 90)]];
    slow = 0;
    next = () => (answers.length ? answers.shift()! : [nws(1, -5, 90)]);
    expect(await looks()).not.toHaveProperty("from");
    vi.setSystemTime(Date.now() + 10 * MIN);
    slow = 4_000;
    const got = await looks();
    expect(got).not.toHaveProperty("from");
    expect(got.alerts[0]!.description).toBe("Take cover.");
  });

  it("is used once it has failed again", async () => {
    service = null;
    list(0, iem(1, -5, 90));
    expect((await looks()).from).toBe("iem");
  });
});

it("is asked about once a minute when it fails, however many come", async () => {
  service = [];
  await at(0);
  service = null;
  for (const answer of [null, { generated_at: iso(3), features: [] }]) {
    archive = answer;
    asked = [];
    for (let s = 0; s < 120; s += 2) {
      vi.setSystemTime(Math.max(Date.now(), start + 3 * MIN));
      const p = alertsFeed.load(new URLSearchParams("scope=national"));
      p.catch(() => {});
      await vi.advanceTimersByTimeAsync(2_000);
    }
    // A failed question is tried a second time at once.
    expect(asked.filter((u) => u.includes("mesonet")).length).toBeLessThanOrEqual(6);
  }
});

it("is some of a place's warnings only, never none", async () => {
  service = [];
  await at(0);
  service = null;
  list(5, iem(1, 4, 40));
  expect(await at(5, "lat=35&lon=-97")).toMatchObject({ partial: true, from: "iem", alerts: [{ id: "iem-OUN.TO.W.1.4" }] });
  expect(await at(5, "lat=40&lon=-90")).toMatchObject({ partial: true, from: "iem", alerts: [] });
});

it("isn't used when it's empty, old or silent itself: then the list is the last one, with its age, or there's an error", async () => {
  service = [nws(1, -5, 40)];
  await at(0);
  service = null;
  for (const [min, answer] of [[2.6, { generated_at: iso(2.6), features: [] }], [2.7, { generated_at: iso(-10), features: [river] }], [2.8, null]] as const) {
    archive = answer;
    expect(await at(min)).toMatchObject({ old: 150, alerts: [{ id: "nws-1--5" }] });
  }
  await expect(at(30)).rejects.toMatchObject({ status: 503 });
});

it("keeps last year's warning and this year's of the same number apart", async () => {
  const far = { type: "Polygon", coordinates: [[[-95, 34], [-94, 34], [-94, 35], [-95, 35], [-95, 34]]] };
  service = [nws(1, -5, 40)];
  await at(0);
  service = null;
  const theNew = { ...iem(1, 2, 45), geometry: far };
  // Beside the weather service's own, which the archive has too: nothing says that the new one takes its place.
  list(4, iem(1, -5, 40), theNew);
  const both = await at(4);
  expect(ids(both).filter((id) => !id.includes("9"))).toEqual(["iem-OUN.TO.W.1.2", "nws-1--5"]);
  expect(both.alerts.flatMap((a) => a.references ?? [])).toEqual([]);
  // Gone from two of the archive's lists, the old one is over, and only that.
  list(6, theNew);
  await at(6);
  list(8, theNew);
  expect(ids(await at(8)).filter((id) => !id.includes("9"))).toEqual(["iem-OUN.TO.W.1.2"]);
});

it("keeps a special marine warning, which the archive calls by another name, and takes a new one from it", async () => {
  const sea = (n: number) => ({ event: "Special Marine Warning", parameters: { VTEC: [`/O.NEW.KTAE.MA.W.${String(n).padStart(4, "0")}.261224T0000Z-261224T0100Z/`], maxWindGust: ["34 knots"] } });
  const marine = (n: number, sent: number, ends: number) => iem(n, sent, ends, { ps: "Marine Warning", wfo: "TAE", phenomena: "MA", product_id: "202612240000-KTAE-WHUS52-SMWTAE", windtag: 34 });
  service = [nws(326, -5, 40, sea(326))];
  await at(0);
  service = null;
  list(2.6, marine(326, -5, 40), marine(327, 2, 50));
  // One that none of its lists has is over after two of them: these are in all.
  for (const min of [2.6, 4, 6, 8]) {
    list(min, marine(326, -5, 40), marine(327, 2, 50));
    await at(min);
  }
  const got = await at(8.1);
  expect(ids(got)).toEqual(["iem-OUN.TO.W.327.2", "nws-326--5"]);
  expect(got.alerts.map((a) => a.event)).toEqual(["Special Marine Warning", "Special Marine Warning"]);
  // Its wind is in knots, as in the bulletin.
  expect(got.alerts.map((a) => a.hazards.maxWind)).toEqual(["34 knots", "34 knots"]);
});

it("has no statements about storms below warning strength: a place hears of those from the weather service's map", async () => {
  service = null;
  list(2.6, iem(1, -5, 40));
  await at(2.6);
  const statement = (id: string, west: number) => ({ id, event: "Special Weather Statement", rank: 20, sent: iso(-5), expires: iso(35), ends: null, geometry: { type: "Polygon", coordinates: [[[west, 34], [west + 2, 34], [west + 2, 36], [west, 36], [west, 34]]] } });
  Object.assign(map, { alerts: [statement("here", -98), statement("beside", -96.995)], made: start });
  expect(await at(5, "lat=35&lon=-97")).toMatchObject({ from: "iem", othersUpdated: iso(0), alerts: [{ event: "Tornado Warning" }, { id: "here", geometry: null }] });
  Object.assign(map, { alerts: [], made: 0 });
});
