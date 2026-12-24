/** Faults an independent check of the US mix found, each kept from coming back. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { parseForecast } from "./api/open-meteo";
import { loadForecast } from "./forecast-load";
import { mixUs } from "./us-mix";

const HOUR = 3600;
const start = Date.parse("2026-01-10T06:00:00Z") / 1000; // midnight in Chicago
const fahrenheit = (c: number) => c * 1.8 + 32;
const celsius = (f: number) => (f - 32) / 1.8;

function body({ temp, code = 3, mm = 0, chance = 0, now, from = start, days = 4 }: { temp: (h: number) => number; code?: number; mm?: number; chance?: number; now: number; from?: number; days?: number }) {
  const hours = Array.from({ length: days * 24 }, (_, i) => i);
  const all = (v: number) => hours.map(() => v);
  const day = Array.from({ length: days }, (_, d) => hours.slice(d * 24, d * 24 + 24).map(temp));
  return {
    latitude: 41.5, longitude: -93.7, elevation: 290, timezone: "America/Chicago", utc_offset_seconds: -21600,
    current: { time: now, temperature_2m: temp(Math.floor((now - from) / HOUR)), weather_code: 3 },
    hourly: { time: hours.map((h) => from + h * HOUR), temperature_2m: hours.map(temp), wind_speed_10m: all(4), wind_gusts_10m: all(7), precipitation_probability: all(chance), precipitation: all(mm), snowfall: all(0), weather_code: all(code) },
    daily: { time: day.map((_, d) => from + d * 24 * HOUR), temperature_2m_max: day.map((d) => Math.max(...d)), temperature_2m_min: day.map((d) => Math.min(...d)), weather_code: day.map(() => code) },
  };
}

describe("faults in the US mix", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("today's low isn't above what the mix itself had for an hour a few hours away", () => {
    // 6 PM, a front due at 11 PM: 20 °F in the best match, 45 °F in the Blend. The hours alone mix to about 39 °F.
    const now = start + 18 * HOUR;
    const front = (low: number) => (h: number) => celsius(h === 23 ? low : 54);
    const m = mixUs(parseForecast(body({ temp: front(20), now }), now * 1000), parseForecast(body({ temp: front(45), now }), now * 1000));
    const share = (0.2 * 19) / 18;
    expect(fahrenheit(m.daily.tMin[0]!)).toBeLessThanOrEqual((1 - share) * 45 + share * 20 + 0.1);
  });

  it("freezing rain stays freezing rain", () => {
    const now = start + 9 * HOUR;
    const ice = { temp: () => -1, mm: 2, chance: 80, now };
    const m = mixUs(parseForecast(body({ ...ice, code: 66 }), now * 1000), parseForecast(body({ ...ice, code: 3 }), now * 1000));
    expect(m.hourly.code[30]).toBe(66);
    expect(m.daily.code[1]).toBe(66);
  });

  const answer = (temp: number) => {
    const now = Math.floor(Date.now() / 1000);
    return JSON.stringify(body({ temp: () => temp, now, from: now - (now % 86400), days: 10 }));
  };

  it("Toronto isn't one of the 48 states", async () => {
    vi.stubGlobal("fetch", async (u: string) => new Response(answer(u.includes("ncep_nbm") ? 10 : 20)));
    expect((await loadForecast(43.68, -79.63, "auto", "")).mixed).toBeUndefined();
  });

  it("on a slow phone a Blend that comes late is there for the next refresh", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", (u: string, init?: RequestInit) =>
      new Promise((ok, no) => {
        const id = setTimeout(() => ok(new Response(answer(u.includes("ncep_nbm") ? 10 : 20))), u.includes("ncep_nbm") ? 2600 : 300);
        init?.signal?.addEventListener("abort", () => {
          clearTimeout(id);
          no(new DOMException("Aborted", "AbortError"));
        });
      }));
    const mixed: unknown[] = [];
    for (let k = 0; k < 3; k++) {
      const f = loadForecast(41.5, -93.7, "auto", "");
      await vi.advanceTimersByTimeAsync(6000);
      mixed.push((await f).mixed);
    }
    expect(mixed).toEqual([undefined, true, true]);
  });

  it("the Android widget and native briefing use the same forecast as the page", () => {
    // They take what the page or the background script stored (stored-forecast.test.ts, StoredForecastTest.java).
    const java = (name: string) => readFileSync(`android/app/src/main/java/io/github/kingcreeper531/stormcentral/${name}.java`, "utf8");
    for (const name of ["WeatherWidgetData", "AlertsWorker"]) expect(java(name), name).toContain("StoredForecast.");
  });
});
