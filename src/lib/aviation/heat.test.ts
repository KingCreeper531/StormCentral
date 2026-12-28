import { describe, expect, it } from "vitest";
import type { Forecast } from "../api/forecast-shape";
import { translator } from "../i18n/core";
import "../i18n/all";
import { UNIT_PRESETS } from "../weather/units";
import { heatNear, withHeat } from "./heat";
import type { AirportNow } from "./now";

/** Burlington, December 28, 2026, 2:33 PM: 39 °F on the page, 33 °F and light snow at the airport 3 miles away. */
const NOW = Date.parse("2026-12-28T19:33:00Z");
const [MIN, HOUR] = [60_000, 3_600_000];
const PLACE = { lat: 44.48, lon: -73.21, elevM: 101 };
const start = Date.parse("2026-12-28T05:00:00Z") / 1000;
const n = Array.from({ length: 48 }, (_, i) => i);
const forecast = ({ temp = 3.9, mixed = true, hourly = n.map((): number => temp) } = {}) =>
  ({
    ...PLACE, ...(mixed && { mixed }), timezone: "America/New_York", utcOffsetSeconds: -18_000,
    current: { time: NOW / 1000 - 300, temp, feelsLike: temp - 3, rh: 70 },
    hourly: { time: n.map((i) => start + i * 3600), temp: hourly, feelsLike: hourly.map((v) => v - 3), dewPoint: hourly.map((v) => v - 1) },
    daily: { time: [start, start + 86_400], tMin: [2.8, 1], tMax: [4.4, 3] },
  }) as unknown as Forecast;
const airport = (over: Partial<AirportNow> = {}, miles = 3): AirportNow => ({ id: "KBTV", town: "Burlington", lat: PLACE.lat, lon: PLACE.lon + (miles * 1.609) / 79.3, at: NOW - 39 * MIN, falls: "-SN BR", tempC: 0.6, elevM: 101, ...over });
const page = (f: Forecast, a: AirportNow[], now = NOW, place: { lat: number; lon: number; elevM?: number } = PLACE) => withHeat(f, now, heatNear(a, place, NOW));
const temp = (...x: Parameters<typeof page>) => Math.round(page(...x).current.temp! * 10) / 10;

describe("the big number while rain or snow falls at an airport nearby", () => {
  it("is the airport's, and the forecast's where nothing falls there or it's too far", () => {
    expect(temp(forecast(), [airport()])).toBe(0.6);
    expect(temp(forecast(), [airport({ falls: "RA", tempC: 8 })])).toBe(8);
    for (const a of [airport({ falls: "" }), airport({ falls: "TS" }), airport({}, 13), airport({ at: NOW - 76 * MIN }), airport({ tempC: undefined })]) expect(temp(forecast(), [a])).toBe(3.9);
    // The nearest one that can tell, not the one behind it.
    expect(temp(forecast(), [airport({ falls: "", tempC: 3 }), airport({ id: "KPBG" }, 6)])).toBe(3.9);
    // Only the mix was counted, and 9 °C apart is a broken thermometer.
    expect([temp(forecast({ mixed: false }), [airport()]), temp(forecast({ temp: 9.7 }), [airport()])]).toEqual([3.9, 9.7]);
  });
  it("goes by the place's height, and by what the forecast has become since the report", () => {
    expect(temp(forecast(), [airport({ elevM: 301 })])).toBe(1.9);
    // One degree warmer an hour by the forecast: at 1:54 PM it had 13.9, now 14.55.
    const f = forecast({ temp: 14.55, hourly: n.map((i) => i) });
    expect(temp(f, [airport({ tempC: 12.9 })])).toBe(13.6);
  });
  it("doesn't jump back when the rain stops, but fades", () => {
    const after = (hours: number) => temp(forecast(), [airport({ at: NOW - 5 * MIN, falls: "", wetAt: NOW - hours * HOUR })]);
    expect([1, 2, 4, 5, 6].map(after)).toEqual([0.6, 0.6, 2.3, 3.1, 3.9]);
  });
  it("takes the next hours, what it feels like and the day's low with it, less and less", () => {
    const [f, was] = [page(forecast(), [airport()]), forecast()];
    const at = (h: number) => Math.round((was.hourly.temp[14 + h]! - f.hourly.temp[14 + h]!) * 100) / 100;
    // 2 PM has begun; 3 PM, 4 PM, 5 PM, 8 PM and midnight.
    expect([0, 1, 2, 3, 6, 10].map(at)).toEqual([0, 2.71, 1.83, 1.5, 1.05, 0]);
    expect(f.current.feelsLike).toBeCloseTo(-2.4);
    expect(f.hourly.temp[15]! - f.hourly.feelsLike[15]!).toBeCloseTo(3);
    expect(f.hourly.temp.every((v, i) => f.hourly.dewPoint[i]! <= v!)).toBe(true);
    expect(f.daily.tMin).toEqual([expect.closeTo(0.6), 1]);
    expect(f.daily.tMax).toEqual([4.4, 3]);
    expect(page(forecast(), [airport({ falls: "RA", tempC: 8 })]).daily.tMax).toEqual([expect.closeTo(8), 3]);
    // Colder air of the same dampness is more humid.
    expect(f.current.rh).toBeGreaterThan(80);
  });
  it("says whose it is", () => {
    const said = (a: AirportNow, lang: "en" | "es" = "en") => page(forecast(), [a]).current.heat?.({ t: translator(lang), units: lang === "en" ? UNIT_PRESETS.imperial : UNIT_PRESETS.metric }).replace(/\s/g, " ");
    expect(said(airport())).toBe("Temperature by Burlington airport, 3 mi away.");
    expect(said(airport(), "es")).toBe("Temperatura según el aeropuerto de Burlington, a 5 km.");
    expect(said(airport({ station: "Central Park, New York" }))).toBe("Temperature by the weather station at Central Park, New York, 3 mi away.");
    expect(said(airport({ town: null }))).toBe("Temperature by a weather station 3 mi away.");
    expect(said(airport({ falls: "" }))).toBeUndefined();
  });
});
