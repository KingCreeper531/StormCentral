import { describe, expect, it, vi } from "vitest";
import "../i18n/all";
import type { Forecast } from "../api/open-meteo";
import { translator } from "../i18n/core";
import { DAY_RANGE_SHOWN, dayRange, regionOf } from "./day-range";
import { dayDetail } from "./forecast-detail";
import { UNIT_PRESETS } from "./units";

vi.mock("./day-range", async (load) => ({ ...(await load<typeof import("./day-range")>()), DAY_RANGE_SHOWN: true }));

const DAY = 86_400;
const F = (f: number) => (f - 32) / 1.8;
/** Ten days from midnight in Wichita, 41 and 22 °F each, made at `hour` o'clock. */
function forecast(first: string, hour = 18, more: Partial<Forecast> = {}): Forecast {
  const start = Date.parse(`${first}T06:00:00Z`) / 1000;
  const time = Array.from({ length: 10 }, (_, d) => start + d * DAY);
  const days = (v: number) => time.map(() => v);
  return {
    lat: 37.65, lon: -97.43, elevation: 407, timezone: "Etc/GMT+6", utcOffsetSeconds: -21_600, fetchedAt: (start + hour * 3600) * 1000, mixed: true, current: { time: start },
    hourly: { time: [], temp: [], precip: [], precipProb: [], snowfall: [], code: [] },
    daily: { time, code: days(3), tMax: days(F(41)), tMin: days(F(22)), precipProbMax: days(5), precipSum: days(0), windMax: days(6), gustMax: days(12) },
    ...more,
  } as unknown as Forecast;
}
const degrees = (f: Forecast, i: number, now = f.fetchedAt) => {
  const r = dayRange(f, i, now);
  return r && [...r.high, ...r.low].map((c) => Math.round(c * 1.8 + 32));
};

it("knows a place's region by where it lies and how high", () => {
  const at = { PWM: [43.642, -70.304, 19], IND: [39.71, -86.27, 241], DEN: [39.85, -104.66, 1656], ICT: [37.65, -97.43, 407], PHX: [33.43, -112.01, 337], SEA: [47.45, -122.31, 137], MSY: [29.99, -90.25, 1], CLE: [41.41, -81.85, 238] } as const;
  expect(Object.values(at).map((p) => regionOf(p[0], p[1], p[2]))).toEqual(["coast", "east", "mountains", "plains", "west", "coast", "coast", "east"]);
});

describe("the range of a day's high and low", () => {
  it("is there from the eighth day on, a little wider for the ninth", () => {
    const f = forecast("2027-01-10");
    expect([0, 1, 7].map((i) => degrees(f, i))).toEqual([null, null, null]);
    expect(degrees(f, 8)).toEqual([30, 53, 12, 30]);
    expect(degrees(f, 9)).toEqual([28, 54, 11, 31]);
  });
  it("goes by the season the day is in, there", () => {
    expect(degrees(forecast("2027-02-20"), 8)).toEqual([30, 53, 12, 30]); // February 28
    expect(degrees(forecast("2027-02-21"), 8)).toEqual([30, 50, 14, 28]); // March 1
    expect(degrees(forecast("2027-07-01"), 8)).toEqual([34, 48, 18, 28]);
    expect(degrees(forecast("2027-10-01"), 8)).toEqual([33, 51, 15, 29]);
    expect(degrees(forecast("2027-11-23"), 8)).toEqual([30, 53, 12, 30]); // December 1
  });
  it("is a day's wider before morning, and for a forecast kept since yesterday", () => {
    expect(degrees(forecast("2027-01-10", 1), 8)).toEqual([28, 54, 11, 31]);
    const f = forecast("2027-01-10");
    expect(degrees(f, 9, f.fetchedAt + 12 * 3_600_000)).toEqual([28, 54, 11, 31]);
    expect(degrees(f, 8, f.fetchedAt + 12 * 3_600_000)).toBeNull(); // now the seventh
  });
  it("isn't there for forecasts nobody measured", () => {
    expect(degrees(forecast("2027-01-10", 18, { mixed: undefined }), 8)).toBeNull();
    const f = forecast("2027-01-10");
    f.daily.tMin[8] = null as never;
    expect(degrees(f, 8)).toBeNull();
  });
});

it("is said with the opened day, in both languages and units", () => {
  expect(DAY_RANGE_SHOWN).toBe(true); // here; the app waits for the check in day-range.ts
  const f = forecast("2027-01-10");
  const say = (lang: "en" | "es", units: keyof typeof UNIT_PRESETS, i = 8) => dayDetail(f, i, { t: translator(lang), units: { ...UNIT_PRESETS[units] }, now: f.fetchedAt }).lines.join(" ");
  expect(say("en", "imperial")).toContain("High 41°, most likely between 30° and 53°. Low 22°, most likely between 12° and 30°.");
  expect(say("en", "metric")).toContain("High 5°, most likely between -1° and 12°.");
  expect(say("es", "imperial")).toContain("Máxima de 41°, lo más probable es que quede entre 30° y 53°. Mínima de 22°, lo más probable es que quede entre 12° y 30°.");
  expect(say("en", "imperial", 7)).toContain("High 41°, low 22°.");
});
