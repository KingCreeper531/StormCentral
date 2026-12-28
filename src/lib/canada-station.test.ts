import { describe, expect, it } from "vitest";
import type { CityPage } from "./canada-city";
import { parseStation, stationCode, stationText, withStation } from "./canada-station";
import type { Forecast, StationNow } from "./api/forecast-shape";
import { translator } from "./i18n/core";
import { quietHeading } from "./weather/sentences";

const now = Date.parse("2026-12-28T09:14:00Z");
const deerLake = { lat: 49.18, lon: -57.42 };
/** As the page of Deer Lake was on that morning. */
const page = (condition: string, timestamp = "2026-12-28T09:00:00Z"): CityPage => ({
  properties: { currentConditions: { condition: { en: condition }, iconCode: { value: 16 }, timestamp: { en: timestamp }, station: { value: { en: "Deer Lake Airport" }, lat: { en: "49.21N" }, lon: { en: "57.39W" } } } },
});

describe("what a Canadian station reports", () => {
  it("is a weather code when something falls there", () => {
    const words = {
      "Light Snow": 71, Snow: 73, "Heavy Snow": 75, "Light Rain": 61, Rain: 63, "Light Rainshower": 80, "Light Snowshower": 85, "Light Freezing Rain": 66, "Freezing Drizzle": 56,
      "Light Drizzle": 51, "Rain and Snow": 68, "Light Snow and Blowing Snow": 71, Thunderstorm: 95, "Thunderstorm with light rainshowers": 95, "Snow Grains": 77,
      "Mostly Cloudy": null, "Blowing Snow": null, "Drifting Snow": null, "Light Drifting Snow": null, Mist: null, "Recent Snow": null, "Distant Precipitation": null, "Ice Crystals": null, "": null,
    };
    expect(Object.fromEntries(Object.keys(words).map((w) => [w, stationCode(w)]))).toEqual(words);
  });

  it("counts within 30 km and for two hours", () => {
    expect(parseStation(page("Light Snow"), deerLake, now)).toMatchObject({ code: 71, name: "Deer Lake Airport", km: expect.closeTo(4, 0), at: Date.parse("2026-12-28T09:00:00Z") });
    expect(parseStation(page("Light Snow"), { lat: 49.5, lon: -57.4 }, now)).toBeNull();
    expect(parseStation(page("Light Snow", "2026-12-28T07:00:00Z"), deerLake, now)).toBeNull();
    expect(parseStation(page("Cloudy"), deerLake, now)).toBeNull();
    expect(parseStation({ properties: {} }, deerLake, now)).toBeNull();
  });
});

describe("a dry forecast beside a station with light snow", () => {
  const first = Date.parse("2026-12-28T03:30:00Z") / 1000;
  const time = Array.from({ length: 48 }, (_, i) => first + i * 3600);
  const all = <T,>(v: T) => time.map(() => v);
  const f = {
    ...deerLake, timezone: "America/St_Johns", fetchedAt: now,
    current: { time: now / 1000, temp: -3, code: 2, cloud: 60, precip: 0 },
    hourly: { time, temp: all(-3), code: all(2), precip: all(0), snowfall: all(0), precipProb: all(0), isDay: all(1), feelsLike: all(null), wind10: all(null), dir10: all(null), gust10: all(null) },
    daily: { time: [first, first + 86_400, first + 172_800], tMax: [-2, -2, -2], tMin: [-6, -6, -6], precipProbMax: [0, 0, 0] },
    minutely15: { time: Array.from({ length: 12 }, (_, i) => now / 1000 - 840 + (i + 1) * 900), precip: Array(12).fill(0) },
  } as unknown as Forecast;
  const station: StationNow = { code: 71, name: "Deer Lake Airport", km: 4, at: now - 14 * 60_000 };
  const t = translator("en");
  const units = { temp: "C", wind: "km/h", precip: "mm", distance: "km", pressure: "hPa" } as never;
  const text = "Light snow at Deer Lake Airport, 4\u00a0km away, 5:30\u00a0AM";
  const heading = (x: Forecast, noDry = false) => quietHeading(x, { t, units, now, noDry });

  it("says dry without it, and light snow with it, for as long as nobody knows", () => {
    expect(heading(f)).toMatch(/^Dry/);
    const said = withStation(f, station, now);
    expect(said.current).toMatchObject({ code: 71, falls: true });
    expect(stationText(station, { t, units, zone: f.timezone, now })?.replace(/\s/g, " ")).toContain(text.replace(/\s/g, " "));
    expect(stationText(station, { t, units, zone: f.timezone, now: now + 2 * 3_600_000 })).toBeNull();
    expect(heading(said, true)).toMatch(/^Light snow now\./);
    expect(heading({ ...said, minutely15: null }, true)).toMatch(/^Light snow now\./);
    const hours = said.hourly.code;
    expect(hours.filter((c) => c === 71)).toHaveLength(1);
    expect(hours[time.findIndex((x) => x * 1000 > now)]).toBe(71);
  });

  it("from further off, or where it's too warm for it, only names it", () => {
    for (const x of [withStation(f, { ...station, km: 25 }, now), withStation({ ...f, current: { ...f.current, temp: 9 } }, station, now)]) {
      expect(x.current).toMatchObject({ code: 2, station: { code: 71 } });
      expect(x.current.falls).toBeUndefined();
      expect(heading(x, true) ?? "").not.toMatch(/dry/i);
    }
  });

  it("ends when the report is older than two hours, and never makes ice or thunder milder", () => {
    expect(withStation(f, { ...station, at: now - 121 * 60_000 }, now)).toBe(f);
    expect(withStation({ ...f, current: { ...f.current, code: 66 } }, station, now).current.code).toBe(66);
  });
});
