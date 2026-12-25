import { describe, expect, it } from "vitest";
import { blendUrl, forecastUrl } from "../src/lib/api/forecast-shape";
import { answers, BASE_NEEDS, baseUrl, BLEND_NEEDS, nbmUrl, ourForecast, saidBy } from "./ours";

const HOUR = 3600;
const PLACES = [{ lat: 42.9408, lon: -78.7358 }, { lat: 33.4278, lon: -112.0037 }];

/** Repeatable numbers from 0 to 1. */
function dice(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

/** An answer to the app's own request, every figure it asks for, with weather made up by the dice. */
function answer(url: string, start: number, now: number, roll: () => number) {
  const p = new URL(url).searchParams;
  const list = (key: string) => (p.get(key) ?? "").split(",").filter(Boolean);
  const hours = Array.from({ length: 11 * 24 }, (_, i) => start + i * HOUR);
  const days = Array.from({ length: 11 }, (_, i) => start + i * 24 * HOUR);
  const [mean, swing, drift] = [roll() * 40 - 12, 2 + roll() * 9, roll() * 2 - 1];
  const of = (name: string, i: number) => {
    const temp = mean + (drift * i) / 24 - swing * Math.cos(((i - 5) / 12) * Math.PI) + roll() * 2;
    if (/temperature|dew/.test(name)) return temp;
    if (/probability/.test(name)) return Math.round(roll() ** 2 * 100);
    if (/code/.test(name)) return [0, 1, 2, 3, 61, 63, 71, 95][Math.floor(roll() * 8)]!;
    if (/gust/.test(name)) return 6 + roll() * 18;
    if (/is_day/.test(name)) return i % 24 > 6 && i % 24 < 19 ? 1 : 0;
    return roll() * 10;
  };
  return {
    latitude: 42.9, longitude: -78.7, elevation: 200, timezone: "America/New_York", utc_offset_seconds: -18000,
    current: { time: now / 1000, ...Object.fromEntries(list("current").map((n) => [n, of(n, 33)])) },
    hourly: { time: hours, ...Object.fromEntries(list("hourly").map((n) => [n, hours.map((_, i) => of(n, i))])) },
    daily: { time: days, ...Object.fromEntries(list("daily").map((n) => [n, days.map((_, d) => of(n, d * 24 + 14))])) },
  };
}
type Answer = ReturnType<typeof answer>;
/** What the short request gets of it. */
const only = (full: Answer, needs: typeof BASE_NEEDS) =>
  Object.fromEntries(
    Object.entries(full).map(([block, v]) =>
      block in needs ? [block, Object.fromEntries(Object.entries(v as object).filter(([n]) => n === "time" || (needs as Record<string, string[]>)[block]!.includes(n)))] : [block, v],
    ),
  );

describe("our forecast for many places", () => {
  it("is the app's own, figure for figure", () => {
    const roll = dice(7);
    for (let n = 0; n < 60; n++) {
      const start = Date.parse("2026-12-25T05:00:00Z") / 1000 + n * 24 * HOUR;
      const now = (start + (24 + 7 + roll() * 11) * HOUR) * 1000;
      const [base, blend] = [answer(forecastUrl(42.9, -78.7), start, now, roll), answer(blendUrl(42.9, -78.7), start, now, roll)];
      const place = PLACES[0]!;
      const around = [null, "flat", 150, 260][n % 4] as number | "flat" | null;
      blend.elevation = 200 + (n % 5) * 60;
      const whole = ourForecast(place, base, blend, now, now, around);
      expect(whole.mixed).toBe(true);
      const said = saidBy(whole, now);
      expect(said.every(Boolean)).toBe(true);
      expect(saidBy(ourForecast(place, only(base, BASE_NEEDS), only(blend, BLEND_NEEDS), now, now, around), now)).toEqual(said);
      // And where the Blend is too old to go in.
      const old = now - 13 * HOUR * 1000;
      expect(saidBy(ourForecast(place, only(base, BASE_NEEDS), only(blend, BLEND_NEEDS), old, now, around), now)).toEqual(saidBy(ourForecast(place, base, blend, old, now, around), now));
    }
  });

  it("asks as the app does, for at most ten figures", () => {
    for (const [url, own] of [[baseUrl(PLACES), forecastUrl(42.9408, -78.7358)], [nbmUrl(PLACES), blendUrl(42.9408, -78.7358)]] as const) {
      const [p, app] = [new URL(url).searchParams, new URL(own).searchParams];
      expect(p.get("latitude")).toBe("42.9408,33.4278");
      expect(p.get("longitude")).toBe("-78.7358,-112.0037");
      for (const key of ["models", "timezone", "timeformat", "wind_speed_unit", "past_days", "forecast_days"]) expect(p.get(key)).toBe(app.get(key));
      const asked = ["hourly", "daily", "current"].flatMap((key) => (p.get(key) ?? "").split(",").filter(Boolean).map((v) => [key, v] as const));
      expect(asked.length).toBeLessThanOrEqual(10);
      for (const [key, v] of asked) expect(app.get(key)!.split(",")).toContain(v);
      expect(url).not.toContain("minutely");
    }
    // One for each place, as Open-Meteo wants it.
    expect(new URL(nbmUrl(PLACES)).searchParams.get("elevation")).toBe("nan,nan");
  });

  it("an answer for the wrong number of places isn't used", () => {
    expect(answers([{}, {}], 2)).toHaveLength(2);
    expect(answers({}, 1)).toHaveLength(1);
    expect(() => answers([{}], 2)).toThrow("1 places instead of 2");
  });
});
