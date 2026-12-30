/** What the forecast doesn't say is never told as low, clear, calm or go. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { kpAt } from "@/components/drone/kp";
import { FireSmokePanel } from "@/components/daily/fire-smoke-panel";
import { RainLine } from "@/components/daily/now";
import { RainfallPanel } from "@/components/daily/rainfall-panel";
import { SevereRiskPanel } from "@/components/daily/severe-risk-panel";
import { qk } from "@/hooks/queries";
import { DEFAULT_LOCATION, MAX_GAUGE_RADIUS_KM, useAppStore } from "@/store/app-store";
import { type EngineIO } from "./alerting/engine";
import { checkRules } from "./alerting/rules";
import { widgetSnapshot } from "./alerting/widget";
import { briefingText } from "./alerting/extras";
import type { WatchConfig } from "./alerting/types";
import type { AirQuality, Forecast, RecentPrecip } from "./api/open-meteo";
import { decodeMetar, decodeTaf } from "./aviation/decode";
import { parseMetarRows } from "./feeds/aviation";
import { parseReading } from "./feeds/flood-gauges";
import { parseKp } from "./feeds/parse";
import { fireDays, smokeOutlook } from "./fire-weather";
import { parseProfile } from "./pro/model";
import { lastRain, rainTotals } from "./rainfall";
import "./i18n/all";
import { translator } from "./i18n/core";
import { DRONE_PROFILES } from "./science/scores";
import { anglerModel, flyabilityAt } from "./weather/hourly-scores";
import { rainOutlook } from "./weather/rain-outlook";

const H = 3600;
const DAY0 = Date.UTC(2026, 5, 21, 5) / 1000; // midnight in Chicago
const NOW = (DAY0 + 13 * H) * 1000;
const PLACE = { lat: 35.22, lon: -97.44 };
type Values = Record<string, number | null>;

/** Four days of the same calm, damp, clear hour; `values` for what is different or missing. */
function forecast(values: Values = {}): Forecast {
  const time = Array.from({ length: 96 }, (_, i) => DAY0 + i * H);
  const all: Values = {
    temp: 22, rh: 60, dewPoint: 14, precip: 0, precipProb: 0, snowfall: 0, code: 0, pressureMsl: 1015, cloud: 0, cloudLow: 0, cloudMid: 0, cloudHigh: 0, visibility: 20_000, uv: 5, isDay: 1,
    wind10: 3, dir10: 180, gust10: 4, wind80: 3, dir80: 180, wind120: 3, dir120: 180, wind180: 3, dir180: 180, ...values,
  };
  const days = [0, 1, 2, 3].map((d) => DAY0 + d * 86_400);
  const each = (v: number | null) => days.map(() => v);
  return {
    ...PLACE, elevation: 350, timezone: "America/Chicago", utcOffsetSeconds: -5 * H, fetchedAt: NOW, minutely15: null,
    current: { time: NOW / 1000, temp: 22, code: 0, isDay: 1 },
    hourly: { time, ...Object.fromEntries(Object.entries(all).map(([k, v]) => [k, time.map(() => v)])) },
    daily: { time: days, code: each(0), tMax: each(28), tMin: each(15), precipProbMax: each(0), precipSum: each(0), gustMax: each(4), uvMax: each(5) },
  } as unknown as Forecast;
}

const render = (el: ReactElement, client = new QueryClient()) => renderToString(createElement(QueryClientProvider, { client }, el)).replace(/<!-- -->/g, "");

describe("fire danger", () => {
  const levels = (f: Forecast) => fireDays(f, NOW).map((d) => d.level);
  it("isn't low without humidity, or without wind in dry air", () => {
    expect(levels(forecast())).toEqual([0, 0, 0]);
    expect(levels(forecast({ rh: null }))).toEqual([null, null, null]);
    expect(levels(forecast({ rh: 12, wind10: null, gust10: null }))).toEqual([null, null, null]);
    expect(levels(forecast({ rh: 60, wind10: null, gust10: null }))).toEqual([0, 0, 0]);
  });
  it("isn't low for a day whose afternoon the forecast doesn't reach, and stays high when some hours are missing", () => {
    const f = forecast();
    for (let i = 36; i < 96; i++) f.hourly.rh[i] = null;
    expect(levels(f)).toEqual([0, null, null]);
    const cut = forecast();
    cut.hourly.time.length = 30;
    expect(levels(cut)).toEqual([0, null, null]);
    const dry = forecast({ rh: 12, wind10: 12, gust10: 18 });
    for (let i = 18; i < 24; i++) dry.hourly.rh[i] = null;
    expect(levels(dry)[0]).toBe(2);
  });
  it("says so on the page and advises care", () => {
    const html = render(createElement(FireSmokePanel, { f: forecast({ rh: null }), air: undefined, now: NOW }));
    expect(html).toContain("No data on fire danger");
    expect(html).toContain("Be careful with fire");
    expect(html).not.toContain("Fire danger is low");
    expect(html).not.toContain(">Low");
  });
});

it("no wildfires: only where the list has all around in it", () => {
  const says = (local: object) => {
    const client = new QueryClient();
    client.setQueryData(qk.wildfires(DEFAULT_LOCATION), { fires: [], radiusKm: 250 });
    client.setQueryData(qk.localAlerts(DEFAULT_LOCATION), { alerts: [], updated: new Date(NOW).toISOString(), ...local });
    return /No active.*?wildfires/.exec(render(createElement(FireSmokePanel, { f: forecast(), air: undefined, now: Date.now() }), client))?.[0];
  };
  expect(says({})).toBe("No active wildfires");
  expect(says({ covered: false })).toBe("No active US wildfires");
});

it("smoke: no PM2.5 isn't clear air", () => {
  const air = { timezone: "UTC", fetchedAt: 0, hourly: { time: [DAY0, DAY0 + H], pm25: [null, null], aod: [0.1, 0.1] } } as unknown as AirQuality;
  expect(smokeOutlook(air, DAY0 * 1000)).toMatchObject({ label: "No data", now: null });
});

describe("flying", () => {
  const opts = { altitudeM: 120, profile: DRONE_PROFILES[0]!, ...PLACE, kp: 2, satellitesVisible: 20 };
  const at = (values: Values, o = {}) => flyabilityAt(forecast(values), 13, { ...opts, ...o }).result;
  it("is good only when everything is known", () => {
    expect(at({}).status).toBe("go");
    const layers = { cloudLow: null, cloudMid: null, cloudHigh: null, cloud: 80 };
    const none = { wind10: null, wind80: null, wind120: null, wind180: null };
    for (const [key, r] of [
      ["wind", at(none)], ["temp", at({ temp: null })], ["visibility", at({ visibility: null })], ["ceiling", at(layers)], ["ceiling", at({ cloudLow: null, cloud: 80 })], ["ceiling", at({ cloudLow: null, cloudMid: 90, cloud: 90 })],
      ["gust", at({ gust10: null })], ["precip", at({ precipProb: null })], ["kp", at({}, { kp: null })], ["gnss", at({}, { satellitesVisible: null })],
    ] as const) {
      expect([key, r.status]).toEqual([key, "caution"]);
      expect(r.factors.find((x) => x.key === key)).toMatchObject({ status: "caution", detail: "No data", unknown: true });
    }
  });
  it("takes no empty or old Kp for a quiet one", () => {
    const rows = [["time_tag", "Kp"], ["2026-06-21 15:00:00", ""], ["2026-06-21 12:00:00", null], ["2026-06-21 09:00:00", "2.33"]];
    expect(parseKp(rows, "observed").map((p) => p.kp)).toEqual([2.33]);
    expect(parseKp([{ time_tag: "2026-06-21T15:00:00", Kp: "" }], "observed")).toEqual([]);
    const series = [{ time: "2026-06-21T09:00:00Z", kp: 2 }];
    expect(kpAt(series, Date.parse("2026-06-21T13:00:00Z"))).toBe(2);
    expect(kpAt(series, Date.parse("2026-06-22T09:00:00Z"))).toBeNull();
    expect(kpAt(undefined, NOW)).toBeNull();
  });
});

it("fishing: names what is missing instead of taking it for calm and clear", () => {
  const bite = (v: Values) => anglerModel(forecast(v), NOW, PLACE.lat, PLACE.lon).hours[0]!.bite;
  expect(bite({}).missing).toEqual([]);
  expect(bite({ wind10: null, code: null, cloud: null, pressureMsl: null }).missing).toEqual(["Pressure", "Wind", "Cloud cover", "Thunderstorms"]);
});

describe("own alerts", () => {
  const run = async (metric: "flyability" | "bite", op: "above" | "below", value: number, values: Values) => {
    const sent: string[] = [];
    const io = { now: () => NOW, fetchAlerts: async () => [], kvGet: () => null, kvSet: () => {}, fetchForecast: async () => forecast(values), notify: async (n: { body: string }) => void sent.push(n.body) } as unknown as EngineIO;
    const cfg = {
      settings: { enabled: true }, places: [{ id: "p", name: "Norman, OK", ...PLACE }], units: { temp: "F", wind: "mph" }, drone: { altitudeM: 120, profileId: DRONE_PROFILES[0]!.id },
      rules: [{ id: "r", placeId: "p", metric, op, value, hours: 6, enabled: true }],
    } as unknown as WatchConfig;
    await checkRules(cfg, io);
    return sent.length;
  };
  it("don't call it good to fly or fish on missing figures, and still warn of a low score", async () => {
    expect(await run("flyability", "above", 80, {})).toBe(1);
    expect(await run("flyability", "above", 80, { visibility: null })).toBe(0);
    expect(await run("bite", "above", 5, {})).toBe(1);
    expect(await run("bite", "above", 5, { code: null })).toBe(0);
    expect(await run("flyability", "below", 60, { wind10: 25, wind80: 25, wind120: 25, wind180: 25, visibility: null })).toBe(1);
  });
});

it("briefing: an unknown chance of rain isn't a little one", () => {
  const f = forecast();
  f.daily.precipProbMax = [null, null, null, null];
  const cfg = { units: { temp: "F", wind: "mph" } } as unknown as WatchConfig;
  expect(briefingText(f, cfg, NOW)).toContain("No data on the chance of rain.");
  expect(briefingText(f, { ...cfg, lang: "es" }, NOW)).toContain("Sin datos sobre la probabilidad de lluvia.");
  // Known, it's the page's own sentence, or the day's own words where that is missing.
  expect(briefingText(forecast(), cfg, NOW)).toMatch(/^Dry and sunny for the rest of the day\./);
  expect(briefingText(forecast(), cfg, NOW, false, true)).toContain("No rain expected.");
});

it("widget: unknown weather isn't clear", () => {
  const f = forecast({ code: null });
  f.current.code = null;
  expect(widgetSnapshot({ id: "p", name: "Norman, OK", ...PLACE }, "F", f, null, NOW).now).toMatchObject({ code: null, text: "No data" });
});

describe("rain", () => {
  const times = Array.from({ length: 12 }, (_, i) => NOW / 1000 + (i + 1) * 900);
  const at = (mm: (i: number) => number | null) => rainOutlook(times, times.map((_, i) => mm(i)), NOW);
  it("is dry only as far as the figures go", () => {
    expect(at(() => null)).toBeNull();
    expect(at((i) => (i < 4 ? 0 : null))).toMatchObject({ state: "dry", horizonMin: 60 });
    expect(at(() => 0)).toMatchObject({ state: "dry", horizonMin: 180 });
  });
  it("doesn't end where the figures do", () => {
    expect(at((i) => (i < 2 ? 0 : i < 6 ? 1 : null))).toMatchObject({ state: "starting", endsInMin: null, horizonMin: 90 });
  });
  it("without figures isn't told as dry", () => {
    expect(render(createElement(RainLine, { f: { ...forecast({ precip: null, precipProb: null }), daily: { time: [] } } as unknown as Forecast, now: NOW }))).toContain("No data on rain for the next 3 hours");
  });
  it("that fell on a day nobody has isn't none", () => {
    const time = Array.from({ length: 24 * 12 }, (_, i) => DAY0 - 9 * 86_400 + i * H);
    const r = { timezone: "America/Chicago", hourly: { time, precip: time.map(() => null) }, daily: { time: time.filter((_, i) => i % 24 === 0), precip: Array.from({ length: 12 }, () => null), snow: [] } } as unknown as RecentPrecip;
    expect(rainTotals(r, NOW)).toMatchObject({ today: null, monthToDate: null, last7d: null, dryDays: undefined });
    const gap = { ...r, hourly: { time, precip: time.map(() => 0) }, daily: { ...r.daily, precip: r.daily.time.map((_, i) => (i === 7 ? null : 0)) } } as RecentPrecip;
    expect(rainTotals(gap, NOW)).toMatchObject({ today: 0, monthToDate: null, dryDays: undefined });
    expect(lastRain(null, "in", translator("en"))).toMatch(/^No day with/);
  });
});

it("rivers: a gauge without flood stages isn't one that doesn't flood", () => {
  const reading = parseReading({ primary: 4, primaryUnit: "ft", floodCategory: "not_defined", validTime: "2026-06-21T17:00:00Z" })!;
  expect(reading.category).toBeNull();
  const client = new QueryClient();
  const gauge = { lid: "AAAA1", name: "Creek", ...PLACE, distanceKm: 3, observed: reading, forecast: null, stages: null, stageUnit: null };
  const html = render(createElement(RainfallPanel, { f: forecast(), now: NOW }), withGauges(client, { gauges: [gauge], total: 1, judged: 0, flooding: 0 }));
  expect(html).toContain("No flood stage set");
  expect(html).not.toMatch(/none flooding|No flooding on/);
});

/** The panel's own query, whatever its key is for this place. */
function withGauges(client: QueryClient, data: unknown) {
  client.setQueryData(qk.floodGauges(DEFAULT_LOCATION, Math.round(Math.min(MAX_GAUGE_RADIUS_KM, useAppStore.getState().radiusKm))), data);
  return client;
}

it("storm outlook: one that can't be loaded isn't a quiet day", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await client.prefetchQuery({ queryKey: qk.outlook(1, "categorical"), queryFn: () => Promise.reject(new Error("503")) });
  expect(render(createElement(SevereRiskPanel), client)).toContain("No data. Severe storms are possible");
});

describe("airports", () => {
  const REF = Date.UTC(2026, 9, 20, 18);
  it("get no good category when the ceiling isn't known", () => {
    const category = (sky: string) => decodeMetar(`METAR KOKC 201752Z 18012KT 10SM ${sky} 15/10 A2998`, REF)!.category;
    expect(category("CLR")).toBe("VFR");
    expect(category("SCT030")).toBe("VFR");
    expect(category("BKN///")).toBeNull();
    expect(category("")).toBeNull();
    expect(category("OVC004")).toBe("LIFR");
    expect(parseMetarRows([{ icaoId: "KOKC", lat: 35, lon: -97, obsTime: REF / 1000, rawOb: "METAR KOKC 201752Z 18012KT 10SM 15/10 A2998", fltCat: "VFR" }], REF)[0]![3]).toBeNull();
  });
  it("keep the sky of the forecast a change belongs to", () => {
    const taf = decodeTaf("TAF KOKC 201720Z 2018/2124 18012KT P6SM SKC TEMPO 2020/2022 5SM BR", REF)!;
    expect(taf.periods.map((p) => p.category)).toEqual(["VFR", "MVFR"]);
  });
});

it("soundings: no wind at the ground isn't calm", () => {
  const hourly: Record<string, unknown> = { time: ["2026-06-21T18:00"], temperature_2m: [25], dew_point_2m: [15], surface_pressure: [970], wind_speed_10m: [5], wind_direction_10m: [180] };
  [950, 925, 900, 850, 800, 700, 500, 300].forEach((p, k) => Object.assign(hourly, { [`temperature_${p}hPa`]: [20 - k * 5], [`dew_point_${p}hPa`]: [10 - k * 5], [`geopotential_height_${p}hPa`]: [600 + k * 900], [`wind_speed_${p}hPa`]: [10], [`wind_direction_${p}hPa`]: [200] }));
  const d = { latitude: 35, longitude: -97, elevation: 350, hourly } as unknown as Parameters<typeof parseProfile>[0];
  expect(parseProfile(d).sounding).not.toBeNull();
  expect(parseProfile({ ...d, hourly: { ...d.hourly, wind_speed_10m: [null] } } as typeof d).sounding).toBeNull();
});
