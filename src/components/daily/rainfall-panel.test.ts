import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { qk } from "@/hooks/queries";
import type { Forecast } from "@/lib/api/open-meteo";
import type { WeatherAlert } from "@/lib/api/types";
import { DEFAULT_LOCATION } from "@/store/app-store";
import { ConditionsPanel } from "./conditions-panel";
import { NoDry } from "./now";
import { RainfallPanel } from "./rainfall-panel";

const NOW = Date.parse("2026-12-24T18:14:00Z");
const flood = (event: string, ends: string): WeatherAlert => ({
  id: event, event, headline: null, severity: "Severe", urgency: "Immediate", certainty: "Likely", sent: "2026-12-24T17:00:00Z", effective: "2026-12-24T17:00:00Z", expires: ends, ends,
  areaDesc: "", sender: "NWS", description: "", instruction: null, hazards: {}, tags: [], color: "#8b0000", rank: 90, motion: null, geometry: null,
});

afterEach(() => void vi.useRealTimers());

it("a flood warning that has ended isn't in it any more, also while no newer list comes in", () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  const client = new QueryClient();
  client.setQueryData(qk.localAlerts(DEFAULT_LOCATION), { alerts: [flood("Flash Flood Warning", "2026-12-24T18:10:00Z"), flood("Flood Watch", "2026-12-25T06:00:00Z")], updated: "" });
  const f = { timezone: "America/Chicago", hourly: { time: [], precip: [] }, daily: { time: [], precip: [], precipSum: [] } } as unknown as Forecast;
  const html = renderToString(createElement(QueryClientProvider, { client }, createElement(RainfallPanel, { f, now: NOW })));
  expect(html).toContain("Flood Watch");
  expect(html).not.toContain("Flash Flood Warning");
});

it("everything ahead comes from the forecast, not from the source of what has fallen", () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  const H = 3600;
  const midnight = Date.parse("2026-12-24T06:00:00Z") / 1000;
  const hours = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i * H);
  const time = hours(midnight, 96);
  // 0.05 in an hour ahead by the forecast; the other source has 0.01 in.
  const f = { timezone: "America/Chicago", hourly: { time, precip: time.map(() => 1.27) }, daily: { time: [0, 1, 2, 3].map((d) => midnight + d * 24 * H), precipSum: [30.48, 25.4, 50.8, 0] } } as unknown as Forecast;
  const past = hours(midnight - 48 * H, 144);
  const recent = { timezone: "America/Chicago", fetchedAt: NOW, hourly: { time: past, precip: past.map(() => 0.254) }, daily: { time: [-2, -1, 0, 1, 2].map((d) => midnight + d * 24 * H), precip: [0, 0, 6.1, 6.1, 6.1], snow: [0, 0, 0, 0, 0] } };
  const client = new QueryClient();
  client.setQueryData(qk.recentPrecip(DEFAULT_LOCATION), recent);
  const text = renderToString(createElement(QueryClientProvider, { client }, createElement(RainfallPanel, { f, now: NOW }))).replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  // 6:14 PM UTC is 12:14 PM there: 12 hours are over, 12 to come.
  expect(text).toMatch(/Still to come 0\.60 .{0,20}Next 24 h 1\.20/);
  expect(text).toMatch(/Next 3 days 3\.60/);
  expect(text).toMatch(/Thu, Dec 24: 0\.72/);
  expect(text).toMatch(/Fri, Dec 25: 1\.00.{0,8}\(forecast\)/);
  expect(text).toMatch(/Sat, Dec 26: 2\.00.{0,8}\(forecast\)/);
});

it("under a warning no panel says that no rain is to come", () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  const H = 3600;
  const midnight = Date.parse("2026-12-24T06:00:00Z") / 1000;
  const forecast = (mm: number, chance: number) => {
    const time = Array.from({ length: 96 }, (_, i) => midnight + i * H);
    const all = (v: number) => time.map(() => v);
    const days = (v: number) => [v, v, v, v];
    return {
      timezone: "America/Chicago", current: { temp: 12 },
      hourly: { time, precip: all(mm), temp: all(12), dewPoint: all(5), pressureMsl: all(1010), uv: all(1), visibility: all(9000), gust10: all(5), snowfall: all(0), code: all(1) },
      daily: { time: [0, 1, 2, 3].map((d) => midnight + d * 24 * H), precipSum: days(mm * 24), precipProbMax: days(chance), uvMax: days(3) },
    } as unknown as Forecast;
  };
  const past = Array.from({ length: 48 }, (_, i) => midnight + (i - 24) * H);
  const client = new QueryClient();
  client.setQueryData(qk.recentPrecip(DEFAULT_LOCATION), { timezone: "America/Chicago", fetchedAt: NOW, hourly: { time: past, precip: past.map(() => 0) }, daily: { time: [-1, 0].map((d) => midnight + d * 24 * H), precip: [0, 0], snow: [0, 0] } });
  const page = (warned: boolean, mm: number, chance: number) => {
    const f = forecast(mm, chance);
    const html = renderToString(createElement(QueryClientProvider, { client }, createElement(NoDry, { value: warned }, createElement(RainfallPanel, { f, now: NOW, fold: true }), createElement(ConditionsPanel, { f, air: undefined, now: NOW }))));
    return html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  };
  expect(page(false, 0, 5)).toMatch(/0\.00.{0,4}in still to come.*Rain still to come 0\.00/);
  expect(page(true, 0, 5)).not.toMatch(/still to come|5% chance/i);
  expect(page(true, 0.05, 30)).not.toMatch(/still to come|30% chance/i);
  expect(page(true, 0.05, 60)).toMatch(/Rain still to come 60% chance/);
  // Real rain stays, with its amount.
  expect(page(true, 1.27, 60)).toMatch(/0\.60.{0,4}in still to come.*Rain still to come 0\.60.{0,12}60% chance/);
});
