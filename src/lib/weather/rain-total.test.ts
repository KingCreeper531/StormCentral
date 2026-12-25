import { describe, expect, it } from "vitest";
import type { Forecast } from "../api/forecast-shape";
import { translator } from "../i18n/core";
import "../i18n/all";
import { rainTotal } from "./rain-total";
import { UNIT_PRESETS, type UnitPrefs } from "./units";

const H = 3_600_000;
/** 11 PM in Boston; what counts is until 6 AM. */
const NOW = Date.parse("2026-12-25T04:00:00Z");
const END = NOW + 7 * H;
const forecast = (mm: (number | null)[], { mixed = true, quarters = null as number[] | null, snow = 0, temp = 14 } = {}) =>
  ({
    timezone: "America/New_York", ...(mixed && { mixed: true }),
    hourly: { time: mm.map((_, i) => NOW / 1000 + (i + 1) * 3600), precip: mm, snowfall: mm.map(() => snow), temp: mm.map(() => temp) },
    minutely15: quarters && { time: quarters.map((_, i) => NOW / 1000 + (i + 1) * 900), precip: quarters },
  }) as unknown as Forecast;
const CALM = { flood: null, wary: false };
const said = (f: Forecast, how = CALM as { flood: string | null; wary: boolean }, lang: "en" | "es" = "en", now = NOW, units: UnitPrefs = UNIT_PRESETS.imperial) => {
  const r = rainTotal(f, { t: translator(lang), units, now }, END, how);
  return r && [r.force, r.total, r.flood].map((x) => x?.replace(/\s/g, " ").replace(" EST", "") ?? null);
};
const night = (mm: number) => Array<number>(8).fill(mm);

describe("how hard it will rain, and how much more", () => {
  it("in a word that isn't surer than the forecast, and an amount until morning", () => {
    expect(said(forecast(night(3)))).toEqual(["Light to moderate, by the forecast.", "About 0.8 in more by 6 AM, usually no more than 1.5 in.", null]);
    expect(said(forecast(night(1)))![0]).toBe("Mostly light.");
    expect(said(forecast(night(1), { temp: 25 }))![0]).toBeNull();
    expect(said(forecast([1, 1, 6, 1, 1, 1, 1, 1]))![0]).toBe("It may be heavy at times.");
    expect(said(forecast([1, 1, 9, 1, 1, 1, 1, 1]))![0]).toBe("Heavy at times.");
    // What it stays under was only measured for the mix.
    expect(said(forecast(night(3), { mixed: false }))![1]).toBe("About 0.8 in more by 6 AM.");
    expect(said(forecast(night(3)), CALM, "es", NOW, UNIT_PRESETS.metric)![1]).toMatch(/^Unas 20 mm más para las 6 a\. ?m\., normalmente no más de 40 mm\.$/);
  });
  it("counts what's left, and the 15 minutes where they have more", () => {
    expect(said(forecast([10, ...Array<number>(7).fill(0)]), CALM, "en", NOW + H / 2)![1]).toMatch(/^About 0\.2 in/);
    expect(said(forecast([1, 0, 0, 0, 0, 0, 0, 0], { quarters: [3, 3, 3, 3] }))).toEqual(["It may be heavy at times.", expect.stringMatching(/^About 0\.5 in/), null]);
  });
  it("makes nothing small beside a flood alert or a storm", () => {
    const flood = { flood: "Flash Flood Warning", wary: true };
    const GO = "The heaviest rain can be missing from the forecast. Go by the Flash Flood Warning.";
    expect(said(forecast(night(1)), flood)).toEqual([null, null, GO]);
    expect(said(forecast(night(3)), flood)).toEqual([null, null, GO]);
    expect(said(forecast([8, 8, 8, 8, 1, 1, 1, 1]), flood)).toEqual(["Heavy at times.", "About 1 in more by 6 AM.", GO]);
    expect(said(forecast(night(1)), { flood: null, wary: true })).toEqual([null, null, null]);
    expect(said(forecast(night(1)), flood, "es")![2]).toMatch(/^Al pronóstico le puede faltar la lluvia más fuerte\. Guíate por: /);
  });
  it("nothing without rain, for snow, or with an hour missing", () => {
    expect([said(forecast(night(0))), said(forecast(night(1), { snow: 1 })), said(forecast([1, null, 1, 1, 1, 1, 1, 1]))]).toEqual([null, null, null]);
  });
});
