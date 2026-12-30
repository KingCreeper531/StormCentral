import { describe, expect, it } from "vitest";
import cases from "../../../android/app/src/test/resources/warm-snow.json";
import type { Forecast } from "../api/forecast-shape";
import { withDayChances } from "../day-chance";
import { translator } from "../i18n/core";
import { type Blend, mixUs } from "../us-mix";
import { hourDetail } from "./forecast-detail";
import { quietHeading } from "./sentences";
import { UNIT_PRESETS } from "./units";
import { RAIN_FROM, RAIN_FROM_ELSEWHERE, snowAt, withoutWarmSnow } from "./warm-snow";

const HOUR = 3600;
const start = Date.parse("2026-12-28T08:00:00Z") / 1000; // midnight in San Francisco
const now = start + 9.4 * HOUR;
const n = Array.from({ length: 96 }, (_, i) => i);
/** `code` falls from 9 AM to 3 PM at `temp` °C. */
const forecast = (temp: number, code = 73, o: Partial<Forecast> = {}, place = { lat: 37.78, lon: -122.42 }) => {
  const falls = (i: number) => i >= 9 && i <= 15;
  return {
    ...place, elevation: 31, timezone: "America/Los_Angeles", utcOffsetSeconds: -28_800, fetchedAt: now * 1000, us: place.lon < -60,
    current: { time: now, temp, feelsLike: temp, rh: 95, code, precip: 2.4, cloud: 100, isDay: 1, windSpeed: 3, windDir: 180, windGust: 5 },
    hourly: {
      time: n.map((i) => start + i * HOUR), temp: n.map(() => temp), feelsLike: n.map(() => temp), dewPoint: n.map(() => temp - 1), rh: n.map(() => 95), code: n.map((i) => (falls(i) ? code : 3)), precip: n.map((i) => (falls(i) ? 4 : 0)),
      precipProb: n.map((i) => (falls(i) ? 87 : 3)), snowfall: n.map((i) => (falls(i) ? 1.2 : 0)), cloud: n.map(() => 100), isDay: n.map(() => 1), wind10: n.map(() => 3), gust10: n.map(() => 5), wind80: n.map(() => 5), wind120: n.map(() => 5), wind180: n.map(() => 5), dir10: n.map(() => 180),
    },
    daily: { time: [0, 1, 2, 3].map((k) => start + k * 24 * HOUR), code: [code, 3, 3, 3], tMax: n.slice(0, 4).map(() => temp), tMin: n.slice(0, 4).map(() => temp), precipSum: [28, 0, 0, 0], precipProbMax: [87, 3, 3, 3], windMax: [3, 3, 3, 3], gustMax: [5, 5, 5, 5], uvMax: [1, 1, 1, 1], sunrise: [], sunset: [] },
    minutely15: { time: n.slice(0, 16).map((i) => start + (9.25 + i / 4) * HOUR), precip: n.slice(0, 16).map(() => 1) },
    ...o,
  } as unknown as Forecast;
};
const words = (f: Forecast) => [f.current.code, f.hourly.code[11], f.daily.code[0], f.hourly.snowfall[11]];

describe("a forecast's snow where it's too warm for it", () => {
  it("is rain from the limits on, by the same cases as Android", () => {
    const from = { here: RAIN_FROM, elsewhere: RAIN_FROM_ELSEWHERE, blend: Infinity } as Record<string, number>;
    for (const c of cases) expect(snowAt(c.code, c.cold, from[c.where]!), JSON.stringify(c)).toBe(c.is);
  });

  it("San Francisco, 51 °F: rain in the symbol, the hours, the day and the sentences, and no inches of snow", () => {
    const f = withDayChances(forecast(10.3), null, now * 1000);
    expect(words(f)).toEqual([63, 63, 63, 0]);
    const say = { t: translator("en"), units: UNIT_PRESETS.imperial, now: now * 1000 };
    expect(quietHeading(f, say)).toMatch(/^Rain now/);
    expect([quietHeading(f, say), ...hourDetail(f, 11, say).lines].join(" ")).not.toMatch(/snow/i);
    // Once more changes nothing, and what was right is the very same.
    expect(words(withDayChances(f, null, now * 1000))).toEqual(words(f));
    const cold = forecast(1.4);
    expect(withoutWarmSnow(cold, true)).toBe(cold);
    expect(words(withDayChances(cold, null, now * 1000))).toEqual([73, 73, 73, 1.2]);
  });

  it("heavy wet snow just above freezing stays, freezing rain and thunder at any heat, and other countries' snow up to 5 °C", () => {
    expect(words(withDayChances(forecast(2.9, 75), null, now * 1000))).toEqual([75, 75, 75, 1.2]);
    for (const code of [66, 95, 96]) expect(words(withDayChances(forecast(10.3, code), null, now * 1000)).slice(0, 3), String(code)).toEqual([code, code, code]);
    const munich = { lat: 48.1, lon: 11.6 };
    expect(words(withDayChances(forecast(4, 73, {}, munich), null, now * 1000))).toEqual([73, 73, 73, 1.2]);
    expect(words(withDayChances(forecast(5, 73, {}, munich), null, now * 1000))).toEqual([63, 63, 63, 0]);
    // Another model wasn't counted here either.
    expect(words(withDayChances(forecast(4), "ecmwf_ifs025", now * 1000))[1]).toBe(73);
  });

  it("goes by the colder end of the hour, and the day keeps the snow that some of its hours have", () => {
    const f = forecast(6);
    f.hourly.temp = f.hourly.temp.map((v, i) => (i <= 11 ? 2 : v));
    const cured = withDayChances(f, null, now * 1000);
    expect(cured.hourly.code.slice(10, 15)).toEqual([73, 73, 73, 63, 63]);
    expect(withoutWarmSnow(f, true).daily.code[0]).toBe(73);
  });

  it("leaves a weather service's word, an airport's, and the National Blend's", () => {
    for (const source of ["nws", "eccc", "google", "nbm"] as const) expect(withoutWarmSnow(forecast(10.3, 73, { source }), true).hourly.code[11]).toBe(73);
    const airport = forecast(10.3);
    airport.current.falls = true;
    expect(withoutWarmSnow(airport, true).current.code).toBe(73);
    // The Blend's hours stay as they are in the mix; the best match's, which stand in for them where its 15 minutes have rain, don't.
    const base = withDayChances(forecast(4), null, now * 1000);
    const blend = (chance: number, code: number) => ({ ...forecast(4, code), hourly: { ...forecast(4, code).hourly, precipProb: n.map((i) => (i >= 9 && i <= 15 ? chance : 3)) }, ground: 31 }) as unknown as Blend;
    expect(mixUs(base, blend(87, 73)).hourly.code[15]).toBe(73);
    expect(mixUs(base, blend(87, 61)).hourly.code[12]).toBe(63);
  });
});
