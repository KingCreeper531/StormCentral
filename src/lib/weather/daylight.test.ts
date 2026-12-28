import { describe, expect, it } from "vitest";
import "../i18n/all";
import { parseForecast } from "../api/forecast-shape";
import { translator } from "../i18n/core";
import { parseNwsGrid } from "../nws-grid";
import { sunAllDay } from "./daylight";
import { daylight, sunAllDayText } from "./daylight-panel";

const HOUR = 3600;
const MIDNIGHT = Date.parse("2026-12-25T09:00:00Z") / 1000;
const days = [0, 1, 2].map((d) => MIDNIGHT + d * 24 * HOUR);
const body = (sunrise: number[], sunset: number[], seconds: number[]) => ({
  latitude: 71.29, longitude: -156.79, elevation: 3, timezone: "America/Anchorage", utc_offset_seconds: -9 * HOUR,
  hourly: { time: days }, daily: { time: days, sunrise, sunset, daylight_duration: seconds },
});
const sun = (f: ReturnType<typeof parseForecast>) => [f.daily.sunrise[0], f.daily.sunset[0], sunAllDay(f.daily.daylight[0])];

describe("where the sun stays down or up all day", () => {
  it("has no rise and set at midnight", () => {
    expect(sun(parseForecast(body(days, days, [0, 0, 0])))).toEqual([null, null, "down"]);
    expect(sun(parseForecast(body(days, days.map((t) => t + 24 * HOUR), [86_400, 86_400, 86_400])))).toEqual([null, null, "up"]);
    const usual = days.map((t) => t + 10 * HOUR);
    expect(sun(parseForecast(body(usual, usual.map((t) => t + 5 * HOUR), [18_000, 18_000, 18_000])))).toEqual([usual[0], usual[0]! + 5 * HOUR, null]);
  });

  it("is known from the sun's own way too, for the weather service's forecast", () => {
    const at = (iso: string, lat: number, lon: number, timezone: string) => parseNwsGrid({ properties: { temperature: { values: [{ validTime: `${iso}/P4D`, value: -20 }] } } }, { lat, lon, timezone }, Date.parse(iso));
    expect(sun(at("2026-12-25T12:00:00+00:00", 71.29, -156.79, "America/Anchorage"))).toEqual([null, null, "down"]);
    expect(sun(at("2026-06-21T12:00:00+00:00", 71.29, -156.79, "America/Anchorage"))).toEqual([null, null, "up"]);
    expect(sun(at("2026-12-25T12:00:00+00:00", 61.22, -149.9, "America/Anchorage"))[2]).toBeNull();
  });

  it("is said in words, and only there", () => {
    const [en, es] = [translator("en"), translator("es")];
    expect([sunAllDayText(0, en), sunAllDayText(86_400, en), sunAllDayText(0, es), sunAllDayText(86_400, es)]).toEqual(["The sun doesn't rise today", "The sun doesn't set today", "Hoy no sale el sol", "Hoy no se pone el sol"]);
    expect([sunAllDayText(18_000, en), sunAllDayText(null, en), daylight(null, null, en)]).toEqual([null, null, undefined]);
  });
});
