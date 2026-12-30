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
    hourly: { time: n.map((i) => MIDNIGHT / 1000 + i * 3600), code: n.map((i) => of(i)[0]), precipProb: n.map((i) => of(i)[1]), precip: n.map((i) => of(i)[2] ?? 0), snowfall: n.map((i) => of(i)[3] ?? 0), temp: n.map((i) => (i <= 8 && of(i)[0] < 70 ? 14 : 1)), cloud: n.map(() => 90), wind10: n.map(() => 3), gust10: n.map(() => 5) },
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
    expect(after([75, 40, 0.2])).toBe("Today: Rain, then heavy snow from 8 AM");
    expect(after([66, 25, 0.1])).toBe("Today: Rain, then freezing rain possible from 8 AM");
    expect(withDayChances(forecast([...Array<HourOf>(8).fill(RAIN), [66, 25, 0.1]], { daily: 66 }), null, NOW).daily.code[0]).toBe(66);
    expect(title([RAIN, RAIN, [66, 90, 1], RAIN, RAIN])).toBe("Today: Rain, freezing rain from 2 AM");
    // Thunder has its own hour, not the one the rain began at; the rain after it is still the storm's.
    expect(title([RAIN, RAIN, RAIN, [95, 60, 5], RAIN], { daily: 95 })).toBe("Today: Rain, then thunderstorms from 3 AM");
    expect(title([RAIN, [95, 60, 5], RAIN], { daily: 95 })).toBe("Today: Thunderstorm");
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
  it("heavy snow is said, and from 5 cm or three hours of it on names the day", () => {
    const HEAVY: HourOf = [75, 90, 2, 2.5];
    const code = (hours: HourOf[]) => withDayChances(forecast(hours, { daily: 75 }), null, NOW).daily.code[0];
    const evening = [...Array<HourOf>(12).fill(RAIN), ...Array<HourOf>(5).fill(HEAVY)];
    expect(code(evening)).toBe(75);
    expect(title(evening)).toBe("Today: Rain, then heavy snow from noon");
    expect(code([...Array<HourOf>(12).fill([65, 90, 5]), ...Array<HourOf>(3).fill([75, 90, 0.5, 0.5])])).toBe(75);
    expect(code([...Array<HourOf>(12).fill(RAIN), [73, 90, 0.3, 0.2], [73, 90, 0.3, 0.2]])).toBe(63);
    expect(title(Array<HourOf>(9).fill(HEAVY))).toBe("Today: Heavy snow");
    // A little freezing drizzle after it is in the words.
    expect(code([...Array<HourOf>(14).fill(HEAVY), [56, 90, 0.1]])).toBe(75);
    expect(title([...Array<HourOf>(14).fill(HEAVY), [56, 90, 0.1]])).toBe("Today: Heavy snow, then freezing rain from 2 PM");
    expect(code([...Array<HourOf>(14).fill(HEAVY), [66, 90, 1]])).toBe(66);
  });
  it("an ice storm with an hour of thunder stays one of ice", () => {
    const ICE: HourOf = [66, 90, 1];
    const f = withDayChances(forecast([...Array<HourOf>(6).fill(RAIN), ...Array<HourOf>(10).fill(ICE), [95, 60, 5]], { daily: 95 }), null, NOW);
    expect(f.daily.code[0]).toBe(66);
    expect(dayDetail(f, 0, say()).lines[0]).toBe("100% chance of rain or freezing rain in the rest of the day.");
    expect(title([...Array<HourOf>(6).fill(RAIN), ...Array<HourOf>(10).fill(ICE), [95, 60, 5]], { daily: 95 })).toBe("Today: Rain, then freezing rain from 6 AM, then thunderstorms from 4 PM");
  });
  it("more than three changes: every kind once, each danger with its time", () => {
    const [S, I]: HourOf[] = [[73, 90, 1, 0.3], [66, 90, 1]];
    const of = (...list: [HourOf | undefined, number][]) => list.flatMap(([h, n]) => Array<HourOf>(n).fill(h!));
    expect(title(of([RAIN, 3], [S, 9], [RAIN, 2], [I, 2]))).toBe("Today: Rain and snow, freezing rain from 2 PM");
    expect(title(of([RAIN, 3], [S, 9], [RAIN, 2], [I, 2]), {}, NOW, "es")).toMatch(/^Hoy: Lluvia y nieve, lluvia helada desde las 2/);
    expect(title(of([RAIN, 3], [I, 2], [RAIN, 3], [I, 3], [[75, 90, 3, 3], 9]))).toBe("Today: Rain, freezing rain from 3 AM, heavy snow from 11 AM");
    expect(title(of([I, 3], [RAIN, 2], [I, 2], [S, 2]))).toBe("Today: Freezing rain, rain and snow");
    expect(title(of([S, 3], [I, 1], [[95, 90, 5], 1], [S, 3]))).toBe("Today: Snow, freezing rain from 3 AM, thunderstorms from 4 AM");
  });
  it("the chance is said of all that has it", () => {
    const line = (hours: HourOf[]) => dayDetail(withDayChances(forecast(hours), null, NOW), 0, say()).lines[0];
    expect(line([...Array<HourOf>(8).fill(RAIN), [66, 25, 0.1]])).toBe("100% chance of rain or freezing rain in the rest of the day.");
    expect(line([...Array<HourOf>(15).fill([73, 95, 1, 1]), [66, 95, 1]])).toBe("99% chance of snow or freezing rain in the rest of the day.");
  });
  it("many small chances of rain, and one of snow, are rain; and what's over leaves no snow at 57 °F", () => {
    const small = forecast([...Array<HourOf>(10).fill([61, 18, 0.2]), [73, 18, 0.2, 0.1]]);
    const f = withDayChances(small, null, NOW);
    expect(f.daily.precipProbMax[0]).toBeGreaterThanOrEqual(20);
    expect(f.daily.code[0]).toBe(61);
    // 9:30 AM: rain until 8, snow until 9, then overcast at 12% an hour and warm.
    const now = MIDNIGHT + 9.5 * H;
    const after = forecast([...Array<HourOf>(8).fill(RAIN), [73, 45, 0.3, 0.2], ...Array<HourOf>(15).fill([3, 12])]);
    const warm = { ...after, hourly: { ...after.hourly, temp: after.hourly.temp.map(() => 14) } };
    const g = withDayChances(warm, null, now);
    expect(g.daily.precipProbMax[0]).toBeGreaterThanOrEqual(20);
    expect(briefingText(g, cfg, now)).toMatch(/^Light rain\. .*% chance of rain\b(?! or)/);
    // At freezing it may still be snow.
    expect(withDayChances({ ...after, hourly: { ...after.hourly, temp: after.hourly.temp.map(() => 0) } }, null, now).daily.code[0]).toBe(71);
  });
  it("what's over isn't stored as still to come", () => {
    const f = withDayChances(forecast([RAIN, RAIN, RAIN, [73, 95, 1, 1], [73, 95, 1, 1]]), null, NOW);
    const at7 = storedForecast(f, f, NOW).hours.find((h) => Date.parse(h.time) === MIDNIGHT + 7 * H);
    expect(at7?.left).toEqual({ code: 3, what: "rain" });
  });
  it("a day whose hours aren't all known keeps its own name, and so does one with another source's hours", () => {
    const f = forecast(WILLIMANTIC);
    expect(dayCourse({ ...f, hourly: { ...f.hourly, code: f.hourly.code.map((c, i) => (i === 20 ? null : c)) } }, 0, NOW)).toBeNull();
    expect(dayCourse({ ...f, hoursTo: MIDNIGHT / 1000 + 12 * 3600 }, 0, NOW)).toBeNull();
    expect(dayCourse({ ...f, hoursTo: MIDNIGHT / 1000 + 24 * 3600 }, 0, NOW)).not.toBeNull();
  });
  it("a later day's thunder that none of its hours has is in the words", () => {
    const f = forecast([]);
    const at = (i: number) => (i > 30 && i <= 38 ? 63 : i > 38 && i < 44 ? 73 : 3);
    const g = withDayChances({ ...f, hourly: { ...f.hourly, code: f.hourly.code.map((_, i) => at(i)), precipProb: f.hourly.precipProb.map((_, i) => (at(i) > 50 ? 90 : 2)) }, daily: { ...f.daily, code: [3, 95] } } as Forecast, null, NOW);
    expect(dayDetail(g, 1, say()).title.replace(/[\u00a0\u202f]/g, " ").replace(" EST", "")).toBe("Saturday, December 26: Rain from 6 AM, then snow from 2 PM EST, thunderstorms possible");
  });
  const F: HourOf = [73, 90, 0.2, 0.2];
  const HEAVY: HourOf = [75, 90, 2.5, 3];
  const times = (n: number, h: HourOf) => Array<HourOf>(n).fill(h);
  const codeOfDay = (hours: HourOf[], daily: number, now = NOW) => withDayChances(forecast(hours, { daily }), null, now).daily.code[0];
  it("heavy snow has its own hour, not the light snow's before it", () => {
    const day = [...times(9, RAIN), ...times(9, F), ...times(5, HEAVY)];
    expect(title(day)).toBe("Today: Rain, then snow from 9 AM, heavy from 6 PM");
    expect(title(day, {}, MIDNIGHT + 10.5 * H)).toBe("Today: Snow, heavy from 6 PM");
    expect(title(day, {}, MIDNIGHT + 18.5 * H)).toBe("Today: Heavy snow");
    expect(title(day, {}, NOW, "es")).toMatch(/^Hoy: Lluvia, luego nieve desde las 9 a\. ?m\., fuerte desde las 6 p\. ?m\.$/);
    expect(title([...times(4, RAIN), ...times(3, F), ...times(2, RAIN), [66, 90, 1], ...times(4, F), ...times(4, HEAVY)])).toBe("Today: Rain and snow, freezing rain from 9 AM, heavy snow from 2 PM");
  });
  it("ice or thunder in the hours that are known leads, though one hour isn't", () => {
    const f = forecast([...times(5, RAIN), ...times(6, [66, 90, 1]), ...times(6, RAIN)], { daily: 63 });
    const hole = { ...f, hourly: { ...f.hourly, code: f.hourly.code.map((c, i) => (i === 23 ? null : c)) } };
    const g = withDayChances(hole, null, NOW);
    expect(g.daily.code[0]).toBe(66);
    expect(briefingText(g, cfg, NOW)).toMatch(/^Freezing rain from 5\s?AM\. Rain\. /);
    // Without any the day keeps its own name.
    const plain = forecast(times(12, RAIN), { daily: 73 });
    expect(withDayChances({ ...plain, hourly: { ...plain.hourly, code: plain.hourly.code.map((c, i) => (i === 23 ? null : c)) } }, null, NOW).daily.code[0]).toBe(73);
  });
  it("today's own thunder that no hour of the day has stays; from an hour that's over it doesn't", () => {
    expect(codeOfDay(times(8, RAIN), 95)).toBe(95);
    expect(title([...times(4, RAIN), ...times(5, [73, 90, 1, 1])], { daily: 95 })).toBe("Today: Rain, then snow from 4 AM, thunderstorms possible");
    expect(codeOfDay([[95, 90, 3], ...times(8, RAIN)], 95)).toBe(63);
  });
  it("ice names the day from 20% on, and is in its words from 10%", () => {
    const rain = times(14, [63, 92, 1]);
    expect([3, 15, 20].map((p) => codeOfDay([RAIN, [56, p, 0.1], ...rain], 63))).toEqual([63, 63, 56]);
    expect([3, 15].map((p) => title([RAIN, RAIN, [56, p, 0.1], ...rain]))).toEqual(["Today: Rain", "Today: Rain, freezing rain possible from 2 AM"]);
    // Nothing but ice, however unlikely, isn't called rain.
    expect(codeOfDay([[3, 2], [3, 2], ...times(8, [66, 15, 0.2])], 66)).toBe(66);
  });
  it("several unlikely hours of snow count together, a single one doesn't", () => {
    const wet: HourOf = [61, 45, 0.7];
    const turns = Array.from({ length: 14 }, (_, i): HourOf => (i % 2 ? wet : [73, 40, 0.4, 0.3]));
    expect(title([wet, wet, ...turns])).toBe("Today: Rain and snow");
    expect(title([...times(8, RAIN), [73, 48, 1.5, 1.5]])).toBe("Today: Rain, then snow from 8 AM");
    expect(title([...times(8, RAIN), [73, 48, 0.4, 0.4]])).toBe("Today: Rain");
  });
  it("ice that's over leaves the sky's name, in a forecast hours old", () => {
    const f = withDayChances({ ...forecast([...times(5, [3, 2]), [56, 60, 0.1], ...times(6, RAIN)], { daily: 63 }), us: false, lat: 50, lon: 8 }, null, MIDNIGHT + 4.5 * H);
    expect(f.daily.code[0]).toBe(56);
    expect(withDayChances(f, null, MIDNIGHT + 9 * H).daily.code[0]).toBe(63);
    expect(withDayChances(withDayChances(f, null, MIDNIGHT + 9 * H), null, MIDNIGHT + 14 * H).daily.code[0]).toBe(3);
    expect(withDayChances(f, null, MIDNIGHT + 14 * H).daily.code[0]).toBe(3);
  });
  it("an hour of rain mixed with snow doesn't name a day of rain, and long freezing drizzle leads before a little heavy snow", () => {
    expect(codeOfDay([...times(10, [65, 95, 5]), [68, 30, 1]], 68)).toBe(65);
    expect(codeOfDay([RAIN, RAIN, ...times(5, [68, 90, 1])], 68)).toBe(68);
    expect(codeOfDay([[3, 2], ...times(14, [56, 95, 0.2]), ...times(3, [75, 22, 2, 2])], 75)).toBe(56);
  });
  const DRY: HourOf = [3, 2];
  const HAIL: HourOf = [96, 70, 5];
  const at7 = MIDNIGHT + 7.1 * H;
  it("hail is in the words, at its own hour", () => {
    const day = [...times(10, DRY), ...times(3, [80, 60, 1]), [95, 70, 3] as HourOf, ...times(2, HAIL), ...times(2, [80, 60, 1])];
    expect(title(day, { daily: 96 }, at7)).toBe("Today: Rain from 10 AM, then thunderstorms from 1 PM, with hail from 2 PM");
    expect(title(day, { daily: 96 }, at7, "es")).toMatch(/^Hoy: Lluvia desde las 10 a\. ?m\., luego tormentas eléctricas desde la 1 p\. ?m\., con granizo desde las 2 p\. ?m\.$/);
    expect(title([...times(8, DRY), HAIL, F, F], { daily: 96 }, at7)).toBe("Today: Thunderstorms with hail, then snow from 9 AM");
    expect(title([...times(8, DRY), HAIL], { daily: 96 }, at7)).toBe("Today: Thunderstorm, hail");
  });
  it("the first of several things has its time too, and an hour of rain right before the thunder is the storm's", () => {
    const storm = times(3, [95, 70, 3]);
    expect(title([...times(15, DRY), [80, 60, 1], ...storm], { daily: 95 }, at7)).toBe("Today: Thunderstorm");
    expect(title([...times(18, DRY), ...times(2, RAIN), ...times(3, F)], {}, at7)).toBe("Today: Rain from 6 PM, then snow from 8 PM");
    expect(title([...times(8, DRY), ...times(2, RAIN), ...times(3, F)], {}, at7)).toBe("Today: Rain, then snow from 10 AM");
  });
  it("much heavy snow under 20% beside likelier rain is a chance of it, and doesn't name the day", () => {
    const day = [...times(9, DRY), ...times(4, [63, 80, 1]), DRY, ...times(8, [75, 19, 2.5, 2.5])];
    expect(codeOfDay(day, 75, at7)).toBe(63);
    expect(title(day, { daily: 75 }, at7)).toBe("Today: Rain from 9 AM, then a chance of heavy snow from 2 PM");
    expect(title(day, { daily: 75 }, at7, "es")).toMatch(/, luego posibilidad de nieve fuerte desde las 2 p\. ?m\.$/);
    // Two hours aren't much.
    expect(title([...times(9, DRY), ...times(4, [63, 80, 1]), ...times(2, [75, 19, 1, 1])], { daily: 75 }, at7)).toBe("Today: Rain");
  });
  it("three hours of ice or more are told however unlikely, and ice alone is never called snow", () => {
    expect(title([RAIN, RAIN, ...times(3, RAIN), ...times(6, [67, 9, 1])], { daily: 67 })).toBe("Today: Rain, then heavy freezing rain possible from 5 AM");
    for (const n of [2, 10]) expect(codeOfDay([DRY, DRY, ...times(n, [66, 8, 0.2]), ...times(20 - n, [3, 12])], 66)).toBe(66);
  });
  it("a forecast some hours old is called after what's left, also where that's unlikely", () => {
    const f = forecast([...times(5, [63, 60, 1]), DRY, ...times(14, [75, 18, 2, 2])], { daily: 75 });
    const old = withDayChances({ ...f, hourly: { ...f.hourly, temp: f.hourly.temp.map(() => -2) } }, null, MIDNIGHT + 2.2 * H);
    expect(old.daily.code[0]).toBe(63);
    expect(withDayChances(old, null, at7).daily.code[0]).toBe(75);
    // Rain that's over leaves no rain where it freezes.
    const over = withDayChances({ ...forecast([...times(5, [63, 60, 1]), ...times(19, [3, 14])]), }, null, MIDNIGHT + 2.2 * H);
    expect(withDayChances({ ...over, hourly: { ...over.hourly, temp: over.hourly.temp.map(() => -5) } }, null, at7).daily.code[0]).toBe(71);
  });
  it("rain and snow mixed is said from two hours on, and names the day when it's most of it", () => {
    const M: HourOf = [68, 80, 1];
    expect(title([DRY, ...times(7, [61, 30, 1]), ...times(6, M)])).toBe("Today: Rain, then rain and snow from 8 AM");
    expect(codeOfDay([DRY, ...times(7, [61, 30, 1]), ...times(6, M)], 68)).toBe(68);
    expect(title([...times(8, M), ...times(8, F)])).toBe("Today: Rain and snow, then snow from 8 AM");
    expect(title([...times(4, M), ...times(4, RAIN), ...times(4, M)])).toBe("Today: Rain and snow");
  });
  it("another source's own thunder isn't there any more once the hours left are dry", () => {
    expect(codeOfDay(times(24, DRY), 95, MIDNIGHT + 20 * H)).toBeLessThan(51);
    expect(codeOfDay(times(24, RAIN), 95, MIDNIGHT + 20 * H)).toBe(95);
  });
  it("past Google's own hours the day keeps Google's name", () => {
    const f = forecast([], { daily: 3 });
    for (const code of [95, 75, 65]) {
      const g = { ...f, source: "google", hoursTo: MIDNIGHT / 1000 + 86_400, daily: { ...f.daily, code: [3, code], precipProbMax: [2, 80] } } as Forecast;
      expect(withDayChances(g, null, NOW).daily.code[1]).toBe(code);
    }
  });
  it("Google's own thunder stays in a morning whose hours are dry but have a chance", () => {
    const at = (p: number) => withDayChances({ ...forecast(times(24, [3, p]), { daily: 95 }), source: "google" } as Forecast, null, at7).daily.code[0];
    expect(at(35)).toBe(95);
    expect(at(5)).toBeLessThan(51);
  });
  it("likely snow stands before a chance of heavy snow", () => {
    const day = [...times(8, DRY), ...times(3, [75, 15, 1, 1]), ...times(4, [71, 95, 0.4, 0.3])];
    expect(title(day, { daily: 75 }, at7)).toBe("Today: Snow from 11 AM, a chance of heavy snow from 8 AM");
  });
  it("in the notification what is dangerous stands first", () => {
    const notice = (hours: HourOf[], lang: "en" | "es" = "en") => briefingText(withDayChances(forecast(hours), null, at7), { ...cfg, lang }, at7).replace(/\s/g, " ").replace(/ (High|Máxima).*/, "");
    const ICE: HourOf = [66, 90, 1];
    const day = [...times(12, RAIN), ...times(4, F), ...times(5, ICE)];
    expect(notice(day)).toBe("Freezing rain from 4 PM. Rain, then snow from 12 PM.");
    expect(notice(day, "es")).toMatch(/^Lluvia helada desde las 4 p\. ?m\. Lluvia, luego nieve desde las 12 p\. ?m\.$/);
    // The page has them in order.
    expect(title(day, {}, at7)).toBe("Today: Rain, then snow from noon, then freezing rain from 4 PM");
    expect(notice([...times(12, RAIN), ...times(5, ICE)])).toBe("Freezing rain from 12 PM. Before that, rain.");
    expect(notice([...times(12, RAIN), ...times(5, ICE)], "es")).toMatch(/^Lluvia helada desde las 12 p\. ?m\. Antes, lluvia\.$/);
    // Two of them; what comes and goes; snow that gets heavy after rain; and rain that's still hours away.
    expect(notice([...times(8, DRY), ...times(4, RAIN), ...times(4, ICE), ...times(8, [75, 90, 2, 2])])).toBe("Freezing rain from 12 PM, heavy snow from 4 PM. Before that, rain.");
    expect(notice([...times(10, DRY), ...times(2, RAIN), ...times(4, ICE), ...times(8, [75, 90, 2, 2])])).toBe("Freezing rain from 12 PM, heavy snow from 4 PM. Rain from 10 AM.");
    expect(notice([...times(9, RAIN), ...times(3, F), ...times(3, RAIN), ...times(5, ICE)])).toBe("Freezing rain from 3 PM. Rain and snow.");
    expect(notice([...times(9, RAIN), ...times(5, [71, 80, 0.4, 0.4]), ...times(5, [75, 90, 2, 2])])).toBe("Heavy snow from 2 PM. Rain, then snow from 9 AM.");
    // First anyway: in order.
    expect(notice([...times(9, ICE), ...times(4, F), ...times(5, RAIN)])).toBe("Freezing rain, then snow from 9 AM, then rain from 1 PM.");
  });
  it("ice and thunder without a likely hour are possible, whatever is likely beside them", () => {
    const both = (hours: HourOf[], daily: number) => {
      const f = withDayChances(forecast(hours, { daily }), null, at7);
      return [title(hours, { daily }, at7), ...(["en", "es"] as const).map((lang) => briefingText(f, { ...cfg, lang }, at7).replace(/\s/g, " ").replace(/ (High|Máxima).*/, ""))];
    };
    const snowy = both([...times(8, DRY), ...times(5, DRY), ...times(2, [66, 32, 0.5]), ...times(9, [75, 90, 2.2, 2.2])], 75);
    expect(snowy.slice(0, 2)).toEqual(["Today: Freezing rain possible from 1 PM, then heavy snow from 3 PM", "Freezing rain possible from 1 PM, then heavy snow from 3 PM."]);
    expect(snowy[2]).toMatch(/^Posible lluvia helada desde la 1 p\. ?m\., luego nieve fuerte desde las 3 p\. ?m\.$/);
    const storm = both([...times(9, DRY), ...times(2, [95, 30, 1]), ...times(3, DRY), ...times(6, [61, 90, 1])], 95);
    expect(storm.slice(0, 2)).toEqual(["Today: Thunderstorms possible from 9 AM, then rain from 2 PM", "Thunderstorms possible from 9 AM, then rain from 2 PM."]);
    // Unlikely each, likely together: 80% by the heading, so nothing is just "possible" here.
    expect(both([...times(8, DRY), ...times(7, [66, 35, 0.5]), ...times(9, [75, 90, 2.2, 2.2])], 75)[1]).toBe("Freezing rain, then heavy snow from 3 PM.");
    expect(both([...times(9, DRY), ...times(5, [95, 35, 1])], 95)[1]).toBe("Thunderstorm.");
    expect(both([...times(9, DRY), ...times(2, [95, 30, 1])], 95).slice(0, 2)).toEqual(["Today: Thunderstorms possible from 9 AM", "Thunderstorms possible from 9 AM."]);
    // Rain after likely thunder is the storm's; an hour of likely rain before unlikely thunder is rain.
    expect(both([...times(9, DRY), ...times(2, [95, 70, 1]), ...times(2, [61, 90, 1])], 95).slice(0, 2)).toEqual(["Today: Thunderstorm", "Thunderstorm."]);
    expect(both([...times(9, DRY), [61, 90, 1], ...times(2, [95, 30, 1])], 95)[1]).toBe("Thunderstorms possible from 10 AM. Rain from 9 AM.");
  });
  it("and what only the day itself has stays possible behind it", () => {
    const notice = (daily: number, hours: HourOf[], lang: "en" | "es" = "en") => briefingText(withDayChances(forecast(hours, { daily }), null, at7), { ...cfg, lang }, at7).replace(/\s/g, " ").replace(/ (High|Máxima).*/, "");
    const day = [...times(9, DRY), ...times(3, RAIN), ...times(3, [68, 90, 1]), ...times(4, [75, 90, 2, 2])] as HourOf[];
    expect(notice(63, day)).toBe("Heavy snow from 3 PM. Rain from 9 AM, then rain and snow from 12 PM.");
    expect(notice(95, day)).toBe("Heavy snow from 3 PM. Rain from 9 AM, then rain and snow from 12 PM, thunderstorms possible.");
    expect(notice(66, day)).toBe("Heavy snow from 3 PM. Rain from 9 AM, then rain and snow from 12 PM, freezing rain possible.");
    expect(notice(95, day, "es")).toMatch(/, con posibilidad de tormentas eléctricas\.$/);
    // Thunder that the first sentence has isn't "possible" too.
    expect(notice(95, [...times(9, DRY), ...times(3, RAIN), ...times(3, F), ...times(4, [95, 90, 3])])).toBe("Thunderstorms from 3 PM. Rain from 9 AM, then snow from 12 PM.");
  });
});
