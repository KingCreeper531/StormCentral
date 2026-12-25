import { describe, expect, it } from "vitest";
import { widgetSnapshot } from "./alerting/engine";
import { briefingText } from "./alerting/extras";
import type { Forecast } from "./api/forecast-shape";
import type { WatchConfig } from "./alerting/types";
import { isIce, isStorm, withDayChances } from "./day-chance";
import { isHeavySnow } from "./day-code";
import { translator } from "./i18n/core";
import "./i18n/all";
import { madeUpDays, MIDNIGHT, type MadeUp } from "./made-up-days";
import { storedForecast } from "./stored-forecast";
import { dayFalls } from "./weather/day-rain";
import { dayDetail } from "./weather/forecast-detail";
import { mixUs } from "./us-mix";
import { UNIT_PRESETS } from "./weather/units";

const cfg = (lang: "en" | "es") => ({ units: { temp: "F", wind: "mph" }, lang }) as unknown as WatchConfig;
const days = madeUpDays(600, 20261225);
/** The hours the day still has, by their codes in the finished forecast; without ice under 10%, and under 20% where an hour is unknown. */
const left = ({ f, now, k, hole }: MadeUp) => f.hourly.code.filter((c, i) => c != null && (!isIce(c) || (f.hourly.precipProb[i] ?? 100) >= (hole ? 20 : 10)) && f.hourly.time[i]! > f.daily.time[k]! && f.hourly.time[i]! <= f.daily.time[k + 1]! && f.hourly.time[i]! * 1000 > now) as number[];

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
    const raw = madeUpDays(600, 20261225, { withDayChances: (f) => f, mixUs });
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
    const of = some.map(({ f, now }) => {
      const at = f.hourly.time.flatMap((t, i) => (t * 1000 > now && t <= f.daily.time[1]! ? [i] : []));
      const s = storedForecast(f, f, now);
      const later = Math.min(now + 3 * 3_600_000, f.daily.time[1]! * 1000 - 60_000);
      const words = (when: number, lang: "en" | "es") => briefingText(withDayChances(f, null, when), cfg(lang), when).split(/ (?=High|Máxima)/)[0]!;
      const { kind } = dayFalls(f, 0, now);
      return JSON.stringify({
        now: Math.round(now), later: Math.round(later), code: f.daily.code[0], what: kind, en: words(now, "en"), es: words(now, "es"), then: words(later, "en"), entonces: words(later, "es"),
        // From when (seconds after midnight), code, chance, mm, cm.
        hours: at.map((i) => [f.hourly.time[i]! - MIDNIGHT - 3600, f.hourly.code[i] ?? -1, f.hourly.precipProb[i], f.hourly.precip[i], f.hourly.snowfall[i]]),
        stored: { utcOffsetSeconds: s.utcOffsetSeconds, days: s.days.slice(0, 1), hours: s.hours.filter((h) => Date.parse(h.time) <= later) },
      });
    });
    await expect(`[\n${of.join(",\n")}\n]\n`).toMatchFileSnapshot("../../android/app/src/test/resources/day-names.json");
  });
});
