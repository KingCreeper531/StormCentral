import { describe, expect, it } from "vitest";
import { widgetSnapshot } from "./alerting/widget";
import { briefingText } from "./alerting/extras";
import type { Forecast } from "./api/forecast-shape";
import type { WatchConfig } from "./alerting/types";
import { isIce, isStorm, withDayChances } from "./day-chance";
import { isHeavySnow } from "./day-code";
import { dayCourse } from "./day-course";
import { translator } from "./i18n/core";
import "./i18n/all";
import { madeUpDays, MIDNIGHT, type MadeUp } from "./made-up-days";
import { storedForecast } from "./stored-forecast";
import { dayFalls } from "./weather/day-rain";
import { dayDetail } from "./weather/forecast-detail";
import { mixUs } from "./us-mix";
import { UNIT_PRESETS } from "./weather/units";

const cfg = (lang: "en" | "es") => ({ units: { temp: "F", wind: "mph" }, lang }) as unknown as WatchConfig;
const SEED = Number(process.env.DAYS_SEED ?? 20261225);
const days = madeUpDays(Number(process.env.DAYS ?? 600), SEED);
/** The hours the day still has, by their codes in the finished forecast; without ice under 10%, and under 20% where an hour is unknown. */
const left = ({ f, now, k, hole }: MadeUp) => f.hourly.code.filter((c, i) => c != null && (!isIce(c) || (f.hourly.precipProb[i] ?? 100) >= (hole ? 20 : 10)) && f.hourly.time[i]! > f.daily.time[k]! && f.hourly.time[i]! <= f.daily.time[k + 1]! && f.hourly.time[i]! * 1000 > now) as number[];

/** Its hours left with heavy snow under the chance from which an hour has it. */
const faint = ({ f, now, k }: MadeUp) => f.hourly.code.filter((c, i) => (c ?? 0) < 51 && isHeavySnow(f.codes?.[i] ?? 0) && f.hourly.time[i]! > f.daily.time[k]! && f.hourly.time[i]! <= f.daily.time[k + 1]! && f.hourly.time[i]! * 1000 > now).length;

describe("600 made-up days with everything in them", () => {
  it("no ice, thunder or heavy snow to come is missing from the day's words, on the page or in the briefing", () => {
    const told = { ice: 0, storm: 0, heavy: 0 };
    days.forEach((d, n) => {
      const { title, lines } = dayDetail(d.f, d.k, { t: translator("en"), units: UNIT_PRESETS.imperial, now: d.now });
      const codes = left(d);
      for (const words of [title, ...(d.k ? [] : [briefingText(d.f, cfg("en"), d.now)])]) {
        const where = `day ${n} (${d.source}): ${codes.join(" ")}`;
        if (codes.some(isIce)) expect(words, where).toMatch(/freezing/i);
        if (codes.some(isStorm)) expect(words, where).toMatch(/thunder/i);
        if (codes.some((c) => c > 95)) expect(words, where).toMatch(/hail/i);
        // Heavy snow that's too unlikely to show for its hours, when there's much of it.
        if (codes.some((c) => c > 50) && faint(d) >= 3 && !d.hole) expect(words, where).toMatch(/heavy (snow|from)/i);
        if (codes.some(isHeavySnow) && !d.hole) expect(words, where).toMatch(/heavy snow|snow[^,]*, heavy from/i);
      }
      if (codes.some(isIce)) expect(lines[0]).toMatch(/freezing rain|^Little|^High/);
      told.ice += +codes.some(isIce);
      told.storm += +codes.some(isStorm);
      told.heavy += +codes.some(isHeavySnow);
    });
    expect(Math.min(told.ice, told.storm, told.heavy)).toBeGreaterThan(150);
  });

  it("briefing, widget and stored forecast are the same when the code for the days came too late and the app works them out itself (alert-checks)", () => {
    // The forecast as it was read, without its days worked out; the mix always works them out itself.
    const raw = madeUpDays(days.length, SEED, { withDayChances: (f) => f, mixUs });
    days.forEach((d, n) => {
      if (d.k || d.source === "mix") return;
      const late = withDayChances(raw[n]!.f, null, d.now);
      expect(briefingText(late, cfg("en"), d.now), `day ${n}`).toBe(briefingText(d.f, cfg("en"), d.now));
      expect(storedForecast(late, late, d.now), `day ${n}`).toEqual(storedForecast(d.f, d.f, d.now));
      const widget = (f: Forecast) => widgetSnapshot({ id: "x", name: "x", lat: f.lat, lon: f.lon }, "F", f, [], d.now).days;
      expect(widget(late), `day ${n}`).toEqual(widget(d.f));
    });
  });

  /** The same file is read by DayNamesTest.java: the code, the words and the chance's kind, from the hours and from what's stored. */
  it("is what Android's own words are tested with", async () => {
    const some = days.filter((d) => d.k === 0 && d.source === "us").slice(0, Number(process.env.JAVA_DAYS ?? 40));
    // Days made by hand: rain from 9 AM, both from noon, heavy snow from 3 PM, and thunder or ice that only the day itself has;
    // then unlikely ice before heavy snow, two dangers after rain, and unlikely thunder before rain.
    const { f: any, now: then } = days.find((d) => d.k === 0 && d.source === "us" && d.now < (MIDNIGHT + 8 * 3600) * 1000 && !d.hole)!;
    const three = [[9, 12, 63, 90], [12, 15, 68, 90], [15, 19, 75, 90]];
    const made = [
      { code: 95, parts: three, own: true },
      { code: 66, parts: three, own: true },
      { code: 75, parts: [[8, 15, 66, 35], [15, 23, 75, 90]] },
      { code: 75, parts: [[13, 15, 66, 32], [15, 23, 75, 90]] },
      { code: 75, parts: [[8, 12, 61, 85], [12, 16, 66, 85], [16, 23, 75, 90]] },
      { code: 95, parts: [[12, 14, 95, 30], [14, 20, 61, 90]] },
      { code: 95, parts: [[8, 9, 61, 90], [9, 11, 95, 30]] },
    ].map(({ code, parts, own = false }) => {
      const at = any.hourly.time.map((_, i) => parts.find(([a, b]) => i > a! && i <= b!) ?? [0, 0, 3, 3]);
      const f = { ...any, codes: undefined, hourly: { ...any.hourly, code: at.map((p) => p[2]!), precipProb: at.map((p) => p[3]!), precip: at.map((p) => (p[2]! > 50 ? 1.5 : 0)), snowfall: at.map((p) => (p[2] === 75 ? 2 : 0)), temp: at.map((p, i) => (p[2] === 75 ? -1 : any.hourly.temp[i]!)) }, daily: { ...any.daily, code: [code, ...any.daily.code.slice(1)] } };
      return { f: withDayChances(f, null, then), now: then, own };
    });
    const of = [...some.map((d) => ({ ...d, own: false })), ...made].map(({ f, now, own }) => {
      const at = f.hourly.time.flatMap((t, i) => (t * 1000 > now && t <= f.daily.time[1]! ? [i] : []));
      const s = storedForecast(f, f, now);
      const later = Math.min(now + 3 * 3_600_000, f.daily.time[1]! * 1000 - 60_000);
      const words = (when: number, lang: "en" | "es") => briefingText(withDayChances(f, null, when), cfg(lang), when, false, true).split(/ (?=High|Máxima)/)[0]!;
      const { kind } = dayFalls(f, 0, now);
      // All hours of the day, as the app stores them: without the last ones an hour that isn't known looks as if it were over.
      return JSON.stringify({
        now: Math.round(now), ...(dayCourse(f, 0, now)?.runs.some((r) => r.faint) && { faint: true }), ...(own && { own }), ...(dayCourse(f, 0, now)?.runs.some((r) => !r.maybe && (r.kind === "ice" || r.kind === "storm") && !at.some((i) => (f.hourly.precipProb[i] ?? 100) >= 50 && (r.kind === "ice" ? isIce : isStorm)(f.hourly.code[i] ?? 0))) && { sum: true }), later: Math.round(later), code: f.daily.code[0], what: kind, en: words(now, "en"), es: words(now, "es"), then: words(later, "en"), entonces: words(later, "es"),
        // From when (seconds after midnight), code, chance, mm, cm.
        hours: at.map((i) => [f.hourly.time[i]! - MIDNIGHT - 3600, f.hourly.code[i] ?? -1, f.hourly.precipProb[i], f.hourly.precip[i], f.hourly.snowfall[i]]),
        stored: { utcOffsetSeconds: s.utcOffsetSeconds, days: s.days.slice(0, 1), hours: s.hours.filter((h) => Date.parse(h.time) / 1000 < f.daily.time[1]!) },
      });
    });
    await expect(`[\n${of.join(",\n")}\n]\n`).toMatchFileSnapshot("../../android/app/src/test/resources/day-names.json");
  });
});
