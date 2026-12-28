import { describe, expect, it, vi } from "vitest";
import evening from "./__fixtures__/nws-grid-evening.json";
import { fetchNwsForecast } from "./nws-forecast";
import { offsetIn, parseNwsGrid, parseSpan, wmoOf } from "./nws-grid";

const NOW = Date.parse("2026-06-10T15:20:00Z"); // 10:20 in Chicago
const place = { lat: 35.2, lon: -97.4, timezone: "America/Chicago" };

/** A grid answer: 5 days of temperatures from 6 AM, one wet evening. */
function grid(over: Record<string, unknown> = {}) {
  const start = Date.parse("2026-06-10T11:00:00Z");
  const hours = Array.from({ length: 5 * 24 }, (_, i) => ({ validTime: `${new Date(start + i * 3_600_000).toISOString().slice(0, 19)}+00:00/PT1H`, value: 20 + (i % 24) / 2 }));
  return {
    properties: {
      elevation: { value: 357 },
      temperature: { uom: "wmoUnit:degC", values: hours },
      maxTemperature: { values: [{ validTime: "2026-06-10T12:00:00+00:00/PT13H", value: 33 }, { validTime: "2026-06-11T12:00:00+00:00/PT13H", value: 34 }] },
      minTemperature: { values: [{ validTime: "2026-06-11T00:00:00+00:00/PT14H", value: 18 }] },
      windSpeed: { values: [{ validTime: "2026-06-10T11:00:00+00:00/P5D", value: 36 }] },
      windDirection: { values: [{ validTime: "2026-06-10T11:00:00+00:00/P5D", value: 180 }] },
      skyCover: { values: [{ validTime: "2026-06-10T11:00:00+00:00/P5D", value: 10 }] },
      quantitativePrecipitation: { values: [{ validTime: "2026-06-11T00:00:00+00:00/PT6H", value: 12 }] },
      probabilityOfPrecipitation: { values: [{ validTime: "2026-06-11T00:00:00+00:00/PT6H", value: 70 }, { validTime: "2026-06-11T06:00:00+00:00/PT6H", value: 30 }] },
      weather: { values: [{ validTime: "2026-06-11T00:00:00+00:00/PT2H", value: [{ coverage: "likely", weather: "thunderstorms", intensity: null }] }, { validTime: "2026-06-11T02:00:00+00:00/PT2H", value: [{ coverage: "chance", weather: "rain", intensity: "heavy" }] }] },
      ...over,
    },
  };
}

describe("the National Weather Service's forecast", () => {
  it("reads its time spans", () => {
    expect(parseSpan("1970-01-01T01:00:00+00:00/P1DT6H")).toEqual({ start: 3600, end: 3600 + 30 * 3600 });
    expect(parseSpan("1970-01-01T01:00:00+00:00/PT30M")).toEqual({ start: 3600, end: 5400 });
    expect(parseSpan("nonsense")).toBeNull();
  });

  it("knows a zone's clock, before and after daylight saving time", () => {
    expect(offsetIn("America/Chicago", Date.parse("2026-01-10T00:00:00Z") / 1000)).toBe(-6 * 3600);
    expect(offsetIn("America/Chicago", NOW / 1000)).toBe(-5 * 3600);
  });

  it("starts each day at the place's midnight, on the day the clocks change too", () => {
    const now = Date.parse("2026-10-31T18:00:00Z");
    const f = parseNwsGrid({ properties: { temperature: { values: [{ validTime: "2026-10-31T12:00:00+00:00/P4D", value: 10 }] } } }, place, now);
    expect(f.daily.time.slice(0, 3).map((t) => new Date(t * 1000).toISOString())).toEqual(["2026-10-31T05:00:00.000Z", "2026-11-01T05:00:00.000Z", "2026-11-02T06:00:00.000Z"]);
  });

  it("gives highs, lows, wind and rain to the right day", () => {
    const f = parseNwsGrid(grid(), place, NOW);
    expect(f.source).toBe("nws");
    expect(f.daily.tMax.slice(0, 2)).toEqual([33, 34]);
    expect(f.daily.tMin[1]).toBe(18); // the low of the night into the 11th
    expect(f.daily.windMax[0]).toBeCloseTo(10);
    expect(f.daily.windDir[0]).toBe(180);
    // 12 mm from 7 PM to 1 AM: five of the six hours are the 10th's.
    expect(f.daily.precipSum[0]).toBeCloseTo(10);
    expect(f.daily.precipSum[1]).toBeCloseTo(2);
    expect(f.daily.precipProbMax.slice(0, 2)).toEqual([70, 70]);
    expect(f.current.temp).toBeCloseTo(22 + 20 / 60 / 2);
    expect(f.current.isDay).toBe(1);
    expect(f.daily.sunrise[0]).toBeGreaterThan(f.daily.time[0]!);
    expect(f.daily.sunset[0]).toBeGreaterThan(f.daily.sunrise[0]!);
  });

  it("every series is as long as its times, and what it doesn't know is null", () => {
    const f = parseNwsGrid(grid(), place, NOW);
    for (const s of Object.values(f.hourly)) expect(s).toHaveLength(f.hourly.time.length);
    for (const s of Object.values(f.daily)) expect(s).toHaveLength(f.daily.time.length);
    expect(f.hourly.uv.every((v) => v === null)).toBe(true);
  });

  // Norman, OK, December 23, 2026, as the service gave it that evening: the day's only minimum is the one that ended at
  // 9 AM (32 °F), tonight's is dated by the morning it ends on, and the hours before 6 AM are gone.
  it.each(["2026-12-24T01:47:00Z", "2026-12-24T05:50:00Z", "2026-12-24T06:20:00Z", "2026-12-24T14:00:00Z"])("a day's low and high cover its own hours, and the temperature now (%s)", (at) => {
    const f = parseNwsGrid(evening, { lat: 35.22, lon: -97.44, timezone: "America/Chicago" }, Date.parse(at));
    expect(f.daily.time.length).toBeGreaterThanOrEqual(7);
    f.daily.time.forEach((start, d) => {
      const end = f.daily.time[d + 1] ?? start + 86_400;
      const hours = f.hourly.temp.filter((v, i): v is number => v != null && f.hourly.time[i]! >= start && f.hourly.time[i]! < end);
      expect(f.daily.tMin[d]!).toBeLessThanOrEqual(Math.min(...hours));
      expect(f.daily.tMax[d]!).toBeGreaterThanOrEqual(Math.max(...hours));
    });
    expect(f.current.temp!).toBeGreaterThanOrEqual(f.daily.tMin[0]!);
    expect(f.current.temp!).toBeLessThanOrEqual(f.daily.tMax[0]!);
  });

  it("that evening's low is the one still to come, 27 °F, not the morning's 32", () => {
    const f = parseNwsGrid(evening, { lat: 35.22, lon: -97.44, timezone: "America/Chicago" }, Date.parse("2026-12-24T01:47:00Z"));
    expect(Math.round(f.daily.tMin[0]! * 1.8 + 32)).toBe(27);
    expect(Math.round(f.daily.tMax[0]! * 1.8 + 32)).toBe(37);
  });

  it("shows storms that are likely, and the sky where rain only may come", () => {
    const f = parseNwsGrid(grid(), place, NOW);
    const at = (iso: string) => f.hourly.code[f.hourly.time.indexOf(Date.parse(iso) / 1000)];
    expect(at("2026-06-11T01:00:00Z")).toBe(95);
    expect(at("2026-06-11T03:00:00Z")).toBe(0);
    expect(wmoOf([{ coverage: "definite", weather: "snow", intensity: "heavy" }])).toBe(75);
    expect(wmoOf([{ coverage: null, weather: null }])).toBeNull();
    // Both at once, as the forecasters write it (Mount Pocono, December 28, 2026, 8 AM). Heavy snow and ice keep their names.
    const both = (rain: string, snow: string) => wmoOf([{ coverage: "definite", weather: rain, intensity: "light" }, { coverage: "definite", weather: "snow", intensity: snow }]);
    expect([both("rain", "light"), both("rain_showers", "moderate"), both("drizzle", "light")]).toEqual([68, 68, 68]);
    expect([both("rain", "heavy"), both("rain_showers", "heavy"), both("sleet", "light")]).toEqual([75, 75, 71]);
    // Ice leads, whatever its number: showers and snow have higher ones.
    expect([both("freezing_rain", "light"), both("freezing_drizzle", "heavy")]).toEqual([66, 56]);
    expect(wmoOf([{ coverage: "likely", weather: "freezing_rain", intensity: "light" }, { coverage: "likely", weather: "rain_showers", intensity: "light" }])).toBe(66);
    expect(wmoOf([{ coverage: "likely", weather: "freezing_rain", intensity: "light" }, { coverage: "likely", weather: "thunderstorms", intensity: null }])).toBe(95);
    expect(wmoOf([{ coverage: "chance", weather: "rain", intensity: "light" }, { coverage: "likely", weather: "snow", intensity: "light" }])).toBe(71);
  });

  it("asks for the place's grid square without trailing zeros, and refuses an empty forecast", async () => {
    vi.useFakeTimers({ now: NOW });
    const urls: string[] = [];
    let answer: unknown = grid();
    const get = async (url: string) => {
      urls.push(url);
      return url.includes("/points/") ? { properties: { forecastGridData: "https://api.weather.gov/gridpoints/OUN/1,2", timeZone: "America/Chicago" } } : answer;
    };
    await fetchNwsForecast(35.2, -97.4, undefined, { getJson: get });
    expect(urls).toEqual(["https://api.weather.gov/points/35.2,-97.4", "https://api.weather.gov/gridpoints/OUN/1,2"]);
    // Eight hours of rain and one of snow: a day of rain, for the notification and the widgets too.
    const falls = (from: string, hours: number, weather: string) => ({ validTime: `2026-06-10T${from}:00:00+00:00/PT${hours}H`, value: [{ coverage: "likely", weather, intensity: null }] });
    answer = grid({ quantitativePrecipitation: { values: [{ validTime: "2026-06-10T16:00:00+00:00/PT9H", value: 9 }] }, weather: { values: [falls("16", 8, "rain"), { ...falls("16", 1, "snow"), validTime: "2026-06-11T00:00:00+00:00/PT1H" }] }, probabilityOfPrecipitation: { values: [{ validTime: "2026-06-10T11:00:00+00:00/PT18H", value: 80 }] } });
    expect((await fetchNwsForecast(35.2, -97.4, undefined, { getJson: get })).daily.code[0]).toBe(63);
    answer = grid({ temperature: { values: [] } });
    await expect(fetchNwsForecast(35.2, -97.4, undefined, { getJson: get })).rejects.toThrow(/empty/);
    vi.useRealTimers();
  });
});
