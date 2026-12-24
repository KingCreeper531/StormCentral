import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leading, measuredAir, movedAhead, NEAR_KM } from "../science/measured-air";
import { stationsNear } from "./air-stations";
import { newestOf, parseAirStations } from "./air-stations-parse";

/** AirNow's file for the hour from 08:00 UTC on December 24, 2026, less most of its stations. */
const FILE = readFileSync(join(__dirname, "__fixtures__/airnow-hour.dat"), "utf8");
const FROM = Date.UTC(2026, 11, 24, 8) / 1000;
const NOW = Date.UTC(2026, 11, 24, 10, 5);
const all = parseAirStations(FILE);
const at = (lat: number, lon: number, now = NOW) => measuredAir(stationsNear(all, { lat, lon }), now);
const [HEAD, ...LINES] = FILE.trim().split("\n") as [string, ...string[]];

describe("AirNow's hourly file", () => {
  it("is read as it is, station by station", () => {
    expect(all.find((s) => s.name === "Moore")).toEqual({ id: expect.any(String), name: "Moore", agency: "Oklahoma Department of Environmental Quality", lat: expect.closeTo(35.3, 0), lon: expect.closeTo(-97.5, 0), values: { pm25: { aqi: 9, from: FROM } } });
    expect(all.find((s) => s.name === "Fresno - Garland")!.values).toEqual({ o3: { aqi: 1, from: FROM }, pm10: { aqi: 52, from: FROM }, pm25: { aqi: 120, from: FROM }, no2: { aqi: 19, from: FROM } });
  });
  it("leaves out stations without an index, and what is no index", () => {
    const line = LINES.find((l) => l.includes('"Moore"'))!;
    const read = (aqi: string) => parseAirStations(`${HEAD}\n${line.replace('"9"', `"${aqi}"`)}`);
    expect(read("").length + read("-999").length + read("n/a").length).toBe(0);
    expect(read("0")[0]!.values.pm25!.aqi).toBe(0);
  });
  it("copes with commas and quotes in a name, and refuses other columns", () => {
    const line = LINES.find((l) => l.includes('"Moore"'))!;
    expect(parseAirStations(`${HEAD}\r\n${line.replace('"Moore"', '"Moore, ""North"""')}`)[0]!.name).toBe('Moore, "North"');
    expect(() => parseAirStations(FILE.replace("PM25_AQI", "PM25_INDEX"))).toThrow();
    expect(() => parseAirStations("<html>busy</html>")).toThrow();
  });
  it("of several hours a station's newest index counts, for each pollutant", () => {
    const later = parseAirStations(FILE.replaceAll('"08:00"', '"09:00"')).filter((s) => s.name === "Fresno - Garland").map((s) => ({ ...s, values: { pm25: s.values.pm25! } }));
    const garland = newestOf([all, later]).find((s) => s.name === "Fresno - Garland")!;
    expect([garland.values.pm25!.from, garland.values.o3!.from]).toEqual([FROM + 3600, FROM]);
  });
});

describe("the index near a place", () => {
  it("is the nearest station's, with its hour and distance", () => {
    expect(at(35.2226, -97.4395)).toMatchObject({ aqi: 9, pollutant: "pm25", from: FROM, station: { name: "Moore", km: 11.7 } });
  });
  it("is the highest pollutant's, not that of the nearest station that measures something else", () => {
    // Bakersfield's nearest but one measures only nitrogen dioxide: 16.
    const m = at(35.33, -119.0)!;
    expect(m.pollutant).toBe("pm25");
    expect(m.aqi).toBeGreaterThan(50);
  });
  it("names two more stations with the same pollutant, and never an average", () => {
    const m = at(36.7378, -119.7871)!;
    expect([m.aqi, ...m.others.map((o) => o.aqi)]).toEqual([86, 120, 73]);
  });
  it("is none 25 miles from any, or three hours after its hour", () => {
    expect(at(42.8728, -100.5509)).toBeNull();
    expect(stationsNear(all, { lat: 35.2226, lon: -97.4395 }).every((s) => s.km <= NEAR_KM)).toBe(true);
    expect(at(35.2226, -97.4395, (FROM + 3600 + 3 * 3600) * 1000)).not.toBeNull();
    expect(at(35.2226, -97.4395, (FROM + 3601 + 3 * 3600) * 1000)).toBeNull();
    // A device whose clock is behind.
    expect(at(35.2226, -97.4395, (FROM - 60) * 1000)).toBeNull();
  });
  it("without fine particles only leads when it's worse than the model", () => {
    const ozone = measuredAir([{ id: "o", name: "Ozone only", agency: "", lat: 0, lon: 0, km: 3, values: { o3: { aqi: 60, from: FROM } } }], NOW);
    expect(ozone!.fine).toBeNull();
    expect(leading(ozone, 90)).toBeNull();
    expect(leading(ozone, 40)?.aqi).toBe(60);
    expect(leading(ozone, null)?.aqi).toBe(60);
    expect(leading(at(35.2226, -97.4395), 90)?.aqi).toBe(9);
  });
});

describe("the hours to come", () => {
  const times = Array.from({ length: 48 }, (_, i) => FROM + (i - 4) * 3600);
  const flat = times.map(() => 40);
  const now = (FROM + 2.5 * 3600) * 1000;
  const measured = (aqi: number, p = "pm25") => measuredAir([{ id: "s", name: "S", agency: "", lat: 0, lon: 0, km: 3, values: { [p]: { aqi, from: FROM } } }], now);
  it("begin with what is measured, and go back to the model within a day", () => {
    const f = movedAhead(times, flat, measured(140), now);
    expect(f.slice(0, 6)).toEqual([40, 40, 40, 40, 40, 40]); // what is over
    expect(f[6]).toBe(140);
    expect(f[7]).toBeCloseTo(40 + 0.8 * (1 - 0.5 / 24) * 100, 5);
    expect(f[18]).toBeCloseTo(40 + 0.8 * (1 - 11.5 / 24) * 100, 5);
    expect(f.slice(31)).toEqual(flat.slice(31));
  });
  it("stay on the scale, and unknown where the model is", () => {
    expect(Math.min(...(movedAhead(times, times.map((_, i) => (i === 4 ? 300 : 20)), measured(5), now) as number[]))).toBe(0);
    expect(Math.max(...(movedAhead(times, times.map((_, i) => (i === 4 ? 10 : 480)), measured(400), now) as number[]))).toBe(500);
    expect(movedAhead(times, times.map((_, i) => (i === 8 ? null : 40)), measured(90), now)[8]).toBeNull();
  });
  it("are the model's own without fine particles measured, or without the model's value for the same hour", () => {
    expect(movedAhead(times, flat, measured(140, "o3"), now)).toEqual(flat);
    expect(movedAhead(times, flat, null, now)).toEqual(flat);
    expect(movedAhead(times, flat.map((v, i) => (i === 4 ? null : v)), measured(140), now)[8]).toBe(40);
  });
});

describe("the feed", () => {
  afterEach(() => void (vi.useRealTimers(), vi.unstubAllGlobals()));
  const norman = new URLSearchParams({ lat: "35.22", lon: "-97.44" });
  it("reads three hours once, asks again only whether they changed, and an hour that isn't there yet is no failure", async () => {
    vi.resetModules();
    vi.useFakeTimers({ now: NOW, toFake: ["Date", "setTimeout"] });
    const asked: [string, string | null][] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      const etag = new Headers(init.headers).get("If-None-Match");
      asked.push([url.slice(-14, -4), etag]);
      if (url.includes("2026122409")) return new Response("", { status: 404 });
      return etag ? new Response(null, { status: 304 }) : new Response(url.includes("2026122408") ? FILE : HEAD, { headers: { etag: '"a"' } });
    }));
    const { airStationsFeed } = await import("./air-stations");
    // 09:00 to 10:00 ended five minutes ago: not asked for yet.
    expect((await airStationsFeed.load(norman)).stations!.map((s) => s.name)).toContain("Moore");
    expect(asked).toEqual([["2026122408", null], ["2026122407", null]]);
    await airStationsFeed.load(norman);
    expect(asked).toHaveLength(2);
    vi.setSystemTime(NOW + 25 * 60_000);
    expect((await airStationsFeed.load(norman)).stations!.map((s) => s.name)).toContain("Moore");
    expect(asked.slice(2)).toEqual([["2026122409", null], ["2026122408", '"a"'], ["2026122407", '"a"']]);
  });
  it("wants a place", async () => {
    const { airStationsFeed } = await import("./air-stations");
    await expect(airStationsFeed.load(new URLSearchParams())).rejects.toMatchObject({ status: 400 });
  });
});
