import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { HoursChart } from "@/components/charts/hours-chart";
import { widgetSnapshot } from "../alerting/engine";
import { briefingText } from "../alerting/extras";
import { metricSeries } from "../alerting/metrics";
import type { WatchConfig } from "../alerting/types";
import { parseForecast, type Forecast } from "../api/open-meteo";
import { fireDays } from "../fire-weather";
import { applyGoogle } from "../google-weather";
import { translator } from "../i18n/core";
import { parseNwsGrid } from "../nws-grid";
import { DRONE_PROFILES } from "../science/scores";
import { snowIn } from "../snow";
import { storedForecast } from "../stored-forecast";
import { hourDetail } from "./forecast-detail";
import { fallsIn } from "./hour-row";
import { anglerModel, flyabilityAt } from "./hourly-scores";
import { rainAhead } from "./rain-to-come";
import { rainToCome } from "./rain-total";
import { nextRain, quietHeading, windLine } from "./sentences";
import { UNIT_PRESETS } from "./units";

vi.stubEnv("TZ", "America/Chicago");
const H = 3600;
const START = Date.parse("2026-06-10T05:00:00Z") / 1000; // midnight in Norman
const NOW = (START + 9 * H + 600) * 1000; // 9:10 AM
const DAYS = 4;
const time = Array.from({ length: DAYS * 24 }, (_, i) => START + i * H);
const LAT = 35.2;
const LON = -97.4;
const iso = (s: number) => new Date(s * 1000).toISOString();

/** Rain, its icon and a gust in one hour only: from `wet` o'clock on; as each source gives it. */
function openMeteo(wet: number): Forecast {
  const at = (v: number, else_ = 0) => time.map((_, i) => (i === wet + 1 ? v : else_));
  const all = (v: number) => time.map(() => v);
  const days = (v: number) => Array.from({ length: DAYS }, () => v);
  return parseForecast(
    {
      latitude: LAT, longitude: LON, elevation: 300, timezone: "America/Chicago", utc_offset_seconds: -18_000,
      current: { time: NOW / 1000, temperature_2m: 22, weather_code: 1, precipitation: 0, is_day: 1, wind_speed_10m: 2, wind_gusts_10m: 3 },
      hourly: {
        time, temperature_2m: all(22), dew_point_2m: all(5), relative_humidity_2m: all(35), apparent_temperature: all(22), pressure_msl: all(1015), visibility: all(20_000), is_day: all(1), uv_index: all(3),
        cloud_cover: all(0), cloud_cover_low: all(0), cloud_cover_mid: all(0), cloud_cover_high: all(0), wind_speed_10m: all(2), wind_speed_80m: all(3), wind_speed_120m: all(3), wind_speed_180m: all(3), wind_direction_10m: all(180), wind_direction_80m: all(180), wind_direction_120m: all(180), wind_direction_180m: all(180),
        wind_gusts_10m: at(18, 3), precipitation_probability: at(90), precipitation: at(4), snowfall: at(1), weather_code: at(63, 1),
      },
      daily: { time: Array.from({ length: DAYS }, (_, d) => START + d * 24 * H), temperature_2m_max: days(25), temperature_2m_min: days(15), weather_code: [63, 1, 1, 1], precipitation_probability_max: [90, 0, 0, 0], precipitation_sum: [4, 0, 0, 0] },
    },
    NOW,
  );
}
function weatherService(wet: number): Forecast {
  const span = (from: number, hours: number, value: unknown) => ({ validTime: `${iso(START + from * H).slice(0, 19)}+00:00/PT${hours}H`, value });
  const around = (v: unknown, else_: unknown) => ({ values: [span(0, wet, else_), span(wet, 1, v), span(wet + 1, 95 - wet, else_)] });
  const whole = (v: number) => ({ values: [span(0, 96, v)] });
  return parseNwsGrid(
    {
      properties: {
        temperature: whole(22), dewpoint: whole(5), relativeHumidity: whole(35), windSpeed: whole(7), windDirection: whole(180), skyCover: whole(30), visibility: whole(20_000),
        windGust: around(65, 11), probabilityOfPrecipitation: around(90, 0), quantitativePrecipitation: around(4, 0), snowfallAmount: around(10, 0), weather: around([{ coverage: "likely", weather: "rain", intensity: "moderate" }], []),
      },
    },
    { lat: LAT, lon: LON, timezone: "America/Chicago" },
    NOW,
  );
}
function google(wet: number): Forecast {
  const base = openMeteo(wet);
  // Nothing of the base's rain may be left where Google speaks.
  for (const [key, dry] of [["precipProb", 0], ["precip", 0], ["code", 1], ["gust10", 3]] as const) base.hourly[key] = time.map(() => dry);
  const hours = time.slice(9, 57).map((t, k) => {
    const rains = k + 9 === wet;
    return { interval: { startTime: iso(t) }, precipitation: { probability: { percent: rains ? 90 : 0 }, qpf: { quantity: rains ? 4 : 0 } }, weatherCondition: { type: rains ? "RAIN" : "MOSTLY_CLEAR" }, wind: { speed: { value: 7 }, gust: { value: rains ? 65 : 11 } } };
  });
  return applyGoogle(base, null, hours, [], NOW);
}

const t = translator("en");
const say = { t, units: { ...UNIT_PRESETS.imperial }, now: NOW };
const plain = (s: string) => s.replace(/[\u202f\u00a0]/g, " ");
const hourOf = (ms: number) => Math.round((ms / 1000 - START) / H);
const drone = { altitudeM: 60, profileId: DRONE_PROFILES[0]!.id };
/** The one hour in which a series stands out. */
const odd = (values: readonly unknown[], first = 0) => {
  const at = values.flatMap((v, i) => (values.filter((x) => x === v).length === 1 ? [i] : []));
  expect(at).toHaveLength(1);
  return at[0]! + first;
};

/** Everybody who says something about one hour's rain, icon or gust: which hour do they mean? The clock hour it begins at. */
const READERS: Record<string, (f: Forecast) => number> = {
  "the row's chance": (f) => {
    const html = renderToString(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(HoursChart, { f, now: NOW, heading: null })));
    return odd(html.replaceAll("<!-- -->", "").split("<li class").slice(1).map((li) => li.includes("90%"))) + 9;
  },
  "the row's icon": (f) => {
    const html = renderToString(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(HoursChart, { f, now: NOW, heading: null })));
    return odd(html.replaceAll("<!-- -->", "").split("<li class").slice(1).map((li) => /<span class="sr-only">, Rain</.test(li))) + 9;
  },
  "a tapped hour's rain": (f) => odd(time.slice(9, 33).map((_, k) => hourDetail(f, k + 9, say).lines.some((l) => l.startsWith("90%"))), 9),
  "a tapped hour's name": (f) => odd(time.slice(9, 33).map((_, k) => hourDetail(f, k + 9, say).title.endsWith("Rain")), 9),
  "a tapped hour's gust": (f) => odd(time.slice(9, 33).map((_, k) => hourDetail(f, k + 9, say).lines.at(-1)!.includes("gusts to 40")), 9),
  "the heading": (f) => clock(/from about (.+?)\./.exec(plain(quietHeading(f, say)!))![1]!),
  "the next rain": (f) => clock(/from about (.+)$/.exec(plain(nextRain(f, say)!.title))![1]!),
  "the wind line": (f) => clock(/from (\S+) to/.exec(plain(windLine(f, say)!.title))![1]! + " PM"),
  "the briefing": (f) => (f.source === "nws" ? NaN : clock(/most likely around (.+?)\./.exec(plain(briefingText(f, { units: say.units, lang: "en" } as unknown as WatchConfig, NOW)))![1]!)),
  "the drone score": (f) => odd(time.slice(9, 33).map((_, k) => flyabilityAt(f, k + 9, { altitudeM: 60, profile: DRONE_PROFILES[0]!, lat: LAT, lon: LON }).result.score < 40), 9),
  "the alert for rain": (f) => hourOf(metricSeries("precipProb", { forecast: f, air: null, now: NOW, lat: LAT, lon: LON, drone }, 24).find((x) => x.v === 90)!.t),
  "the alert for gusts": (f) => hourOf(metricSeries("gust", { forecast: f, air: null, now: NOW, lat: LAT, lon: LON, drone }, 24).find((x) => x.v! > 10)!.t),
  "the widget's icon": (f) => hourOf(Date.parse(widgetSnapshot({ id: "a", name: "Norman", lat: LAT, lon: LON }, "F", f, null, NOW).hours!.find((x) => x.code === 63)!.time)),
  "the stored icon": (f) => hourOf(Date.parse(storedForecast({ lat: LAT, lon: LON }, f, NOW).hours.find((x) => x.code === 63)!.time)),
  "the stored chance": (f) => hourOf(Date.parse(storedForecast({ lat: LAT, lon: LON }, f, NOW).hours.find((x) => x.pop === 90)!.time)),
};
/** "1 PM" as 13. */
const clock = (s: string) => {
  const m = /^(noon|midnight|(\d+)(?::00)? ([AP])M)$/.exec(s)!;
  return m[1] === "noon" ? 12 : m[1] === "midnight" ? 0 : (Number(m[2]) % 12) + (m[3] === "P" ? 12 : 0);
};

describe.each([["Open-Meteo", openMeteo], ["the Weather Service", weatherService], ["Google", google]] as const)("rain from 1 to 2 PM, by %s", (_, make) => {
  const f = make(13);
  it("stands at the end of its hour in the forecast", () => {
    expect([f.hourly.precipProb, f.hourly.code, f.hourly.gust10].map((s) => s.findIndex((v) => v === Math.max(...s.filter((x) => x != null))))).toEqual([14, 14, 14]);
    expect(f.hourly.precipProb[fallsIn(f, 13)]).toBe(90);
  });
  it.each(Object.keys(READERS))("%s means 1 PM", (who) => {
    const hour = READERS[who]!(f);
    if (!Number.isNaN(hour)) expect(hour).toBe(13);
  });
  it("still counts as to come until 2 PM, and not after", () => {
    const at = (h: number) => (START + h * H) * 1000;
    expect([12, 13.5, 14].map((h) => rainToCome(f, at(h)))).toEqual([4, 4, 0]);
    expect([12, 13.5, 14].map((h) => rainAhead(f, at(h), 6))).toEqual([4, 4, 0]);
    if (f.source !== "google") expect([snowIn(f, at(12), at(13)), snowIn(f, at(13), at(14)), snowIn(f, at(14), at(15))]).toEqual([false, true, false]);
  });
  it("the bite index knows the weather of its own hour", () => {
    const clear = make(60);
    const scores = (x: Forecast) => anglerModel(x, NOW, LAT, LON, { count: 24 }).hours.map((h) => h.bite.score);
    const [with_, without] = [scores({ ...f, hourly: { ...f.hourly, code: f.hourly.code.map((c) => (c === 63 ? 95 : c)) } }), scores(clear)];
    expect(with_.flatMap((s, k) => (s !== without[k] ? [k + 9] : []))).toEqual([13]);
  });
});

it("the last hour before midnight is that day's, in the fire outlook too", () => {
  const f = openMeteo(23);
  expect(fireDays(f, NOW, 2).map((d) => d.rainMm)).toEqual([4, 0]);
});
