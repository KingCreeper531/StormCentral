import { describe, expect, it } from "vitest";
import { parseForecast, type Forecast } from "./api/open-meteo";
import { blendShare, canadaMixed, mixCanada } from "./canada-mix";
import { frostbiteSpell } from "./cold";

const HOUR = 3600;
const DAY = 24 * HOUR;
const start = Date.parse("2026-06-10T04:00:00Z") / 1000; // midnight in Toronto
const now = start + 9.4 * HOUR;
const f = (c: number) => c * 1.8 + 32;
const wave = (lo: number, hi: number) => (h: number) => lo + ((hi - lo) * (1 - Math.cos((((h % 24) - 5) / 24) * 2 * Math.PI))) / 2;
function forecast(temp: (h: number) => number | null, { at = now, code = () => 1, days = 8 }: { at?: number; code?: (h: number) => number; days?: number } = {}): Forecast {
  const hours = Array.from({ length: days * 24 }, (_, i) => i);
  const t = hours.map(temp);
  const day = (best: (...v: number[]) => number) => Array.from({ length: days }, (_, k) => best(...t.slice(k * 24, k * 24 + 24).map((v) => v ?? 0)));
  return parseForecast(
    {
      latitude: 43.7, longitude: -79.4, elevation: 100, timezone: "America/Toronto", utc_offset_seconds: -14400,
      current: { time: at, temperature_2m: temp(Math.floor((at - start) / HOUR)) ?? 20, wind_speed_10m: 4, wind_gusts_10m: 6, precipitation: 0, weather_code: 1 },
      hourly: { time: hours.map((i) => start + i * HOUR), temperature_2m: t, dew_point_2m: hours.map(() => 8), apparent_temperature: t.map((v) => v && v + 1), wind_speed_10m: hours.map(() => 4), wind_gusts_10m: hours.map(() => 6), precipitation_probability: hours.map(() => 10), precipitation: hours.map(() => 0), weather_code: hours.map(code), cloud_cover: hours.map(() => 30), is_day: hours.map(() => 1) },
      daily: { time: Array.from({ length: days }, (_, k) => start + k * DAY), temperature_2m_max: day(Math.max), temperature_2m_min: day(Math.min), weather_code: day(() => 1), wind_speed_10m_max: day(() => 4), wind_gusts_10m_max: day(() => 6), precipitation_sum: day(() => 0), precipitation_probability_max: day(() => 10) },
    },
    at * 1000,
  );
}
const blend = (temp: (h: number) => number | null, at = now, ground = 100) => ({ ...forecast(temp, { at }), ground });

function agrees(m: Forecast) {
  const today = m.daily.time.findLastIndex((t) => t <= m.fetchedAt / 1000);
  m.daily.time.forEach((from, k) => {
    if (k < today) return;
    const temps = m.hourly.time.flatMap((t, i) => (t >= from && t < from + DAY && m.hourly.temp[i] != null ? [m.hourly.temp[i]!] : []));
    expect(Math.min(...temps)).toBeGreaterThanOrEqual(m.daily.tMin[k]! - 1e-9);
    expect(Math.max(...temps)).toBeLessThanOrEqual(m.daily.tMax[k]! + 1e-9);
    if (k > today) expect([Math.min(...temps), Math.max(...temps)]).toEqual([m.daily.tMin[k], m.daily.tMax[k]]);
  });
  m.hourly.temp.forEach((t, i) => t != null && m.hourly.dewPoint[i] != null && expect(m.hourly.dewPoint[i]!).toBeLessThanOrEqual(t + 1e-9));
}

describe("the National Blend in Canada's temperatures", () => {
  it("reaches as far as the Blend's map does, and fades at its edge", () => {
    for (const [lat, lon] of [[43.65, -79.38], [45.5, -73.57], [49.28, -123.12], [51.05, -114.07], [53.55, -113.49], [49.9, -97.14], [46.81, -71.21]] as const) expect(blendShare(lat, lon)).toBe(1);
    // Halifax and Charlottetown lie just inside; Sydney, Gander, St. John's, Yellowknife and Whitehorse outside.
    expect(blendShare(44.65, -63.58)).toBeGreaterThan(0.5);
    expect(blendShare(46.24, -63.13)).toBeGreaterThan(0.5);
    for (const [lat, lon] of [[46.14, -60.19], [48.95, -54.61], [47.56, -52.71], [62.45, -114.37], [60.72, -135.06]] as const) {
      expect(blendShare(lat, lon)).toBe(0);
      expect(canadaMixed(lat, lon)).toBe(false);
    }
    expect(canadaMixed(43.65, -79.38)).toBe(true);
    expect(canadaMixed(25.7, -100.3)).toBe(false); // Monterrey: on the map, but not tested
    expect(canadaMixed(48.86, 2.35)).toBe(false);
    // No step from one kilometer to the next.
    for (let lon = -66; lon < -60; lon += 0.013) expect(Math.abs(blendShare(45.5, lon) - blendShare(45.5, lon + 0.013))).toBeLessThan(0.03);
  });

  it("makes highs and lows with the US weights", () => {
    const m = mixCanada(forecast(wave(14, 26)), blend(wave(12, 24)), 1);
    agrees(m);
    // Tomorrow: 0.776 of the Blend's high, 0.223 of the best match's and 1.706 °F; the low 1.02 of the Blend's less 2.567.
    expect(f(m.daily.tMax[1]!)).toBeCloseTo(0.776 * f(24) + 0.223 * f(26) + 1.706, 5);
    expect(f(m.daily.tMin[1]!)).toBeCloseTo(1.02 * f(12) - 2.567, 5);
    // Today's high, some eight hours off: the weights for today.
    expect(f(m.daily.tMax[0]!)).toBeCloseTo(0.755 * f(24) + 0.249 * f(26) + 1.161, 5);
    expect(m.blended).toBe(true);
    expect(m.mixed).toBeUndefined();
  });

  it("leaves now, the hours that are over and this morning's low as they were", () => {
    const base = forecast(wave(14, 26));
    const m = mixCanada(base, blend(wave(8, 20)), 1);
    expect(m.current).toEqual(base.current);
    base.hourly.time.forEach((t, i) => t < now && expect(m.hourly.temp[i]).toBe(base.hourly.temp[i]));
    expect(m.daily.tMin[0]).toBeCloseTo(base.daily.tMin[0]!, 9);
    // No leap from this hour to the next.
    m.hourly.temp.forEach((t, i) => i && expect(Math.abs(t! - m.hourly.temp[i - 1]!)).toBeLessThan(4));
  });

  it("changes nothing but temperatures, and what follows from them", () => {
    const base = forecast(wave(14, 26));
    const m = mixCanada(base, blend(wave(12, 24)), 1);
    for (const key of ["precip", "precipProb", "snowfall", "code", "wind10", "gust10", "cloud"] as const) expect(m.hourly[key]).toEqual(base.hourly[key]);
    for (const key of ["code", "precipSum", "precipProbMax", "windMax", "gustMax"] as const) expect(m.daily[key]).toEqual(base.daily[key]);
    // What it feels like moves along.
    m.hourly.feelsLike.forEach((v, i) => expect(v! - m.hourly.temp[i]!).toBeCloseTo(base.hourly.feelsLike[i]! - base.hourly.temp[i]!, 9));
  });

  it("does half of it halfway through the fade, and nothing without a whole Blend", () => {
    const base = forecast(wave(14, 26));
    const [half, all] = [0.5, 1].map((s) => mixCanada(base, blend(wave(12, 24)), s)) as [Forecast, Forecast];
    agrees(half);
    expect(half.hourly.temp[40]! - base.hourly.temp[40]!).toBeCloseTo((all.hourly.temp[40]! - base.hourly.temp[40]!) / 2, 9);
    expect(mixCanada(base, blend(wave(12, 24)), 0)).toBe(base);
    expect(mixCanada(base, blend((h) => (h > 20 ? null : 12)), 1)).toBe(base);
  });

  it("never turns the best match's rain to ice", () => {
    const m = mixCanada(forecast(wave(0.6, 6), { code: () => 61 }), blend(wave(-4, 3)), 1);
    agrees(m);
    m.hourly.temp.forEach((t) => expect(t!).toBeGreaterThan(0));
    // A dry night may freeze.
    expect(Math.min(...mixCanada(forecast(wave(0.6, 6)), blend(wave(-4, 3)), 1).daily.tMin.map((v) => v!))).toBeLessThan(-2);
  });

  it("keeps snow and freezing rain at temperatures they go with", () => {
    for (const milder of [3, 6]) {
      const snow = mixCanada(forecast(wave(-2.8, 0), { code: () => 73 }), blend(wave(-2.8 + milder, milder)), 1);
      agrees(snow);
      expect(Math.max(...snow.hourly.temp.map((v) => v!))).toBeLessThanOrEqual(3 + 1e-9);
      expect(Math.max(...snow.daily.tMax.map((v) => v!))).toBeLessThanOrEqual(3 + 1e-9);
      const ice = mixCanada(forecast(wave(-2.8, 0), { code: () => 66 }), blend(wave(-2.8 + milder, milder)), 1);
      agrees(ice);
      expect(f(Math.max(...ice.hourly.temp.map((v) => v!)))).toBeLessThan(33.05);
    }
    // Where the best match has snow at 4 °C already, it isn't moved further, but may get colder.
    const warm = forecast(wave(3.5, 5), { code: () => 71 });
    mixCanada(warm, blend(wave(8, 12)), 1).hourly.temp.forEach((t, i) => expect(t!).toBeLessThanOrEqual(warm.hourly.temp[i]! + 1e-9));
    // An hour whose snow only begins at its end is held too: the page shows it there.
    const later = mixCanada(forecast(wave(-1, 0), { code: (h) => (h === 60 ? 73 : 1) }), blend(wave(6, 9)), 1);
    expect(later.hourly.temp[59]!).toBeLessThanOrEqual(3 + 1e-9);
    agrees(later);
  });

  it("says how soon skin freezes by the colder of the two forecasts", () => {
    const base = forecast(wave(-31, -22));
    base.hourly.wind10 = base.hourly.wind10.map(() => 5);
    const m = mixCanada(base, blend(wave(-27, -18)), 1);
    expect(m.daily.tMin[1]!).toBeGreaterThan(base.daily.tMin[1]! + 1);
    expect(frostbiteSpell(m, now * 1000)).toEqual(frostbiteSpell(base, now * 1000));
    expect(frostbiteSpell(m, now * 1000)).not.toBeNull();
    // A colder Blend makes it sooner, never later.
    const colder = frostbiteSpell(mixCanada(base, blend(wave(-37, -28)), 1), now * 1000)!;
    expect(colder.worst).toBeLessThanOrEqual(frostbiteSpell(base, now * 1000)!.worst);
  });

  it("leaves open water alone, but not a town on the shore", () => {
    const at = (elevation: number) => ({ ...forecast(wave(5, 6)), elevation });
    const sea = { ...blend(wave(5, 6)), ground: 0 };
    for (const height of [0, 74, 183]) expect(mixCanada(at(height), sea, 1).blended).toBeUndefined(); // the ocean, Lakes Ontario and Superior
    expect(mixCanada(at(18), sea, 1).blended).toBe(true); // Halifax
  });

  it("holds together for whatever comes", () => {
    let seed = 7;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let n = 0; n < 200; n++) {
      const [lo, d1, off] = [r() * 50 - 30, 3 + r() * 14, r() * 10 - 5];
      const noise = Array.from({ length: 400 }, () => r() * 3 - 1.5);
      const at = start + r() * 23.9 * HOUR;
      agrees(mixCanada(forecast((h) => wave(lo, lo + d1)(h) + noise[h]!, { at, code: () => [61, 73, 66, 3, 3, 95][Math.floor(r() * 6)]! }), blend((h) => wave(lo + off, lo + off + d1)(h) + noise[h + 200]!, at, r() * 400), r()));
    }
  });
});
