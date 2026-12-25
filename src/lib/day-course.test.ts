import { describe, expect, it } from "vitest";
import type { Forecast } from "./api/forecast-shape";
import { withDayChances } from "./day-chance";
import { dayCourse } from "./day-course";
import { briefingText } from "./alerting/extras";
import type { WatchConfig } from "./alerting/types";
import { translator } from "./i18n/core";
import "./i18n/all";
import { storedForecast } from "./stored-forecast";
import { dayDetail } from "./weather/forecast-detail";
import { nextRain } from "./weather/sentences";
import { UNIT_PRESETS } from "./weather/units";

const H = 3_600_000;
/** Willimantic, Connecticut, December 25, 1:30 AM. */
const MIDNIGHT = Date.parse("2026-12-25T05:00:00Z");
const NOW = MIDNIGHT + 1.5 * H;
type HourOf = [code: number, chance: number, mm?: number, cm?: number];
/** What falls in the hours that end at 1 AM, 2 AM … of the day, and none after. */
function forecast(hours: HourOf[], { daily = 73, tMax = 16.1, tMin = -1.7 } = {}): Forecast {
  const n = Array.from({ length: 48 }, (_, i) => i);
  const of = (i: number): HourOf => hours[i - 1] ?? [3, 2];
  return {
    lat: 41.71, lon: -72.21, elevation: 80, timezone: "America/New_York", utcOffsetSeconds: -18_000, fetchedAt: NOW, minutely15: null,
    current: { time: NOW / 1000, temp: 14.4, feelsLike: 14, code: 63, cloud: 100, isDay: 0, precip: 1, windSpeed: 3, windDir: 180, windGust: 5 },
    hourly: { time: n.map((i) => MIDNIGHT / 1000 + i * 3600), code: n.map((i) => of(i)[0]), precipProb: n.map((i) => of(i)[1]), precip: n.map((i) => of(i)[2] ?? 0), snowfall: n.map((i) => of(i)[3] ?? 0), temp: n.map((i) => (i <= 8 ? 14 : 1)), cloud: n.map(() => 90), wind10: n.map(() => 3), gust10: n.map(() => 5) },
    daily: { time: [MIDNIGHT / 1000, MIDNIGHT / 1000 + 86_400], code: [daily, 3], tMax: [tMax, 3], tMin: [tMin, -4], precipSum: [12, 0], precipProbMax: [100, 2], windMax: [5, 5], gustMax: [8, 8], uvMax: [1, 1] },
  } as unknown as Forecast;
}
const RAIN: HourOf = [63, 100, 1.5];
const WILLIMANTIC: HourOf[] = [...Array<HourOf>(8).fill(RAIN), [73, 59, 0.3, 0.2], [73, 24, 0.3, 0.2]];
const say = (lang: "en" | "es" = "en", now = NOW) => ({ t: translator(lang), units: UNIT_PRESETS.imperial, now });
const title = (hours: HourOf[], o = {}, now = NOW, lang: "en" | "es" = "en") => dayDetail(withDayChances(forecast(hours, o), null, now), 0, say(lang, now)).title.replace(/[\u00a0\u202f]/g, " ").replace(/ EST/g, "");
const cfg = { units: { temp: "F", wind: "mph" } } as unknown as WatchConfig;

describe("what a day is called", () => {
  it("a night of rain with an hour of snow after it isn't a day of snow", () => {
    const f = withDayChances(forecast(WILLIMANTIC), null, NOW);
    expect(f.daily.code[0]).toBe(63);
    const { title: name, lines } = dayDetail(f, 0, say());
    expect(name.replace(/[\u00a0\u202f]/g, " ").replace(" EST", "")).toBe("Today: Rain, then snow from 8 AM");
    expect(lines[0]).toBe("100% chance of rain or snow in the rest of the day.");
    // The same in the briefing, in what the widget and Android's briefing read, and in Spanish.
    expect(briefingText(f, cfg, NOW)).toMatch(/^Rain, then snow from 8\s?AM\. High 61°, low 29°\. 100% chance of rain or snow/);
    expect(title(WILLIMANTIC, {}, NOW, "es")).toBe("Hoy: Lluvia, luego nieve desde las 8 a. m.".replace("a. m.", title(WILLIMANTIC, {}, NOW, "es").match(/a\.\s?m\./)![0]));
    const s = storedForecast(f, f, NOW);
    expect(s.days[0]).toMatchObject({ code: 63, what: "rain or snow", runs: [{ kind: "rain" }, { kind: "snow", at: MIDNIGHT + 8 * H }] });
  });
  it("goes by the hours left: at 8:30 AM it's snow", () => {
    const now = MIDNIGHT + 8.5 * H;
    expect(title(WILLIMANTIC, {}, now)).toBe("Today: Snow");
    // Stored at half past one, read then.
    const f = withDayChances(forecast(WILLIMANTIC), null, NOW);
    const at8 = storedForecast(f, f, NOW).hours.find((h) => Date.parse(h.time) === MIDNIGHT + 8 * H);
    expect(at8?.left).toEqual({ code: 73, what: "snow" });
    expect(storedForecast(f, f, NOW).hours[0]).not.toHaveProperty("left");
  });
  it("one unlikely hour is no change; ice, thunder and heavy snow always are", () => {
    const after = (h: HourOf) => title([...Array<HourOf>(8).fill(RAIN), h]);
    expect(after([73, 40, 0.2])).toBe("Today: Rain");
    expect(after([75, 40, 0.2])).toBe("Today: Rain, then snow from 8 AM");
    expect(after([66, 25, 0.1])).toBe("Today: Rain, then freezing rain from 8 AM");
    expect(withDayChances(forecast([...Array<HourOf>(8).fill(RAIN), [66, 25, 0.1]], { daily: 66 }), null, NOW).daily.code[0]).toBe(66);
    expect(title([RAIN, RAIN, [66, 90, 1], RAIN, RAIN])).toBe("Today: Rain, freezing rain from 2 AM");
    expect(title([RAIN, RAIN, RAIN, [95, 60, 5]], { daily: 95 })).toBe("Today: Thunderstorm");
    expect(title([[95, 60, 5], [95, 60, 5], [95, 60, 5], [73, 80, 1], [73, 80, 1]], { daily: 95 })).toBe("Today: Thunderstorms, then snow from 3 AM");
  });
  it("tells up to three in order, and names what comes in turn", () => {
    const S: HourOf = [73, 90, 1, 1];
    const I: HourOf = [66, 90, 1];
    expect(title([S, S, S, I, I, RAIN, RAIN])).toBe("Today: Snow, then freezing rain from 3 AM, then rain from 5 AM");
    expect(title([RAIN, RAIN, S, S, RAIN, RAIN, S, S])).toBe("Today: Rain and snow");
    expect(title([S, S, S, S])).toBe("Today: Snow");
  });
  it("a later day's thunder stays, also when no hour has it", () => {
    const f = forecast([]);
    const later = { ...f, hourly: { ...f.hourly, code: f.hourly.code.map((_, i) => (i > 30 && i < 40 ? 63 : 3)), precipProb: f.hourly.precipProb.map(() => 60) }, daily: { ...f.daily, code: [3, 95] } } as Forecast;
    expect(withDayChances(later, null, NOW).daily.code[1]).toBe(95);
  });
  it("without the whole day's hours the day keeps its own name", () => {
    const f = forecast(WILLIMANTIC);
    const cut = { ...f, hourly: { ...f.hourly, time: f.hourly.time.slice(0, 12) } };
    expect(dayCourse(cut, 0, NOW)).toBeNull();
    expect(dayCourse(f, 1, NOW)).toBeNull();
  });
  it("a later day too, and the next rain goes along", () => {
    const f = forecast([]);
    const later = { ...f, hourly: { ...f.hourly, code: f.hourly.code.map((_, i) => (i > 26 && i <= 34 ? 63 : i === 35 ? 73 : 3)), precipProb: f.hourly.precipProb.map((_, i) => (i > 26 && i <= 34 ? 90 : i === 35 ? 55 : 1)) }, daily: { ...f.daily, code: [3, 73], precipProbMax: [1, 90] } } as Forecast;
    const g = withDayChances(later, null, NOW);
    expect(g.daily.code[1]).toBe(63);
    expect(nextRain(g, say())?.title).toMatch(/rain/i);
  });
});
