import { describe, expect, it } from "vitest";
import { parseForecast } from "./api/open-meteo";
import { dayChance, mixUs } from "./us-mix";

const DAY = 86_400;
const start = Date.parse("2026-06-10T05:00:00Z") / 1000; // midnight in Chicago
const now = start + 9 * 3600;

/** Four days that swing between `lo` and `hi` °C each day. */
function forecast(lo: number, hi: number, wind: number, chance: number, days = 4, hours = days * 24) {
  const time = Array.from({ length: hours }, (_, i) => start + i * 3600);
  const wave = time.map((_, i) => lo + ((hi - lo) * (1 - Math.cos(((i % 24) / 24) * 2 * Math.PI))) / 2);
  return parseForecast(
    {
      latitude: 35,
      longitude: -97,
      elevation: 300,
      timezone: "America/Chicago",
      utc_offset_seconds: -18000,
      current: { time: now, temperature_2m: lo },
      hourly: { time, temperature_2m: wave, wind_speed_10m: time.map(() => wind), wind_gusts_10m: time.map(() => wind * 1.5), precipitation_probability: time.map(() => chance), precipitation: time.map(() => 0.1), weather_code: time.map(() => 3) },
      daily: { time: Array.from({ length: days }, (_, i) => start + i * DAY), temperature_2m_max: Array(days).fill(hi), temperature_2m_min: Array(days).fill(lo), weather_code: Array(days).fill(3) },
    },
    now * 1000,
  );
}

const f = (c: number) => c * 1.8 + 32;

describe("the National Blend mixed into the best match", () => {
  it("makes tomorrow's high and low as they were fitted, in Fahrenheit", () => {
    const m = mixUs(forecast(14, 30, 4, 10), forecast(12, 28, 3, 10));
    expect(f(m.daily.tMax[1]!)).toBeCloseTo(0.776 * f(28) + 0.223 * f(30) + 1.706, 4);
    expect(f(m.daily.tMin[1]!)).toBeCloseTo(1.02 * f(12) - 2.567, 4);
    expect(f(m.daily.tMin[2]!)).toBeCloseTo(1.021 * f(12) - 2.694, 4);
    expect(m.daily.windMax[1]! / 0.44704).toBeCloseTo(0.657 * (3 / 0.44704) + 0.37 * (4 / 0.44704) + 2.647, 4);
  });

  it("shows the Blend's hours, and the wind between the two", () => {
    const m = mixUs(forecast(14, 30, 4, 10), forecast(12, 28, 3, 10));
    expect(m.hourly.temp[12]).toBeCloseTo(28);
    expect(m.hourly.wind10[12]).toBeCloseTo(0.7 * 3 + 0.3 * 4);
    expect(m.hourly.wind10[80]).toBeCloseTo(0.85 * 3 + 0.15 * 4);
    expect(m.current.temp).toBeCloseTo(m.hourly.temp[9]!);
  });

  it("leaves days and places the Blend doesn't cover as they were", () => {
    const base = forecast(14, 30, 4, 10);
    const m = mixUs(base, forecast(12, 28, 3, 10, 2, 40));
    expect(m.daily.tMax[1]).toBe(30);
    expect(m.hourly.temp[60]).toBe(base.hourly.temp[60]);
    const none = forecast(12, 28, 3, 10);
    none.hourly.temp = none.hourly.temp.map(() => null);
    expect(mixUs(base, none)).toBe(base);
  });

  it("a day's chance is more than its wettest hour's, and stays within 0 to 100", () => {
    const times = Array.from({ length: 24 }, (_, i) => start + DAY + (i + 1) * 3600);
    const at = (p: number) => dayChance(times, times.map(() => p), start + DAY)!;
    expect(at(0)).toBeLessThan(2);
    expect(at(30)).toBeGreaterThan(50);
    expect(at(100)).toBeLessThanOrEqual(100);
    expect(dayChance(times, times.map(() => null), now)).toBeNull();
  });

  it("counts a six-hour chance once, not six times", () => {
    const far = start + 4 * DAY;
    const times = Array.from({ length: 24 }, (_, i) => far + (i + 1) * 3600);
    const blocks = times.map((t) => (Math.floor((t / 3600 - 1) / 6) % 2 ? 20 : 30));
    const s = { most: 0, any: 1, add: 0 };
    // Five blocks touch a day that starts at 05 UTC: 1 − 0.7³·0.8² or 1 − 0.7²·0.8³.
    expect([69, 78, 75].some((v) => Math.abs(dayChance(times, blocks, now, s)! - v) <= 1)).toBe(true);
    expect(dayChance(times, blocks, far, s)).toBeGreaterThan(95);
  });
});
