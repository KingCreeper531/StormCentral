import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { nearestCity } from "./canada-forecast";
import { codeOf, parseCity, type CityPage } from "./canada-city";
import { fireDays } from "./fire-weather";
import { DRONE_PROFILES } from "./science/scores";
import { flyabilityAt } from "./weather/hourly-scores";

// Environment Canada's city pages as they were on December 24, 2026, less what isn't read.
const F = JSON.parse(readFileSync(join(__dirname, "__fixtures__/canada-cities.json"), "utf8")) as { at: string; cities: Record<string, CityPage & { geometry: { coordinates: [number, number] } }> };
const NOW = Date.parse(F.at);
const read = (name: string, now = NOW, change: (p: CityPage) => CityPage = (p) => p) => {
  const [lon, lat] = F.cities[name]!.geometry.coordinates;
  const { timezone, km } = nearestCity({ lat, lon })!;
  return parseCity(change(structuredClone(F.cities[name]!)), { lat, lon, timezone, km }, now);
};
const day = (t: number, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, dateStyle: "short" }).format(t * 1000);

describe("Environment Canada's forecast for a city", () => {
  it("has the days its names stand for, with the night's low in the morning it ends on", () => {
    const f = read("Vancouver")!;
    expect(f.daily.time.map((t) => day(t, "America/Vancouver"))).toEqual(["2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29"]);
    // Written the evening before: "Wednesday night 7, Thursday 8, Thursday night 6, Friday 7, Friday night 5, Saturday 9…"
    expect(f.daily.tMax.slice(1)).toEqual([7, 9, 9, 7, 7]);
    expect(f.daily.tMin.slice(1)).toEqual([6, 5, 7, 3, 4]);
    expect(f.daily.precipProbMax.slice(1)).toEqual([30, 40, null, null, null]);
  });
  it("names no day it doesn't: with the first day's name not fitting the date, there's only today", () => {
    const f = read("Vancouver", NOW, (p) => {
      p.properties!.forecastGroup!.forecasts![0]!.period!.value!.en = "Monday night";
      return p;
    })!;
    expect(f.daily.time).toHaveLength(1);
  });
  it("goes on for the 24 hours it has, and says what it doesn't know", () => {
    const f = read("Toronto")!;
    const ahead = f.hourly.time.filter((t) => t * 1000 > NOW);
    expect(ahead).toHaveLength(24);
    expect(f.hourly.temp.filter((v) => v != null)).toHaveLength(25);
    for (const key of ["precip", "snowfall", "cloud", "cloudLow", "uv", "visibility", "wind80", "cape"] as const) expect(f.hourly[key].every((v) => v == null), key).toBe(true);
    for (const key of ["precipSum", "uvMax"] as const) expect(f.daily[key].every((v) => v == null), key).toBe(true);
    expect(f.minutely15).toBeNull();
  });
  it("begins with what the station sees now, in our units", () => {
    const { current: c, hourly: h } = read("Toronto")!;
    expect(c).toMatchObject({ temp: 12.8, rh: 97, code: 63, windDir: 113, pressureMsl: 997, feelsLike: null, precip: null });
    expect(c.windSpeed! * 3.6).toBeCloseTo(17);
    const i = h.time.findIndex((t) => t * 1000 > NOW) - 1;
    expect([h.temp[i], h.code[i + 1], h.dewPoint[i]]).toEqual([12.8, 63, 12.3]);
    expect(read("Iqaluit")!.current.feelsLike).toBe(-21);
  });
  it("a risk of thunder in the next hour isn't thunder now, where the station says nothing of the weather", () => {
    const now = (condition: string, icon = 19) => {
      const f = read("Toronto", NOW, (p) => {
        delete p.properties!.currentConditions!.iconCode;
        delete p.properties!.currentConditions!.condition;
        p.properties!.hourlyForecastGroup!.hourlyForecasts!.forEach((h) => Object.assign(h, { iconCode: { value: icon }, condition: { en: condition } }));
        return p;
      })!;
      return [f.current.code, f.hourly.code[f.hourly.time.findIndex((t) => t * 1000 > NOW) + 1]];
    };
    // The hour itself keeps it.
    expect(now("Showers. Risk of thunderstorms")).toEqual([80, 95]);
    expect(now("Chance of showers. Risk of thunderstorms", 9)).toEqual([2, 95]);
    expect(now("Rain. Risk of thunderstorms")).toEqual([63, 95]);
    expect(now("Thunderstorms")).toEqual([95, 95]);
  });
  it("an hour of freezing rain has its own chance, not that of the dry hour before it", () => {
    const f = read("Toronto", NOW, (p) => {
      p.properties!.hourlyForecastGroup!.hourlyForecasts!.forEach((h, k) => {
        h.lop = { value: { en: k === 5 ? 80 : 0 } } as typeof h.lop;
        h.iconCode = { ...h.iconCode, value: k === 5 ? 14 : 10 };
        h.condition = { en: k === 5 ? "Freezing rain" : "Cloudy" };
      });
      return p;
    })!;
    const ice = f.hourly.code.flatMap((c, i) => (c === 66 ? [i] : []));
    expect(ice).toHaveLength(1);
    expect([f.hourly.precipProb[ice[0]!], f.hourly.precipProb[ice[0]! - 1]]).toEqual([80, 0]);
    // It begins with the sixth hour from the next one on, and ends an hour later.
    expect(f.hourly.time[ice[0]!]! * 1000 - Math.ceil(NOW / 3_600_000) * 3_600_000).toBe(6 * 3_600_000);
    // The hour under way has what falls now, and no hour ahead is without its weather.
    expect(f.hourly.time.every((t, i) => t * 1000 <= NOW || f.hourly.code[i] != null)).toBe(true);
  });
  it("counts as none when it's older than twelve hours or its hours have run out", () => {
    expect(read("old")).toBeNull();
    expect(read("Toronto", NOW + 13 * 3_600_000)).toBeNull();
    expect(parseCity({}, { lat: 45, lon: -75, timezone: "America/Toronto", km: 1 }, NOW)).toBeNull();
  });
  it("a station that was last heard of hours ago doesn't say what it's like now", () => {
    const f = read("Toronto", NOW + 3 * 3_600_000)!;
    expect(f.current).toMatchObject({ rh: null, pressureMsl: null });
    expect(f.current.temp).not.toBe(12.8);
  });
});

describe("its pictures", () => {
  it("are ours by their number, and ice by its words", () => {
    expect([0, 30, 2, 10, 12, 13, 14, 16, 17, 18, 19, 24, 38, 40].map((n) => codeOf(n))).toEqual([0, 0, 2, 3, 63, 65, 66, 71, 73, 75, 95, 45, 85, 73]);
    expect(codeOf(12, "Freezing rain")).toBe(66);
    expect(codeOf(12, "Rain. Risk of freezing rain")).toBe(63);
    expect(codeOf(29)).toBeNull();
    // Snow blown along the ground isn't falling; with falling snow, or blown high up, it stays snow.
    expect([codeOf(25, "Drifting Snow"), codeOf(16, "Light Snow and Drifting Snow"), codeOf(40, "Blowing Snow")]).toEqual([36, 71, 73]);
    expect(codeOf(undefined)).toBeNull();
  });
});

describe("the nearest city", () => {
  it("is at most 50 km away", () => {
    expect(nearestCity({ lat: 43.65, lon: -79.38 })).toMatchObject({ id: "on-143", timezone: "America/Toronto" });
    expect(nearestCity({ lat: 42.31, lon: -83.04 })!.id).toBe("on-94");
    // The open prairie, 37 km from one; the far north and Mexico have none.
    expect(nearestCity({ lat: 51.5, lon: -108.5 })!.km).toBeCloseTo(36.6, 0);
    expect(nearestCity({ lat: 58, lon: -98 })).toBeNull();
    expect(nearestCity({ lat: 32.52, lon: -117.03 })).toBeNull();
  });
});

describe("what is worked out from it", () => {
  const f = read("Toronto")!;
  it("never says that the danger of fire is low without humidity", () => expect(fireDays(f, NOW).map((d) => d.level)).toEqual([null, null, null]));
  it("never clears a flight by what it doesn't know", () => {
    const i = f.hourly.time.findIndex((t) => t * 1000 > NOW) + 13;
    const { ceiling, result } = flyabilityAt({ ...f, hourly: { ...f.hourly, precipProb: f.hourly.precipProb.map(() => 0), wind10: f.hourly.wind10.map(() => null) } }, i, { altitudeM: 100, profile: DRONE_PROFILES[0]!, lat: 43.65, lon: -79.38 });
    expect(ceiling).toBeNull();
    const by = Object.fromEntries(result.factors.map((x) => [x.key, `${x.status}: ${x.detail}`]));
    expect(by.ceiling).toBe("caution: No data");
    expect(by.wind).toBe("caution: No data");
  });
});
