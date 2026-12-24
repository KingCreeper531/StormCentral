import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseForecast, type RawForecast } from "./api/forecast-shape";
import { withDayChances } from "./day-chance";
import { STORED_HOME_KEY, STORED_KEY, storedForecast } from "./stored-forecast";

const DAY0 = Date.parse("2026-12-24T06:00:00Z") / 1000; // midnight in Des Moines
const NOW = Date.parse("2026-12-24T12:20:00Z"); // 6:20 AM there
const AT = { lat: 41.5, lon: -93.7 };
const HOURS = 72;
const each = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

const forecast = () =>
  withDayChances(parseForecast(
    {
      latitude: 41.5,
      longitude: -93.7,
      elevation: 250,
      timezone: "America/Chicago",
      utc_offset_seconds: -21_600,
      current: { time: DAY0 + 6.25 * 3600, temperature_2m: -4.3, weather_code: 3, is_day: 0 },
      hourly: {
        time: each(HOURS, (i) => DAY0 + i * 3600),
        temperature_2m: each(HOURS, (i) => i / 10),
        weather_code: each(HOURS, () => 3),
        // Likeliest at 3 AM, which is over; of the hours still ahead today at 3 PM; and higher again tomorrow.
        precipitation_probability: each(HOURS, (i) => (i === 3 ? 90 : i === 15 ? 60 : i === 30 ? 95 : 10)),
      },
      daily: {
        time: each(3, (i) => DAY0 + i * 86_400),
        temperature_2m_max: [5.5, 7, 9],
        temperature_2m_min: [-6.2, -3, 0],
        weather_code: [61, 3, 0],
        precipitation_probability_max: [65, 95, 10],
        wind_gusts_10m_max: [17.5, 9, 5],
        uv_index_max: [1.4, 2, 2],
      },
    } as unknown as RawForecast,
    NOW,
  ));

/** The same file the Java test reads (android/app/src/test/.../StoredForecastTest.java), so both sides mean the same by it. */
const FIXTURE = "android/app/src/test/resources/stored-forecast.json";

describe("the forecast stored for Android's own code", () => {
  it("is what the Java side is tested with", async () => {
    await expect(`${JSON.stringify(storedForecast(AT, forecast(), NOW), null, 1)}\n`).toMatchFileSnapshot(`../../${FIXTURE}`);
  });

  it("starts at today and the current hour, and keeps the figures as the app shows them", () => {
    const s = storedForecast(AT, forecast(), NOW);
    expect(s.days[0]).toEqual({ date: "2026-12-24", code: 61, hiC: 5.5, loC: -6.2, pop: 89, gust: 17.5, uv: 1.4 });
    expect(s.hours[0]!.time).toBe("2026-12-24T12:00:00.000Z");
    expect(s.hours).toHaveLength(32);
  });

  it("keeps with each hour the chance for the rest of its day", () => {
    const f = forecast();
    // Rain from 7 to 9 AM, then dry; tomorrow from 1 to 2 AM.
    f.hourly.precipProb = f.hourly.time.map((_, i) => (i === 8 || i === 9 || i === 26 ? 90 : 1));
    const day = withDayChances(f, null, NOW);
    const { days, hours } = storedForecast(AT, day, NOW);
    expect(hours[0]!.rest).toBe(days[0]!.pop); // 6 AM: what the app says
    expect(hours[0]!.rest).toBeGreaterThanOrEqual(90);
    // At 9 AM it's over, and before the day's end nothing of tomorrow counts.
    expect(hours[3]!.rest).toBeLessThan(20);
    expect(hours[17]!.rest).toBe(1);
    // Tomorrow's hours have it too: stored at 11 PM, read at 5 AM.
    expect(hours[18]!.rest).toBeGreaterThanOrEqual(90);
    expect(hours[21]!.rest).toBeLessThan(20);
  });

  it("says when the Blend is mixed in", () => {
    expect(storedForecast(AT, { ...forecast(), mixed: true }, NOW).mixed).toBe(true);
    expect(storedForecast(AT, forecast(), NOW)).not.toHaveProperty("mixed");
  });

  it("says when its chances are for blocks of hours", () => {
    expect(storedForecast(AT, { ...forecast(), source: "nws" }, NOW).nws).toBe(true);
    expect(storedForecast(AT, forecast(), NOW)).not.toHaveProperty("nws");
  });

  it("is as old as its conditions: a page left open doesn't pass an old forecast off as new", () => {
    expect(storedForecast(AT, forecast(), NOW + 5 * 3_600_000).made).toBe("2026-12-24T12:15:00.000Z");
  });

  it("the widgets and the briefing read it, under the same keys", () => {
    const java = (name: string) => readFileSync(`android/app/src/main/java/io/github/kingcreeper531/stormcentral/${name}.java`, "utf8");
    expect(java("StoredForecast")).toContain(`KEY = "${STORED_KEY}"`);
    expect(java("StoredForecast")).toContain(`HOME_KEY = "${STORED_HOME_KEY}"`);
    const widget = java("WeatherWidgetData");
    const order = ["StoredForecast.blend(", "StoredForecast.seen(", "StoredForecast.fill("].map((s) => widget.indexOf(s));
    expect(order.every((at, i) => at > (order[i - 1] ?? 0))).toBe(true);
    expect(java("AlertsWorker")).toContain("StoredForecast.briefing(");
  });
});
