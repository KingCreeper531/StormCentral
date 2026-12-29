import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { wordNear } from "@/hooks/word-near";
import type { Forecast } from "@/lib/api/open-meteo";
import { qk } from "@/hooks/queries";
import { hourDetail } from "@/lib/weather/forecast-detail";
import { hourCode } from "@/lib/weather/hour-row";
import { hoursHeading, quietHeading, rainHeading } from "@/lib/weather/sentences";
import { translator } from "@/lib/i18n/core";
import { UNIT_PRESETS } from "@/lib/weather/units";
import type { AppLocation } from "@/store/app-store";
import { buildWidget } from "./alert-checks";

// Burlington, Vermont, December 28, 2026: rain at 38 °F by the forecast, snow at 33 °F at the airport.
const NOW = Date.parse("2026-12-28T23:20:00Z");
const DAY = Date.parse("2026-12-28T05:00:00Z") / 1000;
const PLACE = { lat: 44.48, lon: -73.21, name: "Burlington, VT" } as AppLocation;
const airport = { id: "KBTV", town: "Burlington", lat: 44.47, lon: -73.15, elevM: 101, at: NOW - 9 * 60_000, falls: "-SN BR", tempC: 0.6 };
let airports: object[] = [];
vi.mock("@/hooks/use-airports-now", () => ({ airportsNow: () => ({ queryKey: ["airports"], queryFn: () => Promise.resolve({ airports }) }) }));
afterEach(() => void vi.useRealTimers());

const time = Array.from({ length: 96 }, (_, i) => DAY + i * 3600);
const every = <T,>(v: T) => time.map(() => v);
const days = [0, 1, 2, 3];
const forecast = {
  source: "open-meteo", mixed: true, timezone: "America/New_York", utcOffsetSeconds: -18_000, elevation: 101, fetchedAt: NOW,
  current: { time: NOW / 1000 - 300, temp: 3.3, feelsLike: 1, code: 61, cloud: 100, rh: 90, isDay: 0, windSpeed: 2, windDir: 0, windGust: 4 },
  hourly: { ...Object.fromEntries(["rh", "pressureMsl", "surfacePressure", "cloudLow", "cloudMid", "cloudHigh", "wind80", "wind120", "wind180", "dir10", "dir80", "dir120", "dir180", "cape"].map((k) => [k, every(0)])), time, temp: every(3.3), feelsLike: every(1), dewPoint: every(1), code: every(61), precip: every(0.6), precipProb: every(90), snowfall: every(0), isDay: every(0), gust10: every(4), wind10: every(2), cloud: every(100), visibility: every(9000), uv: every(0) },
  daily: { time: days.map((d) => DAY + d * 86_400), code: days.map(() => 61), tMax: days.map(() => 4), tMin: days.map(() => 3), precipSum: days.map(() => 9), precipProbMax: days.map(() => 90), gustMax: days.map(() => 5), uvMax: days.map(() => 1), sunrise: [], sunset: [] },
  minutely15: { time: Array.from({ length: 12 }, (_, i) => NOW / 1000 - 300 + (i + 1) * 900), precip: Array.from({ length: 12 }, () => 0.2) },
} as unknown as Forecast;

/** The widget's and the page's own, from the same answers. */
async function both(near: object[], f: Forecast = forecast) {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  airports = near;
  const qc = new QueryClient();
  qc.setQueryData(qk.forecast(PLACE), f);
  const word = await wordNear(qc, PLACE, f);
  qc.setQueryData(["aviation", "word", PLACE.lat, PLACE.lon], word);
  return { page: word.onto(f, NOW), widget: buildWidget(qc, PLACE, "F") };
}

it("the widget has the page's own word and temperature, and until when they're good", async () => {
  const { page, widget } = await both([airport]);
  expect(page.current).toMatchObject({ code: 71, temp: expect.closeTo(0.6, 1) });
  expect(widget.now).toMatchObject({ code: 71, text: "Light snow", tempC: page.current.temp, until: new Date(airport.at + 3_600_000).toISOString() });
  // The hour called "Now" has the same number, not the forecast's of when it began.
  expect(widget.hours![0]!.tempC).toBe(widget.now!.tempC);
  // Its hours go back to the forecast's as the page's do, and only the one we're in has the snow.
  expect(widget.hours!.slice(0, 3).map((h) => h.code)).toEqual([71, 61, 61]);
  expect(widget.hours![2]!.tempC).toBeLessThan(3);
});

it("goes by the forecast alone where no airport says otherwise, and before one has answered", async () => {
  const { widget } = await both([{ ...airport, falls: "-RA", tempC: undefined }]);
  expect(widget.now).toMatchObject({ code: 61, tempC: 3.3 });
  expect(widget.now).not.toHaveProperty("until");
  const qc = new QueryClient();
  qc.setQueryData(qk.forecast(PLACE), forecast);
  expect(buildWidget(qc, PLACE, "F").now).toMatchObject({ code: 61, tempC: 3.3 });
});

it("the hour we're in has the snow in its icon and behind a tap, the next ones the forecast's rain", async () => {
  const { page } = await both([airport]);
  const i = page.hourly.time.findLastIndex((t) => t * 1000 <= NOW);
  expect([i, i + 1].map((k) => hourCode(page, k, NOW))).toEqual([71, 61]);
  const said = (k: number) => JSON.stringify(hourDetail(page, k, { t: translator("en"), units: UNIT_PRESETS.imperial, now: NOW } as Parameters<typeof hourDetail>[2]));
  expect(said(i)).toMatch(/snow/i);
  expect(said(i + 2)).not.toMatch(/of snow/i);
});

it("the airport's cold doesn't write ice into the hours after, which the forecast has as rain", async () => {
  const cold = { ...forecast, current: { ...forecast.current, temp: 1.7 }, hourly: { ...forecast.hourly, temp: every(1.7) } } as Forecast;
  const { page } = await both([{ ...airport, falls: "-FZRA", tempC: -3 }], cold);
  expect(page.current).toMatchObject({ code: 66, temp: expect.closeTo(-3, 1) });
  const say = { t: translator("en"), units: UNIT_PRESETS.imperial, now: NOW };
  expect(rainHeading(page, say)?.title).toBe("Freezing rain now");
  expect(quietHeading(page, say)).toMatch(/^Freezing rain now\./);
  // Nor into the last hour of a rain that ends.
  for (const last of [20, 21]) {
    const ends = { ...cold, hourly: { ...cold.hourly, code: time.map((_, i) => (i <= last ? 61 : 3)), precip: time.map((_, i) => (i <= last ? 0.6 : 0)), precipProb: time.map((_, i) => (i <= last ? 90 : 0)) } } as Forecast;
    const { page } = await both([{ ...airport, falls: "-FZRA", tempC: -4 }], ends);
    expect(rainHeading(page, say), `${last}`).toMatchObject({ title: "Freezing rain now", overSentence: null });
  }
});

it("the snow goes on in the next hours by the cold that is left, without a clock for its end", async () => {
  const mild = { ...forecast, current: { ...forecast.current, temp: 1.8 }, hourly: { ...forecast.hourly, temp: every(1.8) } } as Forecast;
  const { page, widget } = await both([{ ...airport, tempC: 0.2 }], mild);
  expect(widget.hours!.slice(0, 5).map((h) => h.code)).toEqual([71, 71, 61, 61, 61]);
  const say = { t: translator("en"), units: UNIT_PRESETS.imperial, now: NOW };
  expect(quietHeading(page, say)).toMatch(/^Light snow now\./);
  expect(rainHeading(page, say)?.title).toMatch(/^Light rain or snow until/);
  expect(hoursHeading(page, say) ?? "").not.toMatch(/rain all night/);
  // The forecast's own snow that turns to rain keeps its time.
  const own = { ...mild, current: { ...mild.current, code: 71 }, hourly: { ...mild.hourly, code: time.map((_, i) => (i <= 20 ? 71 : 61)) } } as Forecast;
  expect(quietHeading((await both([], own)).page, say)).toMatch(/rain from 8/);
});
