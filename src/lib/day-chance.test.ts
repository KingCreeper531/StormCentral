import { describe, expect, it } from "vitest";
import { parseForecast } from "./api/open-meteo";
import { aboveItsHours, chanceIn, chanceOf, withDayChances } from "./day-chance";
import { storedForecast } from "./stored-forecast";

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
/** Chances for every hour, however far ahead. */
const HOURLY = Infinity;
const hoursOf = (chances: number[], from: number) => chances.map((chance, i) => ({ time: from + (i + 1) * H, chance }));

describe("a day's chance of rain", () => {
  it("many hours that may be wet add up to more than any one of them", () => {
    expect(chanceOf(hoursOf(day(0), midnight), HOURLY, 1)).toBeLessThanOrEqual(1);
    expect(chanceOf(hoursOf(day(20), midnight), HOURLY, 1)!).toBeGreaterThan(60);
    expect(chanceOf(hoursOf([...Array<number>(23).fill(0), 20], midnight), HOURLY, 1)!).toBeLessThan(30);
    expect(chanceOf([{ time: midnight, chance: null }], HOURLY, 1)).toBeNull();
  });

  it("is never below its own wettest hour, nor over 100", () => {
    for (let ahead = 0; ahead < 10; ahead++)
      for (const p of [0, 1, 5, 20, 50, 80, 95, 100]) {
        const c = chanceOf(hoursOf([...Array<number>(23).fill(0), p], midnight + ahead * 24 * H), HOURLY, ahead)!;
        expect(c).toBeGreaterThanOrEqual(p);
        expect(c).toBeLessThanOrEqual(100);
      }
  });

  it("counts a six-hour figure once, however many of its hours the day has", () => {
    const start = Date.parse("2026-06-14T00:00:00Z") / 1000;
    const blocks = [10, 40, 20, 30].flatMap((p) => Array<number>(6).fill(p));
    const alone = [10, 40, 20, 30].map((chance, i) => ({ time: start + (i * 6 + 6) * H, chance }));
    expect(chanceOf(hoursOf(blocks, start), midnight, 4)).toBe(chanceOf(alone, HOURLY, 4));
    // Two in a row with the same figure are still two.
    const same = hoursOf([30, 30, 0, 0].flatMap((p) => Array<number>(6).fill(p)), start);
    const one = hoursOf([30, 0, 0, 0].flatMap((p) => Array<number>(6).fill(p)), start);
    expect(chanceOf(same, midnight, 4)!).toBeGreaterThan(chanceOf(one, midnight, 4)!);
  });

  it("counts little of a six-hour figure that's mostly for the day before or after", () => {
    // In Raleigh midnight is an hour before a six-hour figure ends, in Salt Lake City an hour after one began.
    const at = (zone: string, lat: number, lon: number, start: string, chances: number[]) => {
      const first = Date.parse(start) / 1000;
      const time = chances.map((_, i) => first + (i + 1) * H);
      return withDayChances(
        parseForecast(
          {
            latitude: lat, longitude: lon, elevation: 100, timezone: zone, utc_offset_seconds: 0,
            hourly: { time, precipitation_probability: chances },
            daily: { time: Array.from({ length: 4 }, (_, i) => first + i * 24 * H), precipitation_probability_max: [0, 0, 0, 0] },
          },
          first * 1000,
        ),
      ).daily.precipProbMax;
    };
    const six = (...p: number[]) => p.flatMap((x) => Array<number>(6).fill(x));
    // A wet evening two days ahead, until 1 AM; then 4% and less.
    const raleigh = at("America/New_York", 35.8, -78.6, "2026-12-24T05:00:00Z", [...Array<number>(67).fill(0), ...six(60, 4, 1, 0), ...Array<number>(5).fill(2)]);
    expect(raleigh[2]).toBeGreaterThanOrEqual(60);
    expect(raleigh[3]).toBeLessThan(30);
    // A wet night two days ahead, from 11 PM on.
    const saltLake = at("America/Denver", 40.8, -111.9, "2026-12-24T07:00:00Z", [...Array<number>(47).fill(0), ...six(6, 4, 5, 3), ...six(50, 10, 5, 5), 5]);
    expect(saltLake[2]).toBeLessThan(25);
    expect(saltLake[3]).toBeGreaterThanOrEqual(50);
  });

  it("knows from the chances where the six-hour figures begin: more in one hour never makes a day drier", () => {
    // Chances of the run of Dec 23, 2026 at 03 UTC off Florida: every hour to 15 UTC the next day, then six-hour figures.
    const run = Date.parse("2026-12-23T03:00:00Z") / 1000;
    const tomorrow = (x: number) => {
      const chances = [...Array.from({ length: 26 }, (_, i) => 4 + (i % 2)), 35, 13, 12, 12, 13, 12, 9, 10, 18, x, 37, 37, 37, ...Array<number>(6).fill(10), ...Array<number>(24).fill(6)];
      const f = parseForecast(
        {
          latitude: 25.6, longitude: -75, elevation: 0, timezone: "America/New_York", utc_offset_seconds: -18000,
          hourly: { time: chances.map((_, i) => run + (i + 1) * H), precipitation_probability: chances },
          daily: { time: [-19, 5, 29].map((h) => Date.parse("2026-12-24T00:00:00Z") / 1000 + h * H), precipitation_probability_max: [0, 0, 0] },
        },
        (run + 2 * H) * 1000,
      );
      return withDayChances(f).daily.precipProbMax[1]!;
    };
    for (let x = 30; x < 45; x++) expect(tomorrow(x + 1), `${x + 1}%`).toBeGreaterThanOrEqual(tomorrow(x));
  });

  it("one hour alone has its own chance, just before midnight and just after", () => {
    for (const p of [1, 20, 40, 55, 70, 90]) expect(chanceOf(hoursOf([...Array<number>(12).fill(0), p, 0, 0], midnight), HOURLY, 0)).toBe(p);
    const f = forecast([...day(0), ...Array<number>(16).fill(0), 55, ...Array<number>(7).fill(0)], { now: midnight + 24 * H - 60 });
    const before = withDayChances(f).daily.precipProbMax[1];
    expect(before).toBe(55);
    expect(withDayChances(f, null, (midnight + 24 * H + 60) * 1000).daily.precipProbMax[1]).toBe(before);
    expect(chanceIn(f, [41])).toBe(55);
  });

  it("goes down as the wet hours pass, without another forecast", () => {
    // 80% from 1 to 4 PM, loaded at 8 AM.
    const loaded = withDayChances(forecast([...Array<number>(13).fill(0), 80, 80, 80, ...Array<number>(8).fill(0)], { now: midnight + 8 * H }));
    expect(loaded.daily.precipProbMax[0]).toBeGreaterThan(80);
    expect(withDayChances(loaded, null, (midnight + 17 * H) * 1000).daily.precipProbMax[0]).toBeLessThanOrEqual(1);
  });

  it("today's sky is that of the hours to come once the rain is over", () => {
    const f = forecast([...Array<number>(6).fill(95), ...Array<number>(18).fill(0), ...day(0)]);
    f.hourly.code = f.hourly.time.map((_, i) => (i <= 6 ? 65 : 2));
    f.daily.code = [65, 2];
    expect(withDayChances(f, null, (midnight + 5 * H) * 1000).daily.code).toEqual([65, 2]);
    expect(withDayChances(f, null, (midnight + 7 * H) * 1000).daily.code).toEqual([2, 2]);
  });

  it("knows when a day's figure is well above that of all its hours", () => {
    const small = withDayChances(forecast(day(15)));
    expect(aboveItsHours(small, (midnight + 9 * H) * 1000)).toBe(true);
    const one = withDayChances(forecast([...Array<number>(15).fill(0), 60, ...Array<number>(8).fill(0)]));
    expect(aboveItsHours(one, (midnight + 9 * H) * 1000)).toBe(false);
    expect(aboveItsHours(forecast(day(33), { lat: 48.9, lon: 2.4 }), (midnight + 9 * H) * 1000)).toBe(false);
  });

  it("today's is for the hours still to come", () => {
    const f = withDayChances(forecast([...Array<number>(8).fill(90), ...Array<number>(16).fill(0), ...day(20)]));
    expect(f.daily.precipProbMax[0]).toBeLessThanOrEqual(2);
    expect(f.daily.precipProbMax[1]).toBeGreaterThan(60);
  });

  it("shows the sky where rain is unlikely, but never hides ice or thunder", () => {
    const at = (chance: number, code: number, lat = 48.9) => {
      const f = forecast(day(chance), { lat, lon: lat === 48.9 ? 2.4 : -97.4 });
      const x = withDayChances({ ...f, hourly: { ...f.hourly, code: day(code), cloud: day(90) }, daily: { ...f.daily, precipProbMax: [chance], code: [code] } });
      return [x.daily.code[0], x.hourly.code[15]];
    };
    expect([at(9, 51), at(2, 95), at(9, 99), at(9, 66), at(10, 51), at(1, 71, 35.2), at(1, 95, 35.2)]).toEqual([[3, 3], [95, 95], [99, 99], [66, 66], [51, 51], [3, 3], [95, 95]]);
    // Today's, only while it's still to come: a storm at 9 AM, asked at 8 AM and at noon.
    const f = forecast(day(9), { lat: 48.9, lon: 2.4 });
    const storm = { ...f, hourly: { ...f.hourly, code: [2, ...day(2)].map((c, i) => (i === 9 ? 95 : c)) }, daily: { ...f.daily, precipProbMax: [9], code: [95] } };
    // An hour in the US from 20% on, elsewhere from 10.
    expect([at(19, 51, 35.2)[1], at(20, 51, 35.2)[1]]).toEqual([3, 51]);
    expect([8, 12].map((h) => withDayChances(storm, null, (midnight + h * H) * 1000).daily.code[0])).toEqual([95, 2]);
  });

  it("calls a dry sky by its amount of cloud, whatever word the source has: now, each hour, and a day by the average of its light hours", () => {
    const f = forecast(day(0));
    const isDay = f.hourly.time.map((_, i) => (i > 6 && i <= 20 ? 1 : 0));
    const at = (cloud: (h: number) => number | null, code = 2, own = 3) => {
      const x = withDayChances({ ...f, current: { ...f.current, code, cloud: cloud(9) }, hourly: { ...f.hourly, isDay, code: f.hourly.time.map(() => code), cloud: f.hourly.time.map((_, i) => cloud(i)) }, daily: { ...f.daily, code: [own] } });
      return [x.current.code, x.hourly.code[15], x.daily.code[0]];
    };
    expect(at(() => 70)).toEqual([4, 4, 4]);
    expect(at(() => 85, 3)).toEqual([4, 4, 4]);
    expect(at(() => 5)).toEqual([0, 0, 0]);
    // One gray hour doesn't make a gray day, nor does a gray night.
    expect(at((h) => (h === 15 ? 100 : 20))).toEqual([1, 3, 1]);
    expect(at((h) => (h > 6 && h <= 20 ? 10 : 100))[2]).toBe(0);
    // Without an amount the source's words stay, and fog is fog.
    expect(at(() => null, 2, 3)).toEqual([2, 2, 3]);
    expect(at(() => 10, 45, 45)).toEqual([45, 45, 45]);
  });

  it("leaves other countries, other models and days without hours alone", () => {
    // There a day's figure stays its largest hour's, today's of the hours still to come.
    expect(withDayChances(forecast([...Array<number>(12).fill(33), ...Array<number>(12).fill(20)], { lat: 48.9, lon: 2.4 })).daily.precipProbMax).toEqual([33]);
    expect(withDayChances(forecast([...Array<number>(12).fill(33), ...Array<number>(12).fill(20)], { lat: 48.9, lon: 2.4 }), null, (midnight + 13 * H) * 1000).daily.precipProbMax).toEqual([20]);
    expect(withDayChances(forecast(day(33)), "ecmwf_ifs025").daily.precipProbMax).toEqual([33]);
    expect(withDayChances(forecast(Array<null>(24).fill(null))).daily.precipProbMax).toEqual([33]);
    expect(withDayChances(forecast(day(20)), "ncep_nbm_conus").daily.precipProbMax[0]).toBeGreaterThan(33);
  });

  it("is the same when the code for it came too late, and the app works the days out itself (alert-checks)", () => {
    const wet = [...day(5), ...day(40), ...Array<number>(12).fill(70), ...Array<number>(12).fill(3)];
    for (const at of [{}, { lat: 48.9, lon: 2.4 }])
      for (const h of [9, 14, 20]) {
        const raw = forecast(wet, at);
        const now = (midnight + h * H) * 1000;
        const late = withDayChances(raw, null, now);
        const inTime = withDayChances(withDayChances(raw), null, now);
        expect(late.daily, `${h}`).toEqual(inTime.daily);
        expect(storedForecast(late, late, now)).toEqual(storedForecast(inTime, inTime, now));
      }
  });
});
