import { describe, expect, it } from "vitest";
import { parseForecast } from "./api/open-meteo";
import { chanceOf, withDayChances } from "./day-chance";

const H = 3600;
const midnight = Date.parse("2026-06-10T05:00:00Z") / 1000; // in Chicago

/** `chances`: from the first midnight on, one for each hour's end. */
function forecast(chances: (number | null)[], { lat = 35.2, lon = -97.4, now = midnight + 9 * H } = {}) {
  const time = [midnight, ...chances.map((_, i) => midnight + (i + 1) * H)];
  const days = Math.ceil(chances.length / 24);
  return parseForecast(
    {
      latitude: lat, longitude: lon, elevation: 300, timezone: "America/Chicago", utc_offset_seconds: -18000,
      hourly: { time, temperature_2m: time.map(() => 20), precipitation_probability: [0, ...chances] },
      daily: { time: Array.from({ length: days }, (_, i) => midnight + i * 24 * H), precipitation_probability_max: Array(days).fill(33) },
    },
    now * 1000,
  );
}
const day = (p: number) => Array<number>(24).fill(p);
const hoursOf = (chances: number[], from: number) => chances.map((chance, i) => ({ time: from + (i + 1) * H, chance }));

describe("a day's chance of rain", () => {
  it("many hours that may be wet add up to more than any one of them", () => {
    expect(chanceOf(hoursOf(day(0), midnight), midnight, 1)).toBeLessThanOrEqual(1);
    expect(chanceOf(hoursOf(day(20), midnight), midnight, 1)!).toBeGreaterThan(60);
    expect(chanceOf(hoursOf([...Array<number>(23).fill(0), 20], midnight), midnight, 1)!).toBeLessThan(30);
    expect(chanceOf([{ time: midnight, chance: null }], midnight, 1)).toBeNull();
  });

  it("is never below its own wettest hour, nor over 100", () => {
    for (let ahead = 0; ahead < 10; ahead++)
      for (const p of [0, 1, 5, 20, 50, 80, 95, 100]) {
        const c = chanceOf(hoursOf([...Array<number>(23).fill(0), p], midnight + ahead * 24 * H), midnight, ahead)!;
        expect(c).toBeGreaterThanOrEqual(p);
        expect(c).toBeLessThanOrEqual(100);
      }
  });

  it("counts a six-hour figure once, however many of its hours the day has", () => {
    const start = Date.parse("2026-06-14T00:00:00Z") / 1000;
    const blocks = [10, 40, 20, 30].flatMap((p) => Array<number>(6).fill(p));
    const alone = [10, 40, 20, 30].map((chance, i) => ({ time: start + (i * 6 + 6) * H, chance }));
    expect(chanceOf(hoursOf(blocks, start), midnight, 4)).toBe(chanceOf(alone, midnight, 4));
    // Two in a row with the same figure are still two.
    const same = hoursOf([30, 30, 0, 0].flatMap((p) => Array<number>(6).fill(p)), start);
    const one = hoursOf([30, 0, 0, 0].flatMap((p) => Array<number>(6).fill(p)), start);
    expect(chanceOf(same, midnight, 4)!).toBeGreaterThan(chanceOf(one, midnight, 4)!);
  });

  it("today's is for the hours still to come", () => {
    const f = withDayChances(forecast([...Array<number>(8).fill(90), ...Array<number>(16).fill(0), ...day(20)]));
    expect(f.daily.precipProbMax[0]).toBeLessThanOrEqual(2);
    expect(f.daily.precipProbMax[1]).toBeGreaterThan(60);
  });

  it("leaves other countries, other models and days without hours alone", () => {
    expect(withDayChances(forecast(day(20), { lat: 48.9, lon: 2.4 })).daily.precipProbMax).toEqual([33]);
    expect(withDayChances(forecast(day(20)), "ecmwf_ifs025").daily.precipProbMax).toEqual([33]);
    expect(withDayChances(forecast(Array<null>(24).fill(null))).daily.precipProbMax).toEqual([33]);
    expect(withDayChances(forecast(day(20)), "ncep_nbm_conus").daily.precipProbMax[0]).toBeGreaterThan(33);
  });
});
