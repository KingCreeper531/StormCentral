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
  it("how fast bare skin can freeze, and until when", () => {
    expect(say(forecast(NOW, MORNING.map((v) => Math.min(v, -25)).slice(0, 3).concat(12, 12, 12), 15), NOW, [], en, imperial)).toBe("Bare skin can freeze in 10 minutes, until about 10 AM.");
    expect(say(forecast(NOW, MORNING, 15), NOW, [], en, imperial)).toBe("Bare skin can freeze in as little as 10 minutes, until about 11 AM.");
    expect(say(forecast(NOW, [20, 10, 5, -5, -5, 10, 10, 10], 15), NOW, [], en, imperial)).toBe("Bare skin can freeze in 30 minutes, from 10 AM to noon.");
    expect(say(forecast(NOW, Array(34).fill(-25).concat(10, 10, 10), 15), NOW, [], en, imperial)).toBe("Bare skin can freeze in 10 minutes, until about 5 PM tomorrow.");
    expect(say(forecast(NOW, Array(60).fill(-25).concat(10, 10, 10), 15), NOW, [], en, imperial)).toBe("Bare skin can freeze in 10 minutes, until about 7 PM on Saturday.");
    // At noon, of the night to come.
    const NOON = NOW + 5 * HOUR;
    const night = forecast(NOON, Array(6).fill(20).concat(Array(16).fill(-5), 20, 20), 15);
    expect(say({ ...night, daily: forecast(NOW, [], 15).daily }, NOON, [], en, imperial)).toBe("Bare skin can freeze in 30 minutes, from 6 PM until about 10 AM tomorrow.");
    expect(say(forecast(NOW, [20, 10, 5, 5].concat(Array(14).fill(-5), 10, 10), 15), NOW, [], en, imperial)).toBe("Bare skin can freeze in 30 minutes, from 11 AM until about 1 AM.");
    expect(say(forecast(NOW, [20, 10, -5, 5, 10, 10], 15), NOW, [], en, imperial)).toBeUndefined();
    expect(say(forecast(NOW, [20, 15, 12, 12], 15), NOW, [], en, imperial)).toBeUndefined();
  });
  it("in Spanish", () => {
    expect(say(forecast(NOW, MORNING, 15), NOW, [], es, metric)).toMatch(/^La piel descubierta puede congelarse en tan solo 10 minutos, hasta alrededor de las 11 a\. ?m\.$/);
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
