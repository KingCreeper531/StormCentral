import { afterEach, describe, expect, it, vi } from "vitest";
import { rainSlots } from "@/components/charts/rain-chart";
import type { Forecast } from "../api/open-meteo";
import { setTimePrefs } from "../clock";
import { translator } from "../i18n/core";
import { hourMarks } from "./hour-marks";
import { rainToCome } from "./rain-to-come";
import { UNIT_PRESETS } from "./units";

// As if the phone were in Norman, so times there carry no zone name.
vi.stubEnv("TZ", "America/Chicago");
afterEach(() => setTimePrefs({ clock: "auto", zone: "auto" }));

const HOUR = 3_600_000;
const MIDNIGHT = Date.parse("2023-04-20T05:00:00Z");
/** 50° at 6 AM, 72° from 3 to 5 PM, 58° at 10 PM. */
const DAY_F = [54, 53, 52, 51, 51, 50, 50, 52, 55, 58, 62, 65, 68, 70, 71, 72, 72, 72, 71, 68, 64, 61, 58, 56];
const sec = (h: number) => (MIDNIGHT + h * HOUR) / 1000;

/** Only what these functions read. */
function forecast({ tempF = (h: number) => DAY_F[h % 24]! as number | null, precip = () => 0 as number | null, quarters = null as null | { from: number; mm: (number | null)[] }, sunset = 20.1 as number | null, sunrise = 6.85 as number | null } = {}): Forecast {
  const hours = Array.from({ length: 72 }, (_, h) => h);
  const days = [0, 1, 2];
  return {
    timezone: "America/Chicago",
    hourly: { time: hours.map(sec), temp: hours.map((h) => { const f = tempF(h); return f == null ? null : ((f - 32) * 5) / 9; }), precip: hours.map(precip) },
    daily: { time: days.map((d) => sec(d * 24)), sunrise: days.map((d) => (sunrise == null ? null : sec(d * 24 + sunrise))), sunset: days.map((d) => (sunset == null ? null : sec(d * 24 + sunset))) },
    minutely15: quarters ? { time: quarters.mm.map((_, i) => quarters.from + (i + 1) * 900), precip: quarters.mm } : null,
  } as unknown as Forecast;
}

const opts = { t: translator("en"), units: { ...UNIT_PRESETS.imperial } };
const marks = (f: Forecast, hour: number, count = 25) =>
  hourMarks(f, MIDNIGHT + hour * HOUR, Array.from({ length: count }, (_, i) => Math.floor(hour) + i), opts).map((m) => ({ id: m.id, at: Math.round(m.at * 10) / 10, text: m.text.replace(/[\u202f\u00a0]/g, " ") }));

describe("hourMarks", () => {
  it("points at the warmest hours and the next sunset", () => {
    expect(marks(forecast(), 9.5)).toEqual([
      { id: "warmest", at: 7, text: "Warmest 3 to 5 PM" },
      { id: "sun", at: 11.1, text: "Sunset 8:06 PM" },
    ]);
  });

  it("names one hour when only one is the warmest", () => {
    expect(marks(forecast({ tempF: (h) => (h === 15 ? 74 : DAY_F[h % 24]!) }), 9.5)[0]).toEqual({ id: "warmest", at: 6, text: "Warmest at 3 PM" });
  });

  it("points at the sunrise in the evening, and at no warmest hour once it only cools down", () => {
    expect(marks(forecast(), 20.5)).toEqual([{ id: "sun", at: 10.9, text: "Sunrise 6:51 AM" }]);
  });

  it("leaves the sun out where it would sit on the warmest hours", () => {
    expect(marks(forecast({ sunset: 17.5 }), 9.5).map((m) => m.id)).toEqual(["warmest"]);
  });

  it("says nothing about hours it doesn't know, or a sun that doesn't set", () => {
    expect(marks(forecast({ tempF: (h) => (h === 14 ? null : DAY_F[h % 24]!) }), 9.5)).toEqual([]);
    expect(marks(forecast({ sunrise: null, sunset: null }), 9.5).map((m) => m.id)).toEqual(["warmest"]);
    expect(marks(forecast(), 9.5, 4)).toEqual([]);
  });

  it("calls no hour the warmest on a day that is the same throughout", () => {
    expect(marks(forecast({ tempF: () => 60, sunrise: null, sunset: null }), 9.5)).toEqual([]);
  });
});

describe("rainToCome", () => {
  it("adds up the hours left in the place's own day", () => {
    // Each amount is for the hour before: midnight's still belongs to today, the hours after it to tomorrow.
    const f = forecast({ precip: (h?: number) => ([10, 15, 24, 26].includes(h!) ? 2 : 0) });
    expect(rainToCome(f, MIDNIGHT + 12.5 * HOUR)).toBe(4);
    expect(rainToCome(f, MIDNIGHT + 9.5 * HOUR)).toBe(6);
  });

  it("is unknown when an hour is missing, not less", () => {
    expect(rainToCome(forecast({ precip: (h?: number) => (h === 18 ? null : 1) }), MIDNIGHT + 12.5 * HOUR)).toBeNull();
    expect(rainToCome(forecast({ precip: (h?: number) => (h === 8 ? null : 1) }), MIDNIGHT + 12.5 * HOUR)).toBe(12);
  });
});

describe("rainSlots", () => {
  const from = sec(12);
  it("starts with the quarter hour that has now in it, for three hours", () => {
    const slots = rainSlots(forecast({ quarters: { from, mm: Array.from({ length: 24 }, (_, i) => i / 10) } }), from * 1000 + 20 * 60_000);
    expect(slots).toHaveLength(12);
    expect(slots[0]).toEqual({ from: (from + 900) * 1000, mm: 0.1 });
    expect(slots.at(-1)!.from).toBe((from + 12 * 900) * 1000);
  });

  it("keeps an unknown amount unknown, and has nothing without 15-minute figures or once they're over", () => {
    expect(rainSlots(forecast({ quarters: { from, mm: [null, 1] } }), from * 1000 + 60_000)).toEqual([{ from: from * 1000, mm: null }, { from: (from + 900) * 1000, mm: 1 }]);
    expect(rainSlots(forecast(), from * 1000)).toEqual([]);
    expect(rainSlots(forecast({ quarters: { from, mm: [1, 1] } }), from * 1000 + 3 * HOUR)).toEqual([]);
  });
});
