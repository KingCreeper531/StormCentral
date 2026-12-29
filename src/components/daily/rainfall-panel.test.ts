import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import { translator } from "@/lib/i18n/core";
import { qk } from "@/hooks/queries";
import type { Forecast } from "@/lib/api/open-meteo";
import type { WeatherAlert } from "@/lib/api/types";
import { DEFAULT_LOCATION } from "@/store/app-store";
import { ConditionsPanel } from "./conditions-panel";
import { Doubt } from "./doubt";
import { RainfallPanel } from "./rainfall-panel";

// Drawn as on the server, a page is always in English.
const shown = vi.hoisted(() => ({ lang: "en" as "en" | "es" }));
vi.mock("@/lib/i18n/use-t", async (real) => ({ ...(await real<object>()), useLang: () => shown.lang, useT: () => translator(shown.lang) }));

const NOW = Date.parse("2026-12-24T18:14:00Z");
const flood = (event: string, ends: string): WeatherAlert => ({
  id: event, event, headline: null, severity: "Severe", urgency: "Immediate", certainty: "Likely", sent: "2026-12-24T17:00:00Z", effective: "2026-12-24T17:00:00Z", expires: ends, ends,
  areaDesc: "", sender: "NWS", description: "", instruction: null, hazards: {}, tags: [], color: "#8b0000", rank: 90, motion: null, geometry: null,
});

afterEach(() => {
  vi.useRealTimers();
  shown.lang = "en";
});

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
  const forecast = (mm: number | null, chance: number, next = mm, now: object = {}) => {
    const time = Array.from({ length: 96 }, (_, i) => midnight + i * H);
    const all = (v: number) => time.map(() => v);
    const days = (v: number) => [v, v, v, v];
    return {
      timezone: "America/Chicago", current: { temp: 12, ...now },
      hourly: { time, precip: time.map((_, i) => (i <= 24 ? mm : next)), temp: all(12), dewPoint: all(5), pressureMsl: all(1010), uv: all(1), visibility: all(9000), gust10: all(5), snowfall: all(0), code: all(1) },
      daily: { time: [0, 1, 2, 3].map((d) => midnight + d * 24 * H), precipSum: [mm, next, next, next].map((x) => x && x * 24), precipProbMax: days(chance), uvMax: days(3) },
    } as unknown as Forecast;
  };
  const past = Array.from({ length: 48 }, (_, i) => midnight + (i - 24) * H);
  const client = new QueryClient();
  client.setQueryData(qk.recentPrecip(DEFAULT_LOCATION), { timezone: "America/Chicago", fetchedAt: NOW, hourly: { time: past, precip: past.map(() => 0) }, daily: { time: [-1, 0].map((d) => midnight + d * 24 * H), precip: [0, 0], snow: [0, 0] } });
  const page = (warned: boolean, mm: number | null, chance: number, next = mm, fold = true, now: object = {}) => {
    const f = forecast(mm, chance, next, now);
    const html = renderToString(createElement(QueryClientProvider, { client }, createElement(Doubt, { value: warned ? 0 : null }, createElement(RainfallPanel, { f, now: NOW, fold }), createElement(ConditionsPanel, { f, air: undefined, now: NOW }))));
    return html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  };
  expect(page(false, 0, 5)).toMatch(/0\.00.{0,4}in still to come.*Rain still to come 0\.00/);
  expect(page(true, 0, 5)).not.toMatch(/still to come|5% chance/i);
  expect(page(true, 0.05, 30)).not.toMatch(/still to come|30% chance/i);
  expect(page(true, 0.05, 60)).toMatch(/Rain still to come 60% chance/);
  // While it snows by the page's word the figure is water, and what's to come isn't only rain. Nothing isn't water either.
  const snow = (mm: number, code = 71) => page(false, mm, 90, mm, true, { code, falls: true });
  expect(snow(0.5)).toMatch(/Rain or snow still to come 0\.\d+.{0,3}in as water/);
  expect(snow(0.5)).not.toContain("Rain still to come");
  expect(snow(0, 69)).toMatch(/Rain or snow still to come 0\.00/);
  expect(snow(0, 69)).not.toContain("as water");
  expect(snow(0.5, 61)).toMatch(/Rain still to come 0\.\d+.{0,3}in(?! as water)/);
  // Opened: the next three days include tonight. Without them each figure has its unit.
  expect(page(false, 0, 5, 0, false)).toMatch(/Still to come 0\.00 Next 24 h 0\.00 Next 3 days 0\.00 all in inches/);
  const open = page(true, 0, 5, 0, false);
  expect(open).toMatch(/Today so far 0\.00.{0,3}in/);
  expect(open).not.toMatch(/still to come|next 24 h|next 3 days|precipitation tomorrow/i);
  // The bars are heard, too.
  expect(page(false, 0, 5, 0, false)).toMatch(/Fri, Dec 25: 0\.00.{0,3}in \(forecast\)/);
  expect(open).toContain("Fri, Dec 25: little or none in the forecast");
  expect(open).not.toContain("(forecast)");
  // Little is left of today, and tomorrow has rain: that stays.
  const later = page(true, 0, 5, 1.27, false);
  expect(later).toMatch(/Next 24 h 0\.60 Next 3 days \d\.\d\d all in inches/);
  expect(later).toMatch(/Precipitation tomorrow 1\.20.{0,3}in/);
  expect(later).not.toMatch(/still to come|5% chance/i);
  // Real rain stays, with its amount.
  expect(page(true, 1.27, 60)).toMatch(/0\.60.{0,4}in still to come.*Rain still to come 0\.60.{0,12}60% chance/);
  // Environment Canada says how likely, not how much: a small chance alone would promise dry weather.
  expect(page(false, null, 10)).toMatch(/Chance of precipitation today 10%/);
  expect(page(true, null, 10)).not.toMatch(/10%|precipitation t/i);
  expect(page(true, null, 70)).toMatch(/Chance of precipitation today 70%/);
  shown.lang = "es";
  expect(page(false, 0, 5, 0, false)).toMatch(/Por venir 0[.,]00/);
  expect(page(true, 0, 5, 0, false)).not.toMatch(/por venir|próxim|mañana|still|next/i);
  expect(page(true, 0, 5, 0, false)).toContain(": poco o nada en el pronóstico");
  expect(page(true, 0, 5, 1.27, false)).toMatch(/Próximas 24 h 0[.,]60 Próximos 3 días.*Precipitación mañana 1[.,]20/);
});
