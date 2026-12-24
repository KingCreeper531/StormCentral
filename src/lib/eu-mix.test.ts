import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseForecast, type Forecast } from "./api/open-meteo";
import { baseShare, europe, EUROPE_MODELS, mixEurope, parseEurope } from "./eu-mix";
import { loadForecast } from "./forecast-load";

const HOUR = 3600;
const DAY = 24 * HOUR;
const start = Date.parse("2026-06-09T22:00:00Z") / 1000; // midnight in Berlin
const wave = (lo: number, hi: number) => (h: number) => lo + ((hi - lo) * (1 - Math.cos((((h % 24) - 4) / 24) * 2 * Math.PI))) / 2;

function body(temp: (h: number) => number, { now = start + HOUR / 2, days = 10, elevation = 100, from = start } = {}) {
  const hours = Array.from({ length: days * 24 }, (_, i) => i);
  const all = <T,>(v: T) => hours.map(() => v);
  return {
    latitude: 52.5, longitude: 13.4, elevation, timezone: "Europe/Berlin", utc_offset_seconds: 7200,
    current: { time: now, temperature_2m: temp(0), apparent_temperature: temp(0) - 1, relative_humidity_2m: 60, wind_speed_10m: 4, weather_code: 61 },
    hourly: { time: hours.map((h) => from + h * HOUR), temperature_2m: hours.map(temp), dew_point_2m: hours.map((h) => temp(h) - 5), apparent_temperature: hours.map((h) => temp(h) - 1), relative_humidity_2m: all(60), wind_speed_10m: all(4), wind_gusts_10m: all(null), precipitation_probability: all(10), precipitation: all(0.4), weather_code: all(61), cloud_cover: all(90) },
    daily: { time: Array.from({ length: days }, (_, d) => from + d * DAY), temperature_2m_max: Array(days).fill(30), temperature_2m_min: Array(days).fill(14), weather_code: Array(days).fill(61), precipitation_sum: Array(days).fill(9.6), precipitation_probability_max: Array(days).fill(10) },
  };
}
const base = (o: Parameters<typeof body>[1] = {}, t = wave(14, 30)) => parseForecast(body(t, o), (o.now ?? start + HOUR / 2) * 1000);
const answer = (temps: ((h: number) => number | null)[], from = start) => {
  const hours = Array.from({ length: 240 }, (_, i) => i);
  return { hourly: { time: hours.map((h) => from + h * HOUR), ...Object.fromEntries(temps.map((f, k) => [`temperature_2m_${EUROPE_MODELS[k]}`, hours.map(f)])) } };
};
const same = (t: (h: number) => number) => parseEurope(answer([t, t, t]))!;

describe("the mix for Europe", () => {
  it("makes highs and lows as they were fitted", () => {
    const m = mixEurope(base(), same(wave(12, 28)));
    expect(m.mixed).toBe("europe");
    expect(m.daily.tMax[1]).toBeCloseTo(0.747 * 28 + 0.253 * 30 + 0.447, 6);
    expect(m.daily.tMin[1]).toBeCloseTo(0.721 * 12 + 0.279 * 14 - 0.863, 6);
    expect(m.daily.tMax[5]).toBeCloseTo(0.942 * 28 + 0.058 * 30 + 0.707, 6);
    expect(m.daily.tMin[9]).toBeCloseTo(0.742 * 12 + 0.258 * 14 - 0.734, 6);
  });

  it("weighs the three models by the days ahead", () => {
    const m = mixEurope(base(), parseEurope(answer([() => 10, () => 20, () => 30]))!);
    // A day and a half on: 0.65 ICON, 0.2 AIFS, 0.15 IFS, a fifth best match.
    const at = 24 + 9;
    expect(m.hourly.temp[at]).toBeCloseTo(0.8 * (6.5 + 4 + 4.5) + 0.2 * wave(14, 30)(at), 0);
  });

  it("a day's low and high are the lowest and highest of its hours", () => {
    for (const now of [0.5, 5.2, 11.4, 15.9, 21.7]) {
      const m = mixEurope(base({ now: start + now * HOUR }), parseEurope(answer([wave(9, 24), wave(13, 27), wave(11, 33)]))!);
      m.daily.time.forEach((from, d) => {
        const t = m.hourly.temp.slice(d * 24, d * 24 + 24) as number[];
        expect(Math.min(...t)).toBeGreaterThanOrEqual(m.daily.tMin[d]! - 1e-9);
        expect(Math.max(...t)).toBeLessThanOrEqual(m.daily.tMax[d]! + 1e-9);
        if (from < start + now * HOUR + 3 * HOUR) return;
        expect(Math.min(...t)).toBeCloseTo(m.daily.tMin[d]!, 6);
        expect(Math.max(...t)).toBeCloseTo(m.daily.tMax[d]!, 6);
      });
      m.hourly.dewPoint.forEach((v, i) => expect(v!).toBeLessThanOrEqual(m.hourly.temp[i]! + 1e-9));
    }
  });

  it("leaves the temperature now, and rain, wind, sky and icons, as the best match has them", () => {
    const b = base({ now: start });
    const m = mixEurope(b, same(wave(4, 20)));
    expect(m.current.temp).toBeCloseTo(b.current.temp!, 6);
    for (const key of ["precip", "precipProb", "code", "wind10", "gust10", "cloud"] as const) expect(m.hourly[key]).toEqual(b.hourly[key]);
    for (const key of ["code", "precipSum", "precipProbMax", "windMax", "gustMax"] as const) expect(m.daily[key]).toEqual(b.daily[key]);
    expect(m.current.code).toBe(61);
  });

  it("high up, the first days' highs go back to the best match's", () => {
    const m = mixEurope(base({ elevation: 1800 }), same(wave(14, 24)));
    const low = mixEurope(base({ elevation: 300 }), same(wave(14, 24)));
    expect(m.daily.tMax[1]).toBeCloseTo(30, 6);
    expect(low.daily.tMax[1]).toBeCloseTo(0.747 * 24 + 0.253 * 30 + 0.447, 6);
    expect(m.daily.tMax[4]).toBeCloseTo(low.daily.tMax[4]!, 6);
  });

  it("never hides a day of 40 degrees, and takes heat over without a jump", () => {
    const high = (best: number, others: number) => mixEurope(base({}, wave(22, best)), same(wave(22, others))).daily.tMax[1]!;
    expect(high(40.5, 36)).toBeCloseTo(40.5, 6);
    expect(high(40.5, 43)).toBeGreaterThan(42);
    expect(high(35.9, 33)).toBeCloseTo(0.747 * 33 + 0.253 * 35.9 + 0.447, 6);
    for (let t = 34; t < 41; t += 0.1) expect(high(t + 0.1, 33) - high(t, 33)).toBeLessThan(0.35);
  });

  it("does without one model, and stays out with one alone or none", () => {
    const none = () => null;
    const m = mixEurope(base(), parseEurope(answer([none, wave(12, 28), wave(12, 28)]))!);
    expect(m.daily.tMax[1]).toBeCloseTo(0.747 * 28 + 0.253 * 30 + 0.447, 6);
    expect(parseEurope(answer([wave(1, 2), none, none]))).toBeNull();
    expect(parseEurope({ error: true })).toBeNull();
    const b = base();
    // Models that end within a day: nothing is mixed at all.
    expect(mixEurope(b, parseEurope(answer([(h) => (h < 12 ? 9 : null), (h) => (h < 12 ? 9 : null), none]))!)).toBe(b);
  });

  it("leaves a day alone that can't be mixed as a whole", () => {
    // AIFS and IFS end at 3 PM of the third day; ICON alone goes on.
    const cut = (h: number) => (h < 63 ? 5 : null);
    const b = base();
    const m = mixEurope(b, parseEurope(answer([() => 5, cut, cut]))!);
    expect(m.daily.tMax[1]).not.toBe(b.daily.tMax[1]);
    for (let d = 2; d < 10; d++) {
      expect(m.daily.tMax[d]).toBe(b.daily.tMax[d]);
      expect(m.hourly.temp.slice(d * 24, d * 24 + 24)).toEqual(b.hourly.temp.slice(d * 24, d * 24 + 24));
    }
  });

  it("slides from one weight to the next: no jump between hours", () => {
    // The models lie five degrees apart all along, and ICON ends after 170 hours.
    const t = wave(14, 26);
    const b = base({}, t);
    const m = mixEurope(b, parseEurope(answer([(h) => (h < 170 ? t(h) - 5 : null), t, (h) => t(h) + 5]))!);
    const by = m.hourly.temp.map((v, i) => v! - b.hourly.temp[i]!);
    // Beyond the first three hours, in which the best match gives way, and the three around a high or low.
    const steps = by.slice(1).map((v, i) => Math.abs(v - by[i]!));
    expect(Math.max(...steps)).toBeLessThan(0.7);
    const midnights = [47, 71, 95, 119, 143, 167].map((h) => steps[h]!);
    expect(Math.max(...midnights)).toBeLessThan(0.1);
  });

  it("the best match counts whole now and less with every hour", () => {
    expect(baseShare(-5)).toBe(1);
    expect(baseShare(0)).toBe(1);
    expect(baseShare(3)).toBeCloseTo(0.5);
    expect(baseShare(30)).toBeCloseTo(0.2);
    expect(baseShare(230)).toBeCloseTo(0.25);
  });

  it("knows the days on which the clocks change", () => {
    // 25 October 2026 has 25 hours in Berlin.
    const from = Date.parse("2026-10-23T22:00:00Z") / 1000;
    const raw = body(wave(5, 15), { from, now: from + HOUR / 2 });
    raw.daily.time = [0, 24, 49, 73, 97].map((h) => from + h * HOUR);
    const m = mixEurope(parseForecast(raw, (from + HOUR / 2) * 1000), parseEurope(answer([wave(5, 15), wave(5, 15), wave(5, 15)], from))!);
    expect(m.daily.tMax[1]).toBeCloseTo(15 + 0.447, 6);
    expect(m.daily.tMax[2]).toBeCloseTo(15 + 0.552, 6);
  });
});

describe("asking for it", () => {
  beforeEach(() => vi.stubGlobal("localStorage", undefined));
  afterEach(() => {
    europe.on = false;
    vi.unstubAllGlobals();
  });
  const asked = async (lat: number, lon: number, models: "fine" | "broken" = "fine"): Promise<{ f: Forecast; urls: string[] }> => {
    const urls: string[] = [];
    const now = Math.floor(Date.now() / 1000);
    const from = now - (now % DAY);
    vi.stubGlobal("fetch", async (u: string) => {
      urls.push(String(u));
      if (!String(u).includes("icon_seamless")) return new Response(JSON.stringify(body(() => 20, { now, from })));
      return models === "fine" ? new Response(JSON.stringify(answer([() => 10, () => 10, () => 10], from))) : new Response("{}", { status: 500 });
    });
    return { f: await loadForecast(lat, lon, "auto", ""), urls };
  };

  it("is off: nothing more is asked for, and nothing changes", async () => {
    const { f, urls } = await asked(52.52, 13.4);
    expect(urls.some((u) => u.includes("icon_seamless"))).toBe(false);
    expect(f.mixed).toBeUndefined();
  });
  it("when on, asks once more in Europe and nowhere else", async () => {
    europe.on = true;
    const berlin = await asked(52.52, 13.4);
    expect(berlin.urls.filter((u) => u.includes("icon_seamless"))).toHaveLength(1);
    expect(berlin.f.mixed).toBe("europe");
    expect((await asked(51.51, -0.13)).f.mixed).toBeUndefined();
  });
  it("without an answer the best match stays", async () => {
    europe.on = true;
    const { f } = await asked(47.27, 11.39, "broken");
    expect(f.mixed).toBeUndefined();
    expect(f.daily.tMax[1]).toBe(30);
  });
});
