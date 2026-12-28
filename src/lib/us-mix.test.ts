import { describe, expect, it } from "vitest";
import { parseForecast, type Forecast } from "./api/open-meteo";
import { isStorm } from "./day-chance";
import { translator } from "./i18n/core";
import { mixUs, valleyCold } from "./us-mix";
import { quietHeading } from "./weather/sentences";
import { UNIT_PRESETS } from "./weather/units";

const HOUR = 3600;
const DAY = 24 * HOUR;
const start = Date.parse("2026-06-10T05:00:00Z") / 1000; // midnight in Chicago
const f = (c: number) => c * 1.8 + 32;

interface Shape {
  temp?: (h: number) => number | null;
  wind?: (h: number) => number;
  chance?: (h: number) => number;
  mm?: (h: number) => number;
  code?: (h: number) => number;
  days?: number;
  now?: number;
  dayCode?: number;
}
/** From midnight on; each day a cosine from `lo` at 5 AM to `hi` at 5 PM unless told otherwise. */
const wave = (lo: number, hi: number) => (h: number) => lo + ((hi - lo) * (1 - Math.cos((((h % 24) - 5) / 24) * 2 * Math.PI))) / 2;
function forecast({ temp = wave(14, 30), wind = () => 4, chance = () => 0, mm = () => 0, code = () => 1, days = 7, now = start + 9.4 * HOUR, dayCode = 1 }: Shape = {}): Forecast {
  const hours = Array.from({ length: days * 24 }, (_, i) => i);
  const time = hours.map((i) => start + i * HOUR);
  const all = (v: number) => Array<number>(days).fill(v);
  return parseForecast(
    {
      latitude: 35.2, longitude: -97.4, elevation: 300, timezone: "America/Chicago", utc_offset_seconds: -18000,
      current: { time: now, temperature_2m: temp(Math.floor((now - start) / HOUR)) ?? 20, wind_speed_10m: 4, wind_gusts_10m: 6, precipitation: 0, weather_code: 1 },
      hourly: { time, temperature_2m: hours.map(temp), dew_point_2m: hours.map(() => 10), apparent_temperature: hours.map(temp), wind_speed_10m: hours.map(wind), wind_gusts_10m: hours.map((h) => wind(h) * 1.5), precipitation_probability: hours.map(chance), precipitation: hours.map(mm), weather_code: hours.map(code), cloud_cover: hours.map(() => 30), is_day: hours.map(() => 1) },
      daily: { time: Array.from({ length: days }, (_, i) => start + i * DAY), temperature_2m_max: all(30), temperature_2m_min: all(14), weather_code: all(dayCode), wind_speed_10m_max: all(4), wind_gusts_10m_max: all(6), precipitation_sum: all(0), precipitation_probability_max: all(0) },
    },
    now * 1000,
  );
}

/** Nothing on the page may contradict anything else on it. */
function agrees(m: Forecast, where = "") {
  const now = m.fetchedAt / 1000;
  const today = m.daily.time.findLastIndex((t) => t <= now);
  m.daily.time.forEach((from, k) => {
    if (k < today) return;
    const to = m.daily.time[k + 1] ?? from + DAY;
    const at = m.hourly.time.flatMap((t, i) => (t >= from && t < to ? [i] : []));
    const temps = [...at.map((i) => m.hourly.temp[i]), ...(k === today ? [m.current.temp] : [])].filter((v): v is number => v != null);
    const near = (a: number, b: number) => expect(Math.abs(a - b), `${where} day ${k}`).toBeLessThan(1e-9);
    if (temps.length < 24) return;
    // Every hour and now lie within the day's low and high. They're reached exactly, unless that is within three hours.
    expect(Math.min(...temps), `${where} day ${k}`).toBeGreaterThanOrEqual(m.daily.tMin[k]! - 1e-9);
    expect(Math.max(...temps), `${where} day ${k}`).toBeLessThanOrEqual(m.daily.tMax[k]! + 1e-9);
    if (from >= now + 3 * HOUR) {
      near(Math.min(...temps), m.daily.tMin[k]!);
      near(Math.max(...temps), m.daily.tMax[k]!);
    }
    expect(Math.max(...at.map((i) => m.hourly.gust10[i]!))).toBeLessThanOrEqual(m.daily.gustMax[k]! + 1e-9);
    expect(Math.max(...at.map((i) => m.hourly.wind10[i]!))).toBeLessThanOrEqual(m.daily.windMax[k]! + 1e-9);
    const p = m.daily.precipProbMax[k]!;
    if (p < 20 && !isStorm(m.daily.code[k])) expect(m.daily.code[k], `${where} day ${k}: rain at ${p}%`).toBeLessThan(51);
    if (p >= 60) expect(m.daily.code[k], `${where} day ${k}: sun at ${p}%`).toBeGreaterThanOrEqual(51);
  });
  m.hourly.time.forEach((_, i) => {
    const [p, code] = [m.hourly.precipProb[i], m.hourly.code[i]];
    if (p == null || code == null) return;
    if (p < 20 && !isStorm(code)) expect(code, `${where} hour ${i}: rain at ${p}%`).toBeLessThan(51);
    if (p >= 60) expect(code, `${where} hour ${i}: sun at ${p}%`).toBeGreaterThanOrEqual(51);
    expect(m.hourly.gust10[i]!).toBeGreaterThanOrEqual(m.hourly.wind10[i]! - 1e-9);
  });
}

describe("the National Blend mixed into the best match", () => {
  it("makes highs, lows and wind as they were fitted, in °F and mph", () => {
    const m = mixUs(forecast(), forecast({ temp: wave(12, 28), wind: () => 3 }));
    expect(m.mixed).toBe(true);
    expect(f(m.daily.tMax[1]!)).toBeCloseTo(0.776 * f(28) + 0.223 * f(30) + 1.706, 6);
    expect(f(m.daily.tMin[1]!)).toBeCloseTo(1.02 * f(12) - 2.567, 6);
    expect(f(m.daily.tMax[2]!)).toBeCloseTo(0.844 * f(28) + 0.156 * f(30) + 1.715, 6);
    expect(f(m.daily.tMin[5]!)).toBeCloseTo(1.03 * f(12) - 3.441, 6);
    expect(m.daily.windMax[1]! / 0.44704).toBeCloseTo(0.657 * (3 / 0.44704) + 0.37 * (4 / 0.44704) + 2.647, 6);
    agrees(m);
  });

  it("bends the hours only near the day's top and bottom, and starts half and half", () => {
    const now = start + 9 * HOUR;
    const m = mixUs(forecast({ now, temp: () => 20 }), forecast({ now, temp: (h) => (h % 24 === 17 ? 26 : h % 24 === 5 ? 14 : 18) }));
    expect(m.current.temp).toBeCloseTo(19);
    expect(m.hourly.temp[9]).toBeCloseTo(19);
    expect(m.hourly.temp[24 + 11]).toBeCloseTo(18); // the Blend's own
    expect(m.hourly.temp[24 + 17]).toBeCloseTo(m.daily.tMax[1]!);
    // The hour before the top goes along with it, a little.
    expect(m.hourly.temp[24 + 16]! - 18).toBeCloseTo(((m.daily.tMax[1]! - 26) * 2) / 3);
  });

  it("the temperature now isn't bent towards the day's low when they meet", () => {
    const now = start + 5.5 * HOUR; // the coldest hour
    const m = mixUs(forecast({ now }), forecast({ now }));
    expect(Math.abs(m.current.temp! - 14)).toBeLessThan(0.3);
    expect(f(m.daily.tMin[0]!)).toBeCloseTo((0.576 + 0.45) * f(14) - 2.25, 1); // the day's own figure is a low's all the same
    expect(f(m.daily.tMin[1]!)).toBeCloseTo(1.02 * f(14) - 2.567, 6);
    agrees(m);
  });

  it("an evening colder than the morning is today's low", () => {
    const cold = (h: number) => 10 - h / 3;
    const m = mixUs(forecast({ temp: cold, now: start + 20.7 * HOUR }), forecast({ temp: cold, now: start + 20.7 * HOUR }));
    expect(m.daily.tMin[0]!).toBeLessThanOrEqual(m.hourly.temp[23]!);
    expect(m.daily.tMin[0]!).toBeLessThanOrEqual(m.current.temp!);
    agrees(m);
  });

  it("no rain icon at 10%, no sun at 70%", () => {
    const wetCodes = mixUs(forecast(), forecast({ code: () => 61, dayCode: 61, chance: () => 1 }));
    expect(wetCodes.hourly.code[30]).toBe(1);
    expect(wetCodes.daily.code[2]).toBe(1);
    const sunny = mixUs(forecast(), forecast({ code: () => 0, dayCode: 0, chance: () => 70, mm: () => 1.5 }));
    expect(sunny.hourly.code[30]).toBe(63);
    expect(sunny.daily.code[2]).toBe(63);
    agrees(wetCodes);
    // Thunder keeps its name: at 1%, for that hour and its day alone.
    const storm = mixUs(forecast(), forecast({ code: (h) => (h === 48 + 16 ? 95 : 2), dayCode: 2, chance: () => 1 }));
    expect([storm.hourly.code[48 + 16], storm.hourly.code[48 + 17], storm.daily.code[2], storm.daily.code[3]]).toEqual([95, 2, 95, 2]);
    agrees(sunny);
  });

  it("the next hours don't deny the rain their 15 minutes show", () => {
    // 9:24 AM; the best match has rain from 9:45 AM to noon, the Blend some chance and none of it.
    const at = Array.from({ length: 12 }, (_, i) => start + (9.5 + i / 4) * HOUR);
    const rain = (t: number) => (t > start + 9.75 * HOUR && t <= start + 12 * HOUR ? 0.5 : 0);
    const base = { ...forecast({ mm: (h) => (h === 11 || h === 12 ? 2 : h === 10 ? 0.5 : 0), code: (h) => (h >= 10 && h <= 12 ? 63 : 1) }), minutely15: { time: at, precip: at.map(rain) } };
    const m = mixUs(base, forecast({ chance: (h) => (h === 11 || h === 12 ? 30 : 0), code: () => 2, dayCode: 2 }));
    expect([10, 11, 12, 13].map((h) => [m.hourly.precip[h], m.hourly.code[h]])).toEqual([[0, 2], [2, 63], [2, 63], [0, 2]]);
    expect(m.daily.precipSum[0]).toBe(4);
    expect(m.daily.code.slice(0, 2)).toEqual([63, 2]);
    agrees(m);
    // Its thunder stays in them, for the day too.
    const storm = mixUs(base, forecast({ chance: (h) => (h === 11 || h === 12 ? 70 : 0), code: (h) => (h === 11 || h === 12 ? 95 : 2), dayCode: 95 }));
    expect([storm.hourly.code[11], storm.hourly.code[12], storm.daily.code[0]]).toEqual([95, 95, 95]);
    // Ten hours of rain at 18% and one of snow: a day of rain.
    const small = mixUs(forecast(), forecast({ chance: (h) => (h > 26 && h < 38 ? 18 : 0), mm: () => 0.2, code: (h) => (h > 26 && h < 37 ? 61 : h === 37 ? 73 : 2), dayCode: 73 }));
    expect(small.daily.precipProbMax[1]).toBeGreaterThanOrEqual(20);
    expect([small.hourly.code[30], small.daily.code[1]]).toEqual([1, 61]);
    // Where the Blend sees hardly a chance it's right far more often: dry, and no rain icon.
    const dry = mixUs(base, forecast({ chance: () => 10, code: () => 2, dayCode: 2 }));
    expect([dry.hourly.precip[11], dry.hourly.code[11]]).toEqual([0, 2]);
    agrees(dry);
  });

  it("a Blend that's late, broken or short leaves everything as it was", () => {
    const base = forecast();
    expect(mixUs(base, forecast({ temp: () => null }))).toBe(base);
    expect(mixUs(base, forecast({ days: 1 }))).toBe(base);
    const old = forecast();
    old.hourly.time = old.hourly.time.map((t) => t - 6 * DAY);
    expect(mixUs(base, old)).toBe(base);
  });

  it("humidity goes with the temperature and the dew point", () => {
    const m = mixUs(forecast({ temp: wave(10, 26) }), forecast({ temp: wave(16, 34) }));
    const i = 15; // 3 PM
    const vapour = (x: number) => Math.exp((17.625 * x) / (243.04 + x));
    expect(m.hourly.rh[i]).toBeCloseTo((100 * vapour(m.hourly.dewPoint[i]!)) / vapour(m.hourly.temp[i]!), -0.5);
    expect(m.hourly.rh.every((v) => v == null || (v > 0 && v <= 100))).toBe(true);
  });

  it("the wind higher up is never less than at the ground", () => {
    const base = forecast({ wind: () => 2 });
    base.hourly.wind80 = base.hourly.time.map(() => 3);
    const m = mixUs(base, forecast({ wind: () => 9 }));
    m.hourly.wind80.forEach((v, i) => expect(v!).toBeGreaterThanOrEqual(m.hourly.wind10[i]!));
  });

  it("a strong gust today isn't taken back, but it's the mix's from tomorrow on", () => {
    const mph = 0.44704;
    // `forecast` makes gusts half as strong again as the wind: 63 and 45 mph.
    const m = mixUs(forecast({ wind: () => 42 * mph }), forecast({ wind: () => 30 * mph }));
    expect(m.daily.gustMax[0]! / mph).toBeCloseTo(63, 5);
    expect(m.daily.gustMax[1]! / mph).toBeCloseTo(0.802 * 45 + 0.462 * 63 - 2.506, 1);
    agrees(m);
  });

  it("what is added to a high fades in the cold, up to two days ahead", () => {
    const high = (n: number, b: number, day: number) => {
      const c = (x: number) => (x - 32) / 1.8;
      return f(mixUs(forecast({ temp: wave(c(b - 15), c(b)) }), forecast({ temp: wave(c(n - 15), c(n)) })).daily.tMax[day]!);
    };
    const raw = 0.776 * 19 + 0.223 * 19;
    expect(high(19, 19, 1)).toBeCloseTo(raw + (1.706 * raw) / 38, 5);
    expect(high(60, 60, 1)).toBeCloseTo(0.999 * 60 + 1.706, 5);
    expect(high(-5, -5, 1)).toBeLessThan(-4.9);
    expect(high(19, 19, 3)).toBeCloseTo(0.996 * 19 + 2.103, 5);
  });

  it("snow is seven parts the Blend's and three the best match's", () => {
    const base = forecast({ temp: wave(-9, -4) });
    const nbm = forecast({ temp: wave(-9, -4) });
    base.hourly.snowfall = base.hourly.snowfall.map(() => 1);
    nbm.hourly.snowfall = nbm.hourly.snowfall.map(() => 2);
    expect(mixUs(base, nbm).hourly.snowfall[30]).toBeCloseTo(1.7, 9);
  });

  it("days past its reach stay the best match's", () => {
    const base = forecast();
    const m = mixUs(base, forecast({ temp: wave(12, 28), days: 3 }));
    expect(m.daily.tMax[2]).not.toBe(base.daily.tMax[2]);
    expect(m.daily.tMax[4]).toBe(base.daily.tMax[4]);
    expect(m.hourly.temp[100]).toBe(base.hourly.temp[100]);
  });

  it("agrees with itself in a few hundred odd forecasts", () => {
    let s = 7;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let n = 0; n < 300; n++) {
      const walk = (from: number, step: number, lo: number, hi: number) => {
        let v = from;
        const out = Array.from({ length: 7 * 24 }, () => (v = Math.min(hi, Math.max(lo, v + (r() - 0.5) * step))));
        return (h: number) => out[h]!;
      };
      const now = start + Math.floor(r() * 24 * 60) * 60;
      const codes = [0, 1, 2, 3, 45, 61, 73, 95];
      const one = (): Shape => {
        const chance = walk(r() * 60, 40, 0, 100);
        return { now, temp: walk(r() * 30 - 5, 5, -40, 45), wind: walk(4, 3, 0, 30), chance: (h) => Math.round(chance(h)), mm: () => (r() < 0.2 ? r() * 5 : 0), code: () => codes[Math.floor(r() * codes.length)]!, dayCode: codes[Math.floor(r() * codes.length)]! };
      };
      agrees(mixUs(forecast(one()), forecast(one())), `odd ${n}:`);
      agrees(mixUs(forecast(one()), { ...forecast(one()), ground: 300 + (r() - 0.5) * 2000 }, undefined, r()), `odd in the mountains ${n}:`);
    }
  });
});

describe("a place higher or lower than the forecast's grid", () => {
  const LAPSE = 0.0065;
  const at = (elevation: number, o: Shape = {}) => ({ ...forecast({ temp: wave(4, 20), ...o }), elevation });
  /** As Open-Meteo would have moved it. */
  const movedBy = (c: number) => forecast({ temp: (h) => wave(4, 20)(h) + c });
  const fahrenheit = (m: Forecast, k: number) => [m.daily.tMax[k]!, m.daily.tMin[k]!].map((c) => c * 1.8 + 32);

  it("gets its highs moved as before, and its lows left alone", () => {
    const base = at(1000);
    const own = forecast({ temp: wave(4, 20) });
    for (const ground of [1300, 700]) {
      const shift = LAPSE * (ground - 1000);
      const now = mixUs(base, { ...own, ground });
      const before = mixUs(base, movedBy(shift));
      const level = mixUs(base, own);
      for (const k of [2, 3, 5]) {
        expect(fahrenheit(now, k)[0]).toBeCloseTo(fahrenheit(before, k)[0]!, 6);
        expect(fahrenheit(now, k)[1]).toBeCloseTo(fahrenheit(level, k)[1]!, 6);
        expect(Math.abs(fahrenheit(now, k)[1]! - fahrenheit(before, k)[1]!)).toBeCloseTo(Math.abs(shift) * 1.8 * 1.02, 0);
      }
      agrees(now, `ground ${ground}`);
    }
  });

  it("changes nothing on the grid's own height", () => {
    const [base, own] = [at(1000), forecast({ temp: wave(3, 21), wind: () => 5 })];
    expect(mixUs(base, { ...own, ground: 1000 })).toEqual(mixUs(base, own));
  });

  it("has no step at midnight", () => {
    // Each day two degrees colder: evening and morning belong to different lows.
    const temp = (h: number) => wave(4, 20)(h) - h / 12;
    for (const ground of [1400, 600]) {
      const own = forecast({ temp });
      const [m, level] = [mixUs(at(1000, { temp }), { ...own, ground }, undefined, 1), mixUs(at(1000, { temp }), own)];
      m.hourly.time.forEach((t, i) => {
        if (i < 24 || i > 24 * 6 || !m.daily.time.includes(t)) return;
        const step = (f: Forecast) => f.hourly.temp[i]! - f.hourly.temp[i - 1]!;
        expect(Math.abs(step(m) - step(level)), `midnight ${i}`).toBeLessThan(0.5);
      });
      agrees(m, `ground ${ground}`);
    }
  });
});

describe("a valley at night", () => {
  const hours = Array.from({ length: 72 }, (_, i) => start + (i - 24) * HOUR);
  const cold = (deep: number, ahead: number, chance: (i: number) => number, mph: number) => valleyCold(deep, ahead, start, hours, hours.map((_, i) => chance(i)), hours.map(() => mph * 0.44704)) * 1.8;

  it("is colder the deeper it lies, on dry and calm nights only", () => {
    expect(cold(1, 1, () => 0, 2)).toBeCloseTo(1.75, 6);
    expect(cold(1, 2, () => 0, 3)).toBeCloseTo(1.75, 6);
    expect(cold(1, 3, () => 0, 2)).toBeCloseTo(1.5, 6);
    expect(cold(0.5, 1, () => 0, 6)).toBeCloseTo(1.75 / 4, 6);
    expect(cold(1, 1, () => 20, 2)).toBeCloseTo(1.75 / 2, 6);
    for (const none of [cold(0, 1, () => 0, 2), cold(1, 1, () => 40, 2), cold(1, 1, () => 0, 9)]) expect(none).toBeCloseTo(0, 9);
  });

  it("takes hourly chances for less than their sum and more than the largest", () => {
    const hourly = cold(1, 1, (i) => [5, 6, 5, 6, 5, 6][i % 6]!, 2);
    expect(hourly).toBeLessThan(cold(1, 1, () => 6, 2));
    expect(hourly).toBeGreaterThan(cold(1, 1, () => 29, 2));
  });

  it("lowers the day's low and the hours around it, and nothing else", () => {
    const calm = () => 0.8;
    const base = forecast({ temp: wave(4, 20), wind: calm });
    const own = { ...base, ground: base.elevation };
    const [m, flat] = [mixUs(base, own, undefined, 1), mixUs(base, own)];
    expect(m.deep).toBe(1);
    for (const k of [1, 2, 3, 5]) {
      expect((flat.daily.tMin[k]! - m.daily.tMin[k]!) * 1.8).toBeCloseTo(k < 3 ? 1.75 : 1.5, 6);
      expect(m.daily.tMax[k]).toBeCloseTo(flat.daily.tMax[k]!, 9);
      const noon = m.hourly.time.indexOf(m.daily.time[k]! + 14 * HOUR);
      expect(m.hourly.temp[noon]).toBeCloseTo(flat.hourly.temp[noon]!, 9);
      expect(Math.min(...m.hourly.temp.slice(k * 24, k * 24 + 24).map((v) => v!))).toBeCloseTo(m.daily.tMin[k]!, 9);
    }
    agrees(m);
    // Temperatures that were moved to the place's height: nothing was measured on those.
    expect(mixUs(base, { ...own, ground: undefined }, undefined, 1)).toEqual(flat);
  });
});

describe("hours that are equally warm", () => {
  /** What the heading says at every third second of ten minutes, for the same two forecasts. */
  const said = (temp: (h: number) => number, from: number, shape: Partial<Shape> = {}) => {
    const all = new Set<string>();
    for (let s = 0; s < 600; s += 3) {
      const now = start + from * HOUR + s;
      const m = mixUs(forecast({ temp, now, ...shape }), forecast({ temp, now, ...shape }), now)!;
      all.add(quietHeading(m, { t: translator("en"), units: { ...UNIT_PRESETS.imperial }, now: now * 1000 }) ?? "none");
    }
    return [...all];
  };
  const plateau = (h: number) => (h % 24 >= 12 && h % 24 <= 17 ? 24.2 : 12.3 + ((h % 24) % 7) / 10);
  it("the day's high belongs to the same hour at every opening: rounding took another one every few seconds", () => {
    for (const from of [6.4, 9.4]) {
      const words = said(plateau, from);
      expect(words).toHaveLength(1);
      expect(words[0]).toMatch(/ by (noon|12 PM)\b/);
    }
  });
  it("a day that's as warm all through, or falls below freezing late, says the same every time", () => {
    expect(said(() => 1.5, 5.2)).toHaveLength(1);
    expect(said((h) => (h % 24 > 15 && h % 24 <= 22 ? -1.5 : 1.5), 5.2)).toHaveLength(1);
    // Rain that turns to freezing rain, as on the day that was made up for the heading.
    expect(said((h) => (h % 24 > 15 && h % 24 <= 22 ? -1.5 : 1.5), 5.2, { chance: (h) => (h % 24 > 9 && h % 24 <= 22 ? 90 : 0), mm: (h) => (h % 24 > 9 && h % 24 <= 22 ? 2 : 0), code: (h) => (h % 24 > 15 && h % 24 <= 22 ? 66 : h % 24 > 9 ? 63 : 1) })).toHaveLength(1);
  });
});
