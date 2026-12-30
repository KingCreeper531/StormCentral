import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { addDays, CHANGES, type SavedDay } from "../src/lib/forecast-record";
import { MIX_FORMULA } from "../src/lib/us-mix";
import airports from "./airports.json";
import { LOOKED_AT, some } from "./base";
import { parseReports } from "./measured";
import { MOST_CALLS, PAUSE_MS, runOnce, TOGETHER, type Station, type Store, type Tools } from "./run";

const HOUR = 3600;
const TODAY = "2026-12-30";
const AT = Date.parse(`${TODAY}T14:20:00Z`);
const stations = Array.from({ length: 30 }, (_, i): Station => ({ id: `A${String(i).padStart(2, "0")}`, name: `Airport ${i}`, state: "NY", lat: 42.9, lon: -78.7 + i / 100, grid: `https://api.weather.gov/gridpoints/BUF/${i},50`, tz: "America/New_York" }));

const start = Date.parse("2026-12-29T05:00:00Z") / 1000;
const hours = Array.from({ length: 11 * 24 }, (_, i) => start + i * HOUR);
const days = Array.from({ length: 11 }, (_, i) => start + i * 24 * HOUR);
const each = <T,>(list: readonly unknown[], v: T) => list.map(() => v);
/** Five degrees by day and night, no rain. */
const place = {
  latitude: 42.9, longitude: -78.7, elevation: 200, timezone: "America/New_York", utc_offset_seconds: -18000,
  current: { time: AT / 1000, temperature_2m: 5 },
  hourly: { time: hours, temperature_2m: each(hours, 5), wind_speed_10m: each(hours, 3), wind_gusts_10m: each(hours, 5), precipitation_probability: each(hours, 0) },
  daily: { time: days, temperature_2m_max: each(days, 5), temperature_2m_min: each(days, 5), precipitation_probability_max: each(days, 0) },
};
const layer = (value: number) => ({ values: [{ validTime: "2026-12-30T05:00:00+00:00/P7D", value }] });
const grid = { properties: { temperature: layer(5), probabilityOfPrecipitation: layer(10) } };
const reports = (day: string, some = stations) => ({ features: some.map((s) => ({ properties: { station: `K${s.id}`, valid: day, high: 41, low: 39, precip: "T" } })) });

/** Best match and the HRRR beside each other, `apart` degrees from one another. */
const both = (n: number, apart = 0) => Array.from({ length: n }, () => ({ hourly: { time: hours.slice(0, 18), temperature_2m_best_match: each(hours.slice(0, 18), 5), temperature_2m_ncep_hrrr_conus: each(hours.slice(0, 18), 5 + apart) } }));

function net({ now = AT, meteo, look, nws, iem }: { now?: number; look?: (n: number) => unknown; meteo?: (url: URL, n: number) => unknown; nws?: () => unknown; iem?: (day: string) => unknown } = {}) {
  let calls = 0;
  let asked = 0;
  const warnings: string[] = [];
  const json = vi.fn(async (link: string): Promise<unknown> => {
    const url = new URL(link);
    if (url.host === "api.open-meteo.com") {
      if (url.pathname.endsWith("meta.json")) return (calls++, { last_run_initialisation_time: AT / 1000 - 2 * HOUR });
      const n = url.searchParams.get("latitude")!.split(",").length;
      calls += n;
      if (url.searchParams.get("models")?.startsWith("best_match")) return look ? look(n) : both(n);
      return meteo ? meteo(url, ++asked) : each(Array.from({ length: n }), place);
    }
    if (url.host === "api.weather.gov") return nws ? nws() : grid;
    const day = url.searchParams.get("dt")!;
    return iem ? iem(day) : reports(day);
  });
  const tools: Tools = { json, heights: async (name) => readFileSync(`public/valleys/${name}.txt`, "utf8"), wait: async () => {}, now: () => now, warn: (t) => void warnings.push(t) };
  return { tools, json, warnings, calls: () => calls };
}
const down = () => {
  throw new Error("503 from somewhere");
};
const empty = (): Store => ({ saved: [], measured: [] });
const savedOn = (day: string, some = true): SavedDay => ({ day, saved: [], calls: 0, ours: some ? { A00: [[41, 40, 0]] } : {}, nws: some ? { A00: [[41, 40, 0]] } : {} });

describe("a run", () => {
  it("saves both forecasts for every airport", async () => {
    const { tools, calls, warnings } = net();
    const r = await runOnce(stations, empty(), tools);
    expect(Object.keys(r.forecasts!.ours)).toHaveLength(30);
    // Ours nine days ahead, from the same answers; the Weather Service's seven.
    expect(r.forecasts!.ours.A00).toHaveLength(9);
    expect(r.forecasts!.ours.A00!.every(Boolean)).toBe(true);
    expect(r.forecasts!.nws.A00).toHaveLength(7);
    expect(r.forecasts!.nws.A00![0]).toEqual([41, 41, 10]);
    // 30 for ours, 30 for the Blend, one for when its run began, and ten to see what best match is made from.
    expect(r.forecasts!.calls).toBe(71);
    expect(calls()).toBe(71);
    expect(warnings).toEqual([]);
    expect(r).toMatchObject({ failed: false, record: { since: TODAY, days: 0 } });
    expect(r.forecasts).not.toHaveProperty("trouble");
    expect(r.forecasts!.formula).toBe(MIX_FORMULA);
    expect(CHANGES[MIX_FORMULA]).toBeTruthy();
  });

  it("days 8 and 9 are saved, not counted", async () => {
    const said = (n: number, high: number) => Array.from({ length: n }, (_, i): [number, number, number] => [i < 7 ? 41 : high, 39, 0]);
    const store = (n: number): Store => ({ saved: Array.from({ length: 12 }, (_, i) => ({ ...savedOn(addDays(TODAY, i - 12)), ours: { A00: said(n, 99) }, nws: { A00: said(7, 41) } })), measured: [] });
    const [seven, nine] = [await runOnce(stations, store(7), net().tools), await runOnce(stations, store(9), net().tools)];
    expect(nine.record.airports[0]!.leads).toHaveLength(7);
    expect(nine.record).toEqual({ ...seven.record, updated: nine.record.updated });
    expect(nine.record.airports[0]!.leads.every((l) => l.n > 0)).toBe(true);
  });

  it("asks again when only days 8 and 9 came", async () => {
    const holes = { ...place, daily: { ...place.daily, temperature_2m_max: days.map((_, i) => (i > 8 ? 5 : null)) }, hourly: { ...place.hourly, temperature_2m: hours.map(() => null) } };
    const { tools } = net({ meteo: (url) => each(url.searchParams.get("latitude")!.split(","), holes) });
    expect((await runOnce(stations, empty(), tools)).forecasts!.ours).toEqual({});
  });

  it("the second run adds only what is missing, and nothing when all is there", async () => {
    const many = (airports as Station[]).slice(0, 2 * TOGETHER + 2);
    const first = net({ meteo: (url, n) => (n > 2 ? down() : each(url.searchParams.get("latitude")!.split(","), place)) });
    const a = await runOnce(many, empty(), first.tools);
    expect(Object.keys(a.forecasts!.ours)).toHaveLength(TOGETHER);
    expect(a.forecasts!.trouble![0]).toContain("Open-Meteo: 503");
    const second = net({ now: AT + 3.5 * HOUR * 1000 });
    const b = await runOnce(many, { saved: [a.forecasts!], measured: [] }, second.tools);
    expect(Object.keys(b.forecasts!.ours)).toHaveLength(many.length);
    expect(b.forecasts!.ours[many[0]!.id]).toEqual(a.forecasts!.ours[many[0]!.id]);
    expect(b.forecasts!.saved).toHaveLength(2);
    expect(b.forecasts!.calls).toBe(first.calls() + second.calls());
    expect(second.json.mock.calls.some(([u]) => u.includes("api.weather.gov"))).toBe(false);
    const third = net({ now: AT + 4 * HOUR * 1000 });
    expect((await runOnce(many, { saved: [b.forecasts!], measured: [] }, third.tools)).forecasts).toBeNull();
    expect(third.calls()).toBe(0);
  });

  it("connections that fail now and then don't end it, and it says what failed", async () => {
    const many = (airports as Station[]).slice(0, 5 * TOGETHER);
    const cut = () => {
      throw new TypeError("fetch failed", { cause: Object.assign(new Error(), { code: "UND_ERR_CONNECT_TIMEOUT" }) });
    };
    const { tools } = net({ meteo: (url, n) => ([3, 4, 7, 11].includes(n) ? cut() : each(url.searchParams.get("latitude")!.split(","), place)) });
    const wait = vi.spyOn(tools, "wait");
    const r = await runOnce(many, empty(), tools);
    expect(Object.keys(r.forecasts!.ours)).toHaveLength(many.length);
    expect(r.forecasts!.trouble).toEqual(["Open-Meteo: fetch failed (UND_ERR_CONNECT_TIMEOUT)"]);
    expect(wait.mock.calls.map(([ms]) => ms).filter((ms) => ms >= 60_000)).toEqual([180_000, 360_000, 180_000, 180_000]);
  });

  it("asks again where the nearest square is the sea or far above the place, and only there", async () => {
    const many = (airports as Station[]).slice(0, 3);
    const lats = (url: URL) => url.searchParams.get("latitude")!.split(",");
    const asked: string[] = [];
    const { tools, calls } = net({
      meteo: (url) => {
        const sea = url.searchParams.get("elevation")?.includes("nan");
        if (url.searchParams.get("models")) asked.push(`${sea ? "own" : "land"} ${lats(url).length}`);
        return lats(url).map((_, i) => (sea && i ? { ...place, elevation: [0, 0, 310][i], latitude: i } : place));
      },
    });
    const r = await runOnce(many, empty(), tools);
    expect(Object.keys(r.forecasts!.ours)).toHaveLength(3);
    expect(asked).toEqual(["own 3", "land 2"]);
    expect(r.forecasts!.calls).toBe(calls());
  });

  it("never makes more than the day's calls, over both runs, with everything failing late", async () => {
    const many = airports as Station[];
    const first = net({ meteo: (url, n) => (n === 40 ? down() : each(url.searchParams.get("latitude")!.split(","), place)) });
    const a = await runOnce(many, empty(), first.tools);
    expect(Object.keys(a.forecasts!.ours)).toHaveLength(many.length);
    expect(first.calls()).toBeLessThanOrEqual(MOST_CALLS);
    const used = { ...a.forecasts!, ours: {}, calls: MOST_CALLS - 20 };
    const second = net();
    const b = await runOnce(many, { saved: [used], measured: [] }, second.tools);
    expect(b.forecasts!.calls).toBeLessThanOrEqual(MOST_CALLS);
    expect(b.forecasts!.trouble).toContain("The day's Open-Meteo calls were used up.");
  });

  it("reads each day two days later, once, and again as long as a report doesn't come", async () => {
    const store = { saved: ["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29"].map((d) => savedOn(d)), measured: [parseReports(reports("2026-12-26"), "2026-12-26", stations, "")] };
    const { tools, warnings } = net({ iem: (day) => (day === "2026-12-27" ? reports(day, stations.slice(0, 5)) : reports(day)) });
    const r = await runOnce(stations, store, tools);
    expect(r.measured.map((m) => m.day)).toEqual(["2026-12-28"]);
    expect(warnings).toEqual(["Climate reports for 2026-12-27: only 5 of 30 airports have a report"]);
    expect(r.record.airports[0]!.leads[0]).toMatchObject({ n: 2, ours: { high: 2, low: 2, rain: 2 } });
  });

  it("saves nothing at night, when it's another date in some states", async () => {
    const { tools, calls } = net({ now: Date.parse(`${TODAY}T23:10:00Z`) });
    expect((await runOnce(stations, empty(), tools)).forecasts).toBeNull();
    expect(calls()).toBe(0);
  });

  it("fails only when nothing could be saved three days in a row", async () => {
    const run = (saved: SavedDay[], ok = false, now = AT + 3.5 * HOUR * 1000) => runOnce(stations, { saved, measured: [] }, net({ now, ...(!ok && { meteo: down }) }).tools);
    const day = (back: number, some: boolean) => savedOn(addDays(TODAY, -back), some);
    // The first day ever, one bad day, two bad days: a warning.
    expect((await run([])).failed).toBe(false);
    expect((await run([day(4, true), day(3, true), day(2, true), day(1, true)])).failed).toBe(false);
    expect((await run([day(4, true), day(3, true), day(2, true), day(1, false)])).failed).toBe(false);
    expect((await run([day(4, true), day(3, true), day(2, false), day(1, false)])).failed).toBe(true);
    // The second run of the day may still save it.
    expect((await run([day(4, true), day(3, true), day(2, false), day(1, false)], false, AT)).failed).toBe(false);
    // Files that never arrive on the branch, though each run itself goes well.
    expect((await run([day(4, true)], true)).failed).toBe(true);
    expect((await run([day(4, true), day(3, true)], true)).failed).toBe(false);
    const r = await run([day(1, true)]);
    expect(r.forecasts).toMatchObject({ ours: {}, trouble: [expect.stringContaining("503")] });
  });

  it("says which airports came from a later run, and which from none", async () => {
    const many = (airports as Station[]).slice(0, 2 * TOGETHER + 2);
    const some = (upTo: number, now: number) => net({ now, meteo: (url, n) => (n > upTo ? down() : each(url.searchParams.get("latitude")!.split(","), place)) }).tools;
    const a = (await runOnce(many, empty(), some(2, AT))).forecasts!;
    expect(a).not.toHaveProperty("later");
    const b = (await runOnce(many, { saved: [a], measured: [] }, some(2, AT + 3 * HOUR * 1000))).forecasts!;
    const c = (await runOnce(many, { saved: [b], measured: [] }, net({ now: AT + 5 * HOUR * 1000 }).tools)).forecasts!;
    expect(c.saved).toHaveLength(3);
    expect(Object.keys(c.ours).filter((id) => !(id in c.later!))).toEqual(Object.keys(a.ours));
    expect(Object.keys(c.later!).filter((id) => c.later![id] === 1)).toEqual(Object.keys(b.ours).filter((id) => !(id in a.ours)));
    expect(Object.values(c.later!).filter((n) => n === 2)).toHaveLength(2);
  });

  it("a day with too few airports says that it's short, until a later run fills it", async () => {
    const some = (count: number) => Object.fromEntries(stations.slice(0, count).map((s) => [s.id, [[41, 40, 0]]])) as SavedDay["ours"];
    const after = async (had: number, meteo?: () => never) => (await runOnce(stations, { saved: [{ ...savedOn(TODAY), ours: some(had), saved: ["x"], short: true }], measured: [] }, net({ meteo }).tools)).forecasts!;
    expect((await after(26, down)).short).toBe(true);
    expect(await after(27, down)).not.toHaveProperty("short");
    expect(await after(5)).not.toHaveProperty("short");
  });

  it("waits minutes after a refusal, and doesn't go on when the hour's or the day's allowance is used up", async () => {
    const refused = (text: string) => async () => {
      const { tools, json } = net({ meteo: () => { throw new Error(text); } });
      const wait = vi.spyOn(tools, "wait");
      const r = await runOnce(stations, empty(), tools);
      return { asked: json.mock.calls.filter(([u]) => u.includes("latitude=")).length, waits: wait.mock.calls.map(([ms]) => ms).filter((ms) => ms > 60_000), calls: r.forecasts!.calls };
    };
    expect(await refused("429 from api.open-meteo.com: Minutely API request limit exceeded. Please try again in one minute.")()).toEqual({ asked: 4, waits: [180_000, 360_000, 720_000], calls: 121 });
    expect(await refused("429 from api.open-meteo.com: Daily API request limit exceeded. Please try again tomorrow.")()).toEqual({ asked: 1, waits: [], calls: 31 });
  });

  it("asks only for the Blend again when only that failed", async () => {
    const asked: string[] = [];
    const { tools } = net({ meteo: (url, n) => (asked.push(url.searchParams.get("models") ? "Blend" : "base"), n === 2 ? down() : each(url.searchParams.get("latitude")!.split(","), place)) });
    expect(Object.keys((await runOnce(stations, empty(), tools)).forecasts!.ours)).toHaveLength(30);
    expect(asked).toEqual(["base", "Blend", "Blend"]);
  });

  it("a connection that was never made is no call", async () => {
    const { tools } = net({ meteo: () => { throw new TypeError("fetch failed", { cause: Object.assign(new Error(), { code: "UND_ERR_CONNECT_TIMEOUT" }) }); } });
    expect((await runOnce(stations, empty(), tools)).forecasts!.calls).toBe(1);
  });

  it("asks for all 280 airports in ten requests, each short enough for an address", async () => {
    const { tools, json } = net({ meteo: (url) => each(url.searchParams.get("latitude")!.split(","), place) });
    expect(Object.keys((await runOnce(airports as Station[], empty(), tools)).forecasts!.ours)).toHaveLength(280);
    const asked = json.mock.calls.map(([u]) => u).filter((u) => !u.includes("best_match") && u.includes("latitude="));
    expect(asked).toHaveLength(10);
    // One connection for all: Node drops one after 4 seconds without a request.
    expect(PAUSE_MS).toBeLessThan(3_000);
    expect(Math.max(...asked.map((u) => u.length))).toBeLessThan(4_000);
  });

  it("the Weather Service being down leaves ours saved", async () => {
    const { tools, json, warnings } = net({ nws: down });
    const r = await runOnce(stations, empty(), tools);
    expect(Object.keys(r.forecasts!.ours)).toHaveLength(30);
    expect(r.forecasts!.nws).toEqual({});
    expect(json.mock.calls.filter(([u]) => u.includes("api.weather.gov"))).toHaveLength(15);
    expect(warnings[0]).toContain("Weather Service: 15 airports missing");
  });
});

describe("the airports", () => {
  it("are in all 48 states, each once, with a grid square", () => {
    const list = airports as Station[];
    expect(new Set(list.map((a) => a.id)).size).toBe(list.length);
    expect(list.length).toBe(280);
    expect(new Set(list.map((a) => a.state)).size).toBe(48);
    for (const a of list) {
      expect(a.grid).toMatch(/^https:\/\/api\.weather\.gov\/gridpoints\/[A-Z]{3}\/\d+,\d+$/);
      expect(a.tz).toMatch(/^America\//);
      expect(a.lat > 24 && a.lat < 50 && a.lon > -125 && a.lon < -66).toBe(true);
    }
  });
});

it("a trace is no rain, and a report with a missing figure isn't used", () => {
  const one = (p: object) => ({ features: [{ properties: { station: "KA00", valid: TODAY, high: 41, low: 39, precip: 0.0001, ...p } }] });
  expect(parseReports(one({}), TODAY, stations.slice(0, 1), "").at.A00).toEqual([41, 39, 0]);
  expect(parseReports(one({ precip: 0.01 }), TODAY, stations.slice(0, 1), "").at.A00).toEqual([41, 39, 0.01]);
  for (const bad of [{ high: "M" }, { precip: "M" }, { low: 60 }, { valid: "2026-12-29" }]) expect(() => parseReports(one(bad), TODAY, stations.slice(0, 1), "")).toThrow("0 of 1");
});

describe("what best match is made from", () => {
  const look = async (o: Parameters<typeof net>[0], store = empty()) => {
    const n = net(o);
    return { ...n, r: await runOnce(stations, store, n.tools) };
  };
  const before = (hrrr: number): Store => ({ saved: [{ ...savedOn(addDays(TODAY, -1)), hrrr }], measured: [] });

  it("is looked at once a day, at a few airports, after everything else", async () => {
    const { r, json, calls } = await look({});
    const asked = json.mock.calls.map(([u]) => u).filter((u) => u.includes("best_match"));
    expect(asked).toHaveLength(1);
    expect(new URL(asked[0]!).searchParams.get("latitude")!.split(",")).toHaveLength(10);
    expect(json.mock.calls.findLastIndex(([u]) => u.includes("open-meteo"))).toBe(json.mock.calls.findIndex(([u]) => u === asked[0]));
    expect(r).toMatchObject({ base: null, forecasts: { hrrr: 1 } });
    expect(some(airports).length).toBeLessThanOrEqual(LOOKED_AT);
    expect(calls()).toBe(r.forecasts!.calls);
  });

  it("is told on the day it changes, and not again on the next", async () => {
    const other = { look: (n: number) => both(n, 1.2) };
    expect((await look(other)).r).toMatchObject({ base: "other", forecasts: { hrrr: 0 } });
    expect((await look(other, before(1))).r.base).toBe("other");
    expect((await look(other, before(0.1))).r.base).toBeNull();
    expect((await look({}, before(0.1))).r.base).toBe("hrrr");
  });

  it("counts an HRRR that isn't there any more as a change", async () => {
    const gone = (n: number) => both(n).map(({ hourly: { time, temperature_2m_best_match } }) => ({ hourly: { time, temperature_2m_best_match } }));
    expect((await look({ look: gone })).r.base).toBe("other");
    const refused = () => {
      throw new Error("400 from api.open-meteo.com: Cannot initialize from invalid String value ncep_hrrr_conus");
    };
    expect((await look({ look: refused })).r.base).toBe("other");
  });

  it("costs the day nothing when it fails, and says nothing about the model", async () => {
    for (const bad of [down, () => [], (n: number) => Array.from({ length: n }, () => ({}))]) {
      const { r } = await look({ look: bad });
      expect(Object.keys(r.forecasts!.ours)).toHaveLength(30);
      expect(r).toMatchObject({ base: null, failed: false });
      expect(r.forecasts).not.toHaveProperty("hrrr");
      expect(r.forecasts).not.toHaveProperty("trouble");
    }
  });

  it("isn't asked for again by the day's second run", async () => {
    const first = (await look({})).r.forecasts!;
    delete first.nws.A00;
    const { json, r } = await look({}, { saved: [first], measured: [] });
    expect(json.mock.calls.some(([u]) => u.includes("best_match"))).toBe(false);
    expect(r.base).toBeNull();
  });
});
