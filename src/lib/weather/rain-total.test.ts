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
const forecast = (mm: (number | null)[], { mixed = true, quarters = null as number[] | null, snow = 0, temp = 14, code = {} as Record<number, number> } = {}) =>
  ({
    timezone: "America/New_York", current: {}, ...(mixed && { mixed: true }),
    hourly: { time: mm.map((_, i) => NOW / 1000 + (i + 1) * 3600), code: mm.map((_, i) => code[i] ?? 63), precip: mm, snowfall: mm.map(() => snow), temp: mm.map(() => temp) },
    minutely15: quarters && { time: quarters.map((_, i) => NOW / 1000 + (i + 1) * 900), precip: quarters },
  }) as unknown as Forecast;
const CALM = { flood: null, wary: false };
const said = (f: Forecast, how = CALM as { flood: string | null; wary: boolean }, lang: "en" | "es" = "en", now = NOW, units: UnitPrefs = UNIT_PRESETS.imperial) => {
  const r = rainTotal(f, { t: translator(lang), units, now }, END, how);
  return r && [r.force, r.total, r.flood].map((x) => x?.replace(/\s/g, " ").replace(" EST", "") ?? null);
};
/** Seven hours until 6 AM, dry after. */
const night = (mm: number) => [...Array<number>(7).fill(mm), 0];

describe("how hard it will rain, and how much more", () => {
  it("in a word that isn't surer than the forecast, and an amount until morning", () => {
    expect(said(forecast(night(3)))).toEqual(["Light to moderate, by the forecast.", "About 0.8 in more by 6 AM, usually no more than 1.5 in.", null]);
    expect(said(forecast(night(1)))![0]).toBe("Mostly light.");
    expect(said(forecast(night(1), { temp: 25 }))![0]).toBeNull();
    expect(said(forecast([1, 1, 6, 1, 1, 1, 1, 0]))![0]).toBe("It may be heavy at times.");
    expect(said(forecast([1, 1, 9, 1, 1, 1, 1, 0]))![0]).toBe("Heavy at times.");
    // What it stays under was only measured for the mix.
    expect(said(forecast(night(3), { mixed: false }))![1]).toBe("About 0.8 in more by 6 AM.");
    expect(said(forecast(night(3)), CALM, "es", NOW, UNIT_PRESETS.metric)![1]).toMatch(/^Alrededor de 20 mm más para las 6 a\. ?m\., por lo general no más de 40 mm\.$/);
  });
  it("counts what's left, and the 15 minutes where they have more", () => {
    expect(said(forecast([10, ...Array<number>(7).fill(0)]), CALM, "en", NOW + H / 2)![1]).toMatch(/^About 0\.2 in/);
    expect(said(forecast([1, 0, 0, 0, 0, 0, 0, 0], { quarters: [3, 3, 3, 3] }))).toEqual(["Heavy at times.", expect.stringMatching(/^About 0\.5 in/), null]);
  });
  it("makes nothing small beside a flood alert or a storm", () => {
    const flood = { flood: "Flash Flood Warning", wary: true };
    const GO = "The heaviest rain can be missing from the forecast. Go by the Flash Flood Warning.";
    expect(said(forecast(night(1)), flood)).toEqual([null, null, GO]);
    expect(said(forecast(night(3)), flood)).toEqual([null, null, GO]);
    expect(said(forecast([8, 8, 8, 8, 1, 1, 1, 0]), flood)).toEqual(["Heavy at times.", null, GO]);
    // An inch and more is said beside a watch or an advisory.
    const watch = { flood: "Flood Watch", wary: true };
    expect(said(forecast([8, 8, 8, 8, 1, 1, 1, 0]), watch)!.slice(0, 2)).toEqual(["Heavy at times.", "About 1.5 in more by 6 AM."]);
    // It rains on: the flood's sentence stands also where the hours don't give an amount.
    for (const f of [forecast(night(3), { snow: 0.1 }), forecast([3, null, 3, 3, 3, 3, 3, 3]), forecast([3, 3])]) expect(said(f, flood)).toEqual([null, null, GO]);
    // 1.49 in isn't "about 1", and beside a flood alert it's never rounded down.
    expect(said(forecast([9, 9, 9, 7, 3.8, 0, 0, 0]))![1]).toMatch(/^About 1\.5 in/);
    expect(said(forecast([9, 9, 9, 1.5, 0, 0, 0, 0]), watch)![1]).toMatch(/^About 1\.25 in/);
    expect(said(forecast(night(1)), { flood: null, wary: true })).toEqual([null, null, null]);
    expect(said(forecast(night(1)), flood, "es")![2]).toMatch(/^Al pronóstico le puede faltar la lluvia más fuerte\. Guíate por: /);
  });
  it("nothing without rain, for snow, or with an hour missing", () => {
    expect([said(forecast(night(0))), said(forecast(night(1), { snow: 1 })), said(forecast([1, null, 1, 1, 1, 1, 1, 1]))]).toEqual([null, null, null]);
  });
  it("no small word and no amount with thunder or ice in the hours, no limit in warm air", () => {
    for (const o of [{ code: { 3: 95 } as Record<number, number> }, { code: { 5: 66 } as Record<number, number> }, { temp: -2 }]) expect(said(forecast(night(1), o))).toEqual([null, null, null]);
    expect(said(forecast(night(8), { code: { 3: 95 } }))).toEqual(["Heavy at times.", null, null]);
    // Nor when a storm is near or the alerts aren't known in full, however much it is.
    expect(said(forecast(night(8)), { flood: null, wary: true })).toEqual(["Heavy at times.", null, null]);
    expect(said(forecast(night(3), { temp: 22 }))).toEqual(["Light to moderate, by the forecast.", "About 0.8 in more by 6 AM.", null]);
  });
  it("says when it goes on after the time it names, and nothing when its hours end sooner", () => {
    const on = (after: number[]) => said(forecast([...Array<number>(7).fill(0.5), ...after]));
    expect(on([0.5, 0.5])).toEqual(["Mostly light.", "About 0.1 in more by 6 AM, usually no more than 0.3 in. It goes on after that.", null]);
    expect(on([0.5, 12, 12])).toEqual([null, null, null]);
    // Also after a dry hour, and with thunder or ice instead of heavy rain.
    expect(on([0, 12])).toEqual([null, null, null]);
    expect(on([0, 0, 0, 0, 0, 0, 0, 12])![0]).toBe("Mostly light.");
    for (const c of [95, 66]) expect(said(forecast([...Array<number>(7).fill(0.5), 0.5, 0.5], { code: { 7: c } }))).toEqual([null, null, null]);
    expect(said(forecast([3, 3, 3, 3]))).toBeNull();
  });
  it("the word goes by the 15 minutes too, as the amount does", () => {
    expect(said(forecast(night(1), { quarters: [1.9, 1.9, 1.9, 1.9] }))![0]).toBe("Heavy at times.");
  });
});
