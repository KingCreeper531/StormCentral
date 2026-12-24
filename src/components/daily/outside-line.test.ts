import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import { qk } from "@/hooks/queries";
import type { Forecast } from "@/lib/api/open-meteo";
import type { WeatherAlert } from "@/lib/api/types";
import { addWords, translator } from "@/lib/i18n/core";
import { DAILY } from "@/lib/i18n/es/daily";
import { SENTENCES } from "@/lib/i18n/es/sentences";
import { fToC, UNIT_PRESETS } from "@/lib/weather/units";
import { DEFAULT_LOCATION } from "@/store/app-store";
import { OutsideLine, outsideText } from "./outside-line";

const HOUR = 3_600_000;
const NOW = Date.parse("2026-01-22T13:00:00Z");
const JULY = Date.parse("2026-07-28T13:00:00Z");
const forecast = (now: number, temp: number[], mph: number, rh = 60) =>
  ({
    lat: 46.9, lon: -96.8, elevation: 270, timezone: "America/Chicago", fetchedAt: now,
    hourly: { time: temp.map((_, i) => now / 1000 + i * 3600), temp: temp.map(fToC), rh: temp.map(() => rh), wind10: temp.map(() => mph * 0.44704), cloud: temp.map(() => 10), surfacePressure: temp.map(() => 985) },
    daily: { time: [0, 1, 2].map((d) => now / 1000 - 8 * 3600 + d * 86_400) },
  }) as unknown as Forecast;
const alert = (event: string, now: number) => ({ id: event, event, effective: new Date(now).toISOString(), expires: new Date(now + 12 * HOUR).toISOString(), ends: new Date(now + 12 * HOUR).toISOString(), description: "", tags: [], hazards: {}, geometry: null }) as unknown as WeatherAlert;
const MORNING = [-25, -25, -24, -5, 12, 14, 15, 15];
const { imperial, metric } = UNIT_PRESETS;
const plain = (s?: string) => s?.replace(/[\u00a0\u202f]/g, " ").replace(/ C[SD]T/g, "").replace("..", ".");
const en = translator("en");
let es: ReturnType<typeof translator>;
const say = (...of: Parameters<typeof outsideText>) => plain(outsideText(...of)?.title);

beforeAll(() => {
  addWords("es", { ...SENTENCES, ...DAILY });
  es = translator("es");
});

describe("cold", () => {
  /** `cold` hours of -5 °F from now (or `from` hours on), at an hour of a Thursday in Fargo. */
  const thursday = (hour: number, cold: number, from = 0, coldest = -5) => {
    const now = NOW + (hour - 7) * HOUR;
    return [{ ...forecast(now, [...Array(from).fill(20), ...Array(cold).fill(coldest), ...Array(8).fill(20)], 15), daily: forecast(NOW, [], 15).daily }, now] as const;
  };
  const ends = (...of: Parameters<typeof thursday>) => {
    const [f, now] = thursday(...of);
    return say({ ...f, daily: { ...f.daily, time: [-1, 0, 1, 2, 3, 4].map((d) => NOW / 1000 - 7 * 3600 + d * 86_400) } } as Forecast, now, [], en, imperial)?.replace("Bare skin can freeze in 30 minutes", "");
  };
  it("how fast bare skin can freeze", () => {
    expect(say(forecast(NOW, [-25, 12, 12, 12], 15), NOW, [], en, imperial)).toBe("Bare skin can freeze in 10 minutes this morning.");
    expect(say(forecast(NOW, MORNING, 15), NOW, [], en, imperial)).toMatch(/^Bare skin can freeze in as little as 10 minutes, until/);
    expect(say(forecast(NOW, [20, 15, 12, 12], 15), NOW, [], en, imperial)).toBeUndefined();
    expect(say(forecast(NOW, [20, 10, -5, 5, 10, 10], 15), NOW, [], en, imperial)).toBeUndefined();
  });
  it("until when: loosely, and at least two hours after the forecast's end", () => {
    // At 7 AM, for so many hours more.
    expect(ends(7, 2)).toBe(" this morning.");
    expect(ends(7, 3)).toBe(", until around noon.");
    expect(ends(7, 4)).toBe(", until this evening.");
    expect(ends(7, 9)).toBe(", until this evening.");
    expect(ends(7, 10)).toBe(", until around midnight.");
    expect(ends(7, 16)).toBe(", until tomorrow morning.");
    expect(ends(18, 13)).toBe(", until tomorrow morning.");
    expect(ends(18, 14)).toBe(", until around noon tomorrow.");
    expect(ends(18, 22)).toBe(", until tomorrow evening.");
    expect(ends(7, 38)).toBe(", until tomorrow night.");
    expect(ends(7, 48)).toBe(", until Saturday morning.");
    expect(ends(7, 56)).toBe(", until Saturday evening.");
    // Of what is still to come.
    expect(ends(12, 13, 6)).toBe(", from 6 PM until tomorrow morning.");
    expect(ends(7, 2, 1)).toBe(", from 8 AM until around noon.");
  });
  it("in Spanish", () => {
    expect(say(forecast(NOW, MORNING, 15), NOW, [], es, metric)).toMatch(/^La piel descubierta puede congelarse en tan solo 10 minutos, hasta esta tarde\.$/);
  });
  it("steps back behind an official alert, and only one about the cold", () => {
    expect(say(forecast(NOW, MORNING, 15), NOW, [alert("Cold Weather Advisory", NOW)], en, imperial)).toBeUndefined();
    expect(say(forecast(NOW, MORNING, 15), NOW, [alert("Winter Weather Advisory", NOW)], en, imperial)).toContain("10 minutes");
  });
});

describe("heat", () => {
  const hot = forecast(JULY, [80, 85, 90, 95, 98, 99, 99, 98, 95, 92, 88, 84, 80], 6, 52);
  it("when, the flag, and sun and shade in the person's unit", () => {
    const f = outsideText(hot, JULY, [], en, imperial)!;
    expect(plain(f.title)).toMatch(/^Hard work and sport in the sun are dangerous from 1?\d(?: AM)? to \d PM\.$/);
    expect(f.detail).toBe("Drink, rest in the shade, start early or late.");
    expect(f.more).toMatch(/^Military black flag: wet-bulb globe temperature up to 9\d° in the sun, [78]\d° in the shade\.$/);
    expect(outsideText(hot, JULY, [], es, metric)!.more).toMatch(/hasta 3\d° al sol y [23]\d° a la sombra\.$/);
  });
  it("steps back behind an official alert", () => {
    expect(outsideText(hot, JULY, [alert("Extreme Heat Warning", JULY)], en, imperial)).toBeNull();
  });
});

it("stands on the page once the place's warnings are known, not before", () => {
  const show = (alerts: unknown[] | null) => {
    const client = new QueryClient();
    if (alerts) client.setQueryData(qk.localAlerts(DEFAULT_LOCATION), { alerts, updated: "" });
    return renderToString(createElement(QueryClientProvider, { client }, createElement(OutsideLine, { f: forecast(NOW, MORNING, 15), now: NOW })));
  };
  expect(show([])).toContain("Bare skin can freeze");
  expect(show(null)).toBe("");
  expect(show([alert("Extreme Cold Warning", NOW)])).toBe("");
});
