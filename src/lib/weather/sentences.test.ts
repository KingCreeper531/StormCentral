import { afterEach, describe, expect, it, vi } from "vitest";
import "../i18n/all";
import type { AirQuality, Forecast } from "../api/open-meteo";
import { setTimePrefs } from "../clock";
import { chanceIn, someChance, withDayChances } from "../day-chance";
import { translator } from "../i18n/core";
import { airLine, sunLine, windLine } from "./facts";
import { hoursHeading, nextRain, quietHeading, rainAndTonight, rainHeading, thunderIn, tonightLow, type Say } from "./sentences";
import { fallsIn } from "./hour-row";
import { atHour } from "./say-time";
import { hourSpan } from "./say-hours";
import { convertTemp, UNIT_PRESETS } from "./units";
import { fmtIn } from "./view";

// As if the phone were in Norman, so times there carry no zone name.
vi.stubEnv("TZ", "America/Chicago");
afterEach(() => setTimePrefs({ clock: "auto", zone: "auto" }));

const en = translator("en");
const es = translator("es");
const HOUR = 3_600_000;
const fToC = (f: number) => ((f - 32) * 5) / 9;
/** Engines differ in the spaces around "PM" and "p. m.". */
const plain = (s: string | null | undefined) => (s ?? "").replace(/[\u202f\u00a0]/g, " ").replace(/([ap])\.m\./g, "$1. m.");

type Hourly = Partial<Record<keyof Forecast["hourly"], (h: number) => number | null>>;
type Daily = Partial<Record<keyof Forecast["daily"], (number | null)[]>>;

/** Norman's day: midnight of April 20, 2023, coolest at 6 AM (50°), 72° at 3 PM, 58° at 10 PM, sun from 7 AM to 8 PM. */
const MIDNIGHT = Date.parse("2023-04-20T05:00:00Z");
const DAY_F = [54, 53, 52, 51, 51, 50, 50, 52, 55, 59, 62, 65, 68, 70, 71, 72, 71, 71, 70, 67, 64, 61, 58, 56];
const light = (h: number) => (h % 24 >= 7 && h % 24 < 20 ? 1 : 0);

function forecast({ hourly = {}, daily = {}, quarters, current = {}, now = MIDNIGHT + 9 * HOUR, ...rest }: {
  hourly?: Hourly; daily?: Daily; quarters?: [startMs: number, mm: (number | null)[]]; current?: Partial<Forecast["current"]>; now?: number;
} & Partial<Omit<Forecast, "hourly" | "daily" | "current" | "minutely15">> = {}): Forecast {
  const n = 24 * 7;
  const none = () => null;
  const base: Hourly = {
    temp: (h) => fToC(DAY_F[h % 24]!), precip: () => 0, precipProb: () => 0, snowfall: () => 0, code: () => 0, isDay: light,
    wind10: () => 3, gust10: () => 5, dir10: () => 270, uv: (h) => (light(h) ? Math.max(0, 8 - Math.abs((h % 24) - 13) * 1.2) : 0),
  };
  const keys = ["temp", "rh", "dewPoint", "feelsLike", "precipProb", "precip", "snowfall", "code", "pressureMsl", "surfacePressure", "cloud", "cloudLow", "cloudMid", "cloudHigh", "visibility", "wind10", "wind80", "wind120", "wind180", "dir10", "dir80", "dir120", "dir180", "gust10", "uv", "isDay", "cape"] as const;
  const series = Object.fromEntries(keys.map((k) => [k, Array.from({ length: n }, (_, h) => (hourly[k] ?? base[k] ?? none)(h))]));
  const days = Array.from({ length: 7 }, (_, d) => (MIDNIGHT + d * 24 * HOUR) / 1000);
  const fill = (v: number | null) => days.map(() => v);
  const f: Forecast = {
    lat: 35.22, lon: -97.44, elevation: 350, timezone: "America/Chicago", utcOffsetSeconds: -18_000, fetchedAt: now - 60_000,
    current: { time: now / 1000, temp: null, rh: null, feelsLike: null, isDay: 1, precip: 0, code: 0, cloud: 0, pressureMsl: null, surfacePressure: null, windSpeed: null, windDir: null, windGust: null, ...current },
    hourly: { ...series, time: Array.from({ length: n }, (_, h) => (MIDNIGHT + h * HOUR) / 1000) } as Forecast["hourly"],
    daily: {
      time: days, code: fill(0), tMax: fill(22), tMin: fill(10), sunrise: fill(null), sunset: fill(null), uvMax: fill(8), precipSum: fill(0), precipProbMax: fill(0),
      windMax: fill(5), gustMax: fill(8), windDir: fill(270), daylight: fill(46_000), ...daily,
    } as Forecast["daily"],
    minutely15: quarters ? { time: quarters[1].map((_, i) => (quarters[0] + (i + 1) * HOUR / 4) / 1000), precip: quarters[1] } : null,
    ...rest,
  };
  // As the app shows it, unless a test gives the days' chances itself.
  return daily.precipProbMax ? f : withDayChances(f, null, now);
}

const say = (h: number, o: Partial<Say> = {}): Say => ({ t: en, units: { ...UNIT_PRESETS.imperial }, now: MIDNIGHT + h * HOUR, ...o });
/** Rain in these hours of the first day (the total for the hour before each). */
const wetHours = (from: number, to: number, o: { mm?: number; p?: number | null; code?: number } = {}): Hourly => {
  const inside = (h: number) => h >= from && h <= to;
  return { precip: (h) => (inside(h) ? (o.mm ?? 2) : 0), precipProb: (h) => (o.p === null ? null : inside(h) ? (o.p ?? 80) : 1), code: (h) => (inside(h) ? (o.code ?? 63) : 1) };
};

describe("quietHeading", () => {
  const q = (h: number, f = {}, s = {}) => plain(quietHeading(forecast({ now: MIDNIGHT + h * HOUR, ...f }), say(h, s)));

  it("matches the picture on a dry, sunny morning", () => {
    expect(q(9.6)).toBe("Dry and sunny all day. 72° by 3 PM.");
  });
  it("names the day's own high and low, which the hours at hand are a little short of", () => {
    const daily = { tMax: [23, 23, 23, 23, 23, 23, 23], tMin: [9, 9, 9, 9, 9, 9, 9] }; // 73° and 48°
    expect(q(13, { daily })).toBe("Dry and sunny for the rest of the day. 73° by 3 PM.");
    expect(q(2, { daily })).toBe("Dry and clear tonight. Down to 48° by 5 AM.");
    expect(tonightLow(forecast({ daily }), say(3))).toBe("Tonight 48°");
    // Midnight isn't the day's coldest hour, and 11 AM not its warmest: those are over.
    expect(q(16, { daily })).toBe("Dry and sunny for the rest of the day. Down to 56° by 11 PM.");
    // The airport's "Mostly cloudy" stands above it: no second sky.
    expect(q(16, { daily, current: { cloud: 75 } })).toBe("Dry for the rest of the day. Down to 56° by 11 PM.");
    const early: Hourly = { temp: (h) => (h === 1 ? 25 : fToC(DAY_F[h % 24]!)) };
    expect(q(12, { daily: { ...daily, tMax: [26, 23, 23, 23, 23, 23, 23] }, hourly: early })).toBe("Dry and sunny for the rest of the day. 72° by 3 PM.");
  });
  it("doesn't take a low or a high that has been for one to come, where the hours begin this morning", () => {
    // Delhi, NY: the weather service's grid from 7 AM, 31° in the night before it, 33° at 4 PM.
    const from = (h0: number, temp: (h: number) => number, daily: Daily, now: number, reading: number) => {
      const f = forecast({ now: MIDNIGHT + now * HOUR, hourly: { temp: (h) => fToC(temp(h)) }, daily, current: { temp: fToC(reading) } });
      return { ...f, hourly: Object.fromEntries(Object.entries(f.hourly).map(([k, v]) => [k, v.slice(h0)])) as unknown as Forecast["hourly"] };
    };
    const day = (v: number) => Array.from({ length: 7 }, () => fToC(v));
    const falls = (h: number) => (h < 12 ? 38 : h < 16 ? 36 : h === 16 ? 33 : 34);
    const delhi = from(7, falls, { tMin: day(31), tMax: day(38) }, 12.2, 37);
    expect(plain(quietHeading(delhi, say(12.2)))).toMatch(/ Down to 33° by 4 PM\.$/);
    // Tonight's lowest before midnight isn't this morning's either.
    const evening = from(7, (h) => (h < 18 ? 40 : h === 23 ? 33 : h < 24 ? 36 : 35), { tMin: [31, 35, 35, 35, 35, 35, 35].map(fToC), tMax: day(40) }, 18.2, 36);
    expect(tonightLow(evening, say(18.2))).toBe("Tonight 33°");
    // The high was at noon, the grid begins at 2 PM.
    const late = from(14, (h) => (h === 14 ? 68 : h === 15 ? 71 : 60), { tMax: day(73), tMin: day(50) }, 14.2, 68);
    expect(plain(quietHeading(late, say(14.2)))).toMatch(/ 71° by 3 PM\.$/);
    // A warm front's at midnight, far above the afternoon's.
    const front = from(7, (h) => (h === 15 ? 45 : 38), { tMax: day(60), tMin: day(38) }, 9.2, 38);
    expect(plain(quietHeading(front, say(9.2)))).toMatch(/ 45° by 3 PM\.$/);
    // But the afternoon's own high, which its hours are a little short of, is still to come.
    const usual = from(7, (h) => DAY_F[h % 24]!, { tMax: day(73), tMin: day(48) }, 13, 68);
    expect(plain(quietHeading(usual, say(13)))).toMatch(/ 73° by 3 PM\.$/);
  });
  it("speaks for the rest of the day later on, and for the night", () => {
    expect(q(12)).toBe("Dry and sunny for the rest of the day. 72° by 3 PM.");
    expect(q(16)).toBe("Dry and sunny for the rest of the day. Down to 56° by 11 PM.");
    expect(q(19)).toBe("Dry and clear tonight. Down to 50° by 5 AM.");
    expect(q(2)).toBe("Dry and clear tonight. Down to 50° by 5 AM.");
  });
  it("works in °C, on a 24-hour clock, in Spanish and in another zone", () => {
    expect(q(9, {}, { units: UNIT_PRESETS.metric })).toBe("Dry and sunny all day. 22° by 2 PM.");
    expect(q(9, {}, { t: es })).toBe("Seco y soleado todo el día. 72° para las 3 p. m.");
    setTimePrefs({ clock: "24" });
    expect(q(9)).toBe("Dry and sunny all day. 72° by 15:00.");
    setTimePrefs({ clock: "auto" });
    vi.stubEnv("TZ", "America/New_York");
    setTimePrefs({ clock: "12" });
    expect(q(9)).toBe("Dry and sunny all day. 72° by 3 PM CDT.");
    vi.stubEnv("TZ", "America/Chicago");
  });
  it("describes the sky only when it holds", () => {
    const sky = (code: Hourly["code"]) => q(9, { hourly: { code } });
    expect(sky(() => 3)).toMatch(/^Dry and cloudy all day\./);
    expect(sky(() => 4)).toMatch(/^Dry and mostly cloudy all day\./);
    expect(sky((h) => (h % 4 ? 4 : 3))).toMatch(/^Dry and mostly cloudy all day\./);
    expect(sky((h) => (h % 4 ? 3 : 4))).toMatch(/^Dry and cloudy all day\./);
    expect(sky((h) => (h % 4 ? 4 : 1))).toMatch(/^Dry and mostly cloudy all day\./);
    expect(sky((h) => (h % 2 ? 4 : 1))).toMatch(/^Dry and partly sunny all day\./);
    expect(sky((h) => (h < 14 ? 1 : 3))).toMatch(/^Dry all day\./);
    expect(sky((h) => (h % 4 ? 1 : 2))).toMatch(/^Dry and mostly sunny all day\./);
    expect(sky(() => 2)).toMatch(/^Dry and partly sunny all day\./);
    expect(sky((h) => (h < 14 ? 0 : 3))).toMatch(/^Dry all day\./);
    expect(sky(() => null)).toMatch(/^Dry all day\./);
    expect(q(9, { hourly: { isDay: () => null } })).toMatch(/^Dry all day\./);
  });
  it("doesn't say all day when it rained this morning", () => {
    expect(q(9, { hourly: wetHours(4, 6) })).toBe("Dry and sunny for the rest of the day. 72° by 3 PM.");
    expect(q(9, { hourly: { precip: (h: number) => (h < 6 ? null : 0) } })).toMatch(/for the rest of the day/);
  });
  it("says when rain or snow starts, with its chance", () => {
    expect(q(9, { hourly: wetHours(17, 19) })).toBe("98% chance of rain from about 4 PM. 72° by 3 PM.");
    expect(q(9, { hourly: wetHours(17, 19, { p: null }) })).toBe("Rain from about 4 PM. 72° by 3 PM.");
    expect(q(9, { hourly: wetHours(17, 19, { code: 95 }) })).toMatch(/^98% chance of thunderstorms from about 4 PM\./);
    expect(q(9, { hourly: { ...wetHours(17, 19, { code: 73 }), temp: () => -4 } })).toBe("98% chance of snow from about 4 PM.");
    expect(q(9, { source: "google", hourly: wetHours(17, 19) })).toMatch(/^80% chance of rain from about 4 PM\./);
  });
  it("stands above an hour that says the same", () => {
    // Rain from 8 PM: 26% in the hour before, 60% from 8 to 9, more after it.
    const f = forecast({ now: MIDNIGHT + 9 * HOUR, hourly: { ...wetHours(21, 24), precipProb: (h) => (h === 20 ? 26 : h === 21 ? 60 : h > 21 && h <= 24 ? 85 : 2) } });
    const day = f.daily.precipProbMax[0]!;
    expect(day).toBeGreaterThan(90);
    const from8 = chanceIn(f, [21, 22, 23, 24])!;
    expect(day - from8).toBeLessThan(10);
    expect(plain(quietHeading(f, say(9)))).toMatch(new RegExp(`^${from8}% chance of rain from about 8 PM\\.`));
    expect(f.hourly.precipProb[fallsIn(f, 20)]).toBe(60); // the column "8 PM"
    expect(f.hourly.precipProb[fallsIn(f, 19)]).toBe(26); // the column "7 PM"
  });
  it("names no time when much of the chance is before it", () => {
    // 45% in each hour from noon to 3 PM, then 55% from 8 to 9 PM.
    const f = forecast({ now: MIDNIGHT + 9.5 * HOUR, hourly: { ...wetHours(21, 21), precipProb: (h) => (h >= 13 && h <= 15 ? 45 : h === 21 ? 55 : 2) } });
    const day = f.daily.precipProbMax[0]!;
    expect(plain(quietHeading(f, say(9.5)))).toMatch(new RegExp(`^${day}% chance of rain today\\.`));
    expect(plain(nextRain(f, say(9.5))!.title)).toBe(`${day}% chance of rain later today`);
  });
  it("says the same chance as the day has everywhere else, and isn't dry when small ones add up", () => {
    const f = forecast({ now: MIDNIGHT + 13 * HOUR, hourly: { precipProb: () => 15 } });
    const day = f.daily.precipProbMax[0]!;
    expect(day).toBeGreaterThan(40);
    expect(plain(quietHeading(f, say(13)))).toMatch(new RegExp(`^${day}% chance of rain for the rest of the day\\.`));
    expect(plain(nextRain(f, say(13))!.title)).toBe(`${day}% chance of rain later today`);
    // Tonight goes on after midnight: at least as much as what's left of today.
    const evening = forecast({ now: MIDNIGHT + 21 * HOUR, hourly: { precipProb: () => 15 } });
    const tonight = Number(/^(\d+)% chance of rain tonight/.exec(plain(quietHeading(evening, say(21))))![1]);
    expect(tonight).toBeGreaterThanOrEqual(evening.daily.precipProbMax[0]!);
    // Elsewhere in the world, and from Google, the largest hour speaks for them, as it did.
    expect(plain(quietHeading(forecast({ now: MIDNIGHT + 13 * HOUR, lat: 48.9, lon: 2.4, hourly: { precipProb: () => 25 } }), say(13)))).toMatch(/^25% chance/);
  });
  it("counts only the hours still to come in a forecast loaded hours ago", () => {
    // 80% from 1 to 4 PM without an amount, loaded at 8 AM.
    const loaded = forecast({ now: MIDNIGHT + 8 * HOUR, hourly: { precipProb: (h) => (h >= 14 && h <= 16 ? 80 : 0) } });
    expect(plain(quietHeading(loaded, say(8.1)))).toMatch(/^9\d% chance of rain today\./);
    expect(plain(quietHeading(loaded, say(17)))).toMatch(/^Dry and sunny for the rest of the day\./);
    expect(plain(nextRain(loaded, say(17))!.line)).not.toMatch(/later today/);
    // The last wet hour is still going on, and nothing after it.
    expect(plain(quietHeading(loaded, say(15.5)))).toMatch(/^80% chance of rain for the rest of the day\./);
  });
  it("names what's likely, not an hour that hardly counts", () => {
    const at = (code: number, p: number) => ({ hourly: { precipProb: (h: number) => (h === 10 ? p : h >= 14 && h <= 21 ? 18 : 0), code: (h: number) => (h === 10 ? code : 2) } });
    expect(q(9, at(73, 5))).toMatch(/^\d\d% chance of rain today\./);
    expect(q(9, at(95, 5))).toMatch(/^\d\d% chance of rain today\./);
    expect(q(9, at(66, 4))).toMatch(/^\d\d% chance of rain today\./);
    // As likely as the others: worth its name.
    expect(q(9, at(95, 20))).toMatch(/^\d\d% chance of thunderstorms today\./);
  });
  it("gives a chance when that's all there is, and nothing when the figures disagree", () => {
    expect(q(9, { hourly: { precipProb: (h: number) => (h === 15 ? 35 : 0) } })).toBe("35% chance of rain today. 72° by 3 PM.");
    expect(q(13, { hourly: { precipProb: (h: number) => (h === 15 ? 35 : 0) } })).toMatch(/^35% chance of rain for the rest of the day\./);
    expect(q(20, { hourly: { precipProb: () => 25 } })).toMatch(/^\d\d% chance of rain tonight\./);
  });
  it("thunder keeps its name at a small chance, in every sentence", () => {
    const stormy = (p: number, code = 95) => ({ lat: 48.9, lon: 2.4, hourly: { precipProb: (h: number) => (h === 16 ? p : 1), code: (h: number) => (h === 16 ? code : 2) } });
    expect(q(9, stormy(9))).toBe("Thunderstorms possible, little chance of rain today. 72° by 3 PM.");
    expect(q(13, stormy(2, 96))).toMatch(/^Thunderstorms possible, little chance of rain for the rest of the day\./);
    expect(q(9, stormy(9), { t: es })).toMatch(/^Posibles tormentas eléctricas, poca probabilidad de lluvia hoy\./);
    expect(q(9, stormy(25))).toMatch(/^25% chance of thunderstorms today\./);
    // Over at 4 PM; and the same in the US.
    expect(q(17, stormy(9))).toMatch(/^(Dry|Partly)/);
    expect(q(9, { ...stormy(9), lat: 35.22, lon: -97.44 })).toMatch(/^Thunderstorms possible, little chance of rain today\./);
    const heading = (p: number) => plain(rainHeading(forecast({ now: MIDNIGHT + 14 * HOUR, ...stormy(p), quarters: [MIDNIGHT + 14 * HOUR, Array(12).fill(0)] }), say(14))!.title);
    expect([heading(2), heading(9)]).toEqual(["Little chance of rain until 5 PM", "Little chance of rain until 5 PM"]);
    // Beside a watch the thunder and the temperature stay, nothing calm.
    const watch = (h: number, f: object, t = en) => q(h, f, { noDry: true, t });
    expect(watch(9, stormy(9))).toBe("Thunderstorms possible today. 72° by 3 PM.");
    expect(watch(13, stormy(9), es)).toMatch(/^Posibles tormentas eléctricas el resto del día\. 72°/);
    expect(watch(9, { hourly: { precipProb: () => 1, code: () => 51 } })).toBe("72° by 3 PM.");
    expect(watch(9, { hourly: { precip: (h: number) => (h === 15 ? 1 : 0) } })).toBe("72° by 3 PM.");
    // When they begin, for how severe they could be; nothing for a heading without them.
    const begins = (h: number, f: object, t = en) => { const x = forecast({ now: MIDNIGHT + h * HOUR, ...f }); const at = thunderIn(quietHeading(x, say(h, { t })), x, say(h, { t })); return at && (at - MIDNIGHT) / HOUR; };
    expect([begins(9, stormy(9)), begins(9, stormy(25)), begins(9, stormy(25), es), begins(15.5, stormy(9)), begins(17, stormy(9)), begins(9, {})]).toEqual([15, 15, 15, 15.5, null, null]);
    const days = { lat: 48.9, lon: 2.4, daily: { precipProbMax: [0, 0, 0, 9, 0, 0, 0], code: [0, 0, 0, 95, 0, 0, 0] } };
    expect(plain(nextRain(forecast(days), say(9))!.line)).toBe("No rain today. Next chance of thunderstorms Sunday");
    expect((nextRain(forecast(days), say(9))!.thunder! - MIDNIGHT) / HOUR).toBe(3 * 24 + 15);
    expect(nextRain(forecast({ daily: { precipProbMax: [0, 0, 60, 0, 0, 0, 0] } }), say(9))).not.toHaveProperty("thunder");
  });
  it("says little chance where dry would be too much: from 5% on, and where the figures disagree", () => {
    const p = (at: number) => ({ hourly: { precipProb: (h: number) => (h === 15 ? at : 0) } });
    expect(q(9, p(4))).toBe("Dry and sunny all day. 72° by 3 PM.");
    expect(q(9, p(5))).toBe("Sunny, little chance of rain today. 72° by 3 PM.");
    expect(q(13, p(19))).toMatch(/^Sunny, little chance of rain for the rest of the day\./);
    expect(q(21, { hourly: { precipProb: () => 3 } })).toMatch(/^Clear, little chance of rain tonight\./);
    expect(q(9, { hourly: { precip: (h: number) => (h === 15 ? 1 : 0) } })).toMatch(/^Sunny, little chance of rain today\./);
    expect(q(9, p(20))).toMatch(/^20% chance of rain today\./);
    expect(q(9, p(12), { t: es })).toMatch(/^Soleado, poca probabilidad de lluvia hoy\./);
    expect(q(9, p(12), { noDry: true })).not.toMatch(/chance/);
  });
  it("gives one rain one end", () => {
    // The 15-minute figures end it at 9:45, the hours have more until noon: no end is named, and the other heading says "at least".
    const f = { hourly: wetHours(10, 12), quarters: [MIDNIGHT + 9 * HOUR, [0.4, 0.4, 0.4, 0, 0, 0, 0, 0, 0, 0, 0, 0]] as [number, number[]] };
    expect(q(9.1, f)).toMatch(/^Rain now\. /);
    expect(plain(rainHeading(forecast({ now: MIDNIGHT + 9.1 * HOUR, ...f }), say(9.1))!.title)).toBe("Light rain until at least 9:45 AM");
  });
  it("rain that surely goes on after the 15-minute figures doesn't end with them", () => {
    // Boston, 11:06 PM: "Rain until 11:30 PM", and under it "rain all night".
    const f = (sure: (h: number) => number, mm = 0.8): object => ({ hourly: { precip: () => 1, precipProb: sure, code: () => 63 }, quarters: [MIDNIGHT + 23 * HOUR, [mm, mm, 0, 0]] });
    const title = (sure: (h: number) => number, s = {}, mm = 0.8) => plain(rainHeading(forecast({ now: MIDNIGHT + 23.1 * HOUR, ...f(sure, mm) }), say(23.1, s))!.title);
    expect(title(() => 100)).toBe("Rain now, and on through the night");
    expect(title(() => 100, { t: es })).toBe("Lluvia ahora, y durante toda la noche");
    expect(title((h) => (h <= 27 ? 95 : 40))).toBe("Rain until at least 3 AM");
    // Less than sure, only that it isn't over; and the heavy part has an end of its own.
    expect(title(() => 60)).toBe("Rain until at least 11:30 PM");
    expect(title(() => 10)).toBe("Rain until 11:30 PM");
    expect(title(() => 100, {}, 3)).toBe("Heavy rain until 11:30 PM");
  });
  it("says one end for one rain, in both headings", () => {
    // Surely wet until 4 PM and dry after it: "over by 4 PM" above "until at least 4 PM" is two answers.
    const f = { hourly: { precip: (h: number) => (h <= 16 ? 1 : 0), precipProb: (h: number) => (h <= 16 ? 95 : 0), code: (h: number) => (h <= 16 ? 63 : 1) }, quarters: [MIDNIGHT + 9 * HOUR, [0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8]] as [number, number[]] };
    const title = (over = {}) => plain(rainHeading(forecast({ now: MIDNIGHT + 9.1 * HOUR, ...f }), say(9.1, over))!.title);
    expect(q(9.1, f)).toMatch(/^Rain now, over by 4 PM\./);
    expect(title()).toBe("Rain until 4 PM");
    expect(title({ t: es })).toBe("Lluvia hasta las 4 p. m.");
    // While nobody may say that it's dry, the heading names no end, and this one is a least.
    expect(title({ noDry: true })).toBe("Rain until at least 4 PM");
  });
  it("says it's raining, and when it's dry again", () => {
    expect(q(9.5, { hourly: wetHours(9, 11) })).toBe("Rain now, over by 11 AM. 72° by 3 PM.");
    expect(q(9.5, { hourly: { precip: () => 1, precipProb: () => 90, code: () => 63 } })).toBe("Rain now. 72° by 3 PM.");
    expect(q(9.1, { hourly: wetHours(10, 10), quarters: [MIDNIGHT + 9 * HOUR, [0.4, 0.4, 0.4, 0, 0, 0]] })).toMatch(/^Rain now, over by 9:45 AM\./);
    // The hours have more, the quarters don't: no telling when it's over.
    expect(q(9.1, { hourly: wetHours(11, 11), quarters: [MIDNIGHT + 9 * HOUR, [0.4, 0.4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]] })).toMatch(/^Rain now\. /);
    // Dry by the hour, wet by the quarter: the quarter wins.
    expect(q(9.5, { quarters: [MIDNIGHT + 9.5 * HOUR, [0.4, 0.4, 0, 0, 0, 0]] })).toBe("Rain now, over by 10 AM. 72° by 3 PM.");
    expect(q(9.5, { quarters: [MIDNIGHT + 9.5 * HOUR, [0, 0, 0.4, 0, 0, 0]] })).toMatch(/^Rain from about 10 AM\./);
  });
  it("light rain that turns to snow for two hours and back: the snow with its time, and no end before it", () => {
    // Little Falls, New Jersey, December 25, 2026, 5:47 AM: rain, snow at 68% from 7 to 9, rain until 10.
    const wet: Record<number, number> = { 6: 61, 7: 61, 8: 71, 9: 71, 10: 61 };
    const f = { hourly: { code: (h: number) => wet[h] ?? 3, precip: (h: number) => (wet[h] ? 0.5 : 0), precipProb: (h: number) => (wet[h] ? 68 : 3), snowfall: (h: number) => (wet[h] === 71 ? 0.3 : 0), temp: (h: number) => fToC(wet[h] === 71 ? 36 : 40) }, current: { precip: 0.2, code: 61 } };
    expect(q(5.78, f)).toMatch(/^Light rain now, snow from 7 AM\. /);
  });
  it("one hour of rain and snow at once in a day of rain isn't snow; more of them are said as both", () => {
    // Mount Pocono, Pennsylvania, December 28, 2026, 5:31 AM: rain all day, "Rain And Snow" from 8 to 9.
    const day = (mixed: readonly number[]) => ({ hourly: { code: (h: number) => (mixed.includes(h) ? 68 : 61), precip: () => 0.5, precipProb: () => 98, temp: () => 3 } });
    expect(q(5.5, day([9]))).toBe("Rain now.");
    expect(q(5.5, day([9, 10]))).toMatch(/^Rain now, rain or snow from 8 AM\.$/);
    expect(q(5.5, day([9, 14, 15, 16]))).toMatch(/^Rain now, rain or snow from 1 PM\.$/);
  });
  it("says when it's dry again only once little is left to come", () => {
    // Rain until 11 AM, then small chances that add up until late in the afternoon.
    const f = { hourly: { ...wetHours(9, 11), precipProb: (h: number) => (h >= 9 && h <= 11 ? 90 : h <= 17 ? 12 : 1) } };
    expect(q(9.5, f)).toBe("Rain now, over by 2 PM. 72° by 3 PM.");
  });
  it("is silent about hours it doesn't know, old forecasts, and times outside it", () => {
    expect(q(9, { hourly: { precip: (h: number) => (h === 20 ? null : 0) } })).toBe("");
    expect(q(9, { hourly: { temp: (h: number) => (h === 20 ? null : 20) } })).toBe("Dry and sunny all day.");
    expect(q(9, { fetchedAt: MIDNIGHT - 20 * HOUR })).toBe("");
    expect(q(9, { fetchedAt: MIDNIGHT })).toMatch(/^Dry and sunny all day/);
    expect(q(9, { fetchedAt: Number.NaN })).toBe("");
    expect(q(-3)).toBe("");
    expect(q(24 * 7 + 2)).toBe("");
    expect(q(9, { timezone: "Nowhere/Atall" })).toBe("");
    expect(q(9, { timezone: "" })).toBe("");
    const gap = forecast();
    gap.hourly.time = gap.hourly.time.map((t, i) => (i > 14 ? t + 3600 : t));
    expect(quietHeading(gap, say(9))).toBeNull();
    const empty = forecast();
    empty.hourly = Object.fromEntries(Object.keys(empty.hourly).map((k) => [k, []])) as unknown as Forecast["hourly"];
    const nowhere = forecast({ timezone: "Nowhere/Atall" });
    for (const line of [quietHeading, hoursHeading, nextRain, windLine, sunLine, tonightLow, rainHeading])
      for (const f of [empty, nowhere]) expect(line(f, say(9))).toBeNull();
  });
  it("says from when it freezes on a day that hardly gets warmer, the same at each look", () => {
    // 35 °F all day, down to 29 °F from 3 to 10 PM.
    const flat = (h: number) => fToC(h < 16 ? 35 : Math.max(29, 35 - h + 15));
    const daily = { tMax: Array<number>(7).fill(fToC(36)), tMin: Array<number>(7).fill(fToC(28)) };
    for (const reading of [34, 35, 36]) for (const h of [8.2, 10.5, 13]) expect(q(h, { daily, hourly: { temp: (x: number) => (x === 13 ? fToC(36) : flat(x)) }, current: { temp: fToC(reading) } })).toMatch(/ Below freezing from 7 PM\.$/);
    // Far below, its low too.
    const deep = (h: number) => fToC(h < 16 ? 35 : Math.max(5, 35 - 6 * (h - 15)));
    expect(q(10.5, { daily: { ...daily, tMin: daily.tMin.map(() => fToC(5)) }, hourly: { temp: deep }, current: { temp: fToC(35) } })).toMatch(/ Below freezing from 4 PM, down to 5° by 8 PM\.$/);
    // It freezes in the middle of the day and once more at night: not only from the night on.
    const twice = (h: number) => fToC(h < 11 ? 34 : h <= 17 ? 25 : h < 23 ? 33 : 31);
    expect(q(9, { daily: { ...daily, tMin: daily.tMin.map(() => fToC(25)) }, hourly: { temp: twice }, current: { temp: fToC(34) } })).toMatch(/ Down to 25° by 11 AM\.$/);
    // A day that does get warmer has its high.
    expect(q(8.2, { daily: { ...daily, tMax: daily.tMax.map(() => fToC(45)) }, hourly: { temp: (x: number) => (x === 13 ? fToC(45) : flat(x)) }, current: { temp: fToC(35) } })).toMatch(/45° by 1 PM\.$/);
  });
  it("doesn't promise a temperature that's already here", () => {
    expect(q(14.5, { current: { temp: fToC(73) } })).toBe("Dry and sunny for the rest of the day. Down to 56° by 11 PM.");
  });
  describe("ice, thunder and heavy snow on the way", () => {
    type Part = [from: number, to: number, code: number, chance: number, mm?: number, cm?: number];
    /** What falls from an hour to another of the day; 34 °F, falling to 0 °F from 4 PM on. */
    const day = (parts: Part[], quarters = false) => {
      const of = (h: number) => parts.find(([a, b]) => h > a && h <= b);
      const now = MIDNIGHT + 6.8 * HOUR;
      return {
        hourly: { code: (h: number) => of(h)?.[2] ?? 3, precipProb: (h: number) => of(h)?.[3] ?? 2, precip: (h: number) => (of(h) ? (of(h)![4] ?? 1) : 0), snowfall: (h: number) => of(h)?.[5] ?? 0, temp: (h: number) => fToC(h < 16 ? 34 : Math.max(-4, 34 - 4.25 * (h - 15))) },
        daily: { tMax: Array<number>(7).fill(fToC(35)), tMin: Array<number>(7).fill(fToC(4)) }, current: { temp: fToC(34) },
        ...(quarters && { quarters: [Math.floor(now / (HOUR / 4)) * (HOUR / 4), Array.from({ length: 12 }, (_, i) => { const h = Math.floor(6.75 + i / 4) + 1; return of(h) ? 0.25 : 0; })] as [number, number[]] }),
      };
    };
    const ICE: Part = [8, 15, 66, 35];
    const HEAVY: Part = [15, 24, 75, 90, 2.2, 2.2];
    const said = (parts: Part[], quarters = false, o = {}) => q(6.8, day(parts, quarters), o);
    // The danger stays: "Below freezing from 4 PM, down to 0° by 11 PM." has no room behind the longer ones.
    it("heavy snow that's likely is named, and ice at 35% before it isn't certain, with 15-minute figures or without", () => {
      for (const quarters of [true, false]) {
        expect(said([ICE, HEAVY], quarters)).toMatch(/^80% chance of freezing rain from 8 AM, 9\d% chance of heavy snow from about 3 PM\.$/);
        // Two such hours alone: 48% together.
        expect(said([[13, 15, 66, 32], HEAVY], quarters)).toMatch(/^Freezing rain possible from 1 PM, 9\d% chance of heavy snow from about 3 PM\.$/);
        expect(said([ICE, HEAVY], quarters, { t: es })).toMatch(/^80% de probabilidad de lluvia helada desde las 8 a\. ?m\., 9\d% de probabilidad de nieve fuerte desde cerca de las 3 p\. ?m\.$/);
      }
    });
    it("rain, then ice, then heavy snow: both dangers, before the rain", () => {
      expect(said([[8, 12, 61, 85], [12, 16, 66, 85], [16, 24, 75, 90, 2.2, 2.2]])).toMatch(/^Freezing rain from noon, heavy snow from 4 PM, 9\d% chance of rain from about 8 AM\.$/);
    });
    it("light snow that gets heavy, and heavy snow from the start", () => {
      expect(said([[9, 13, 71, 80, 0.3, 0.3], [13, 20, 75, 90, 2, 2]])).toMatch(/^Heavy snow from 1 PM, 9\d% chance of snow from about 9 AM\. /);
      expect(said([[13, 20, 75, 90, 2, 2]])).toMatch(/^9\d% chance of heavy snow from about 1 PM\. /);
      expect(said([[6, 13, 71, 80, 0.3, 0.3], [13, 20, 75, 90, 2, 2]])).toMatch(/^Snow now, heavy snow from 1 PM\. /);
      // Unlikely, it's no more than a chance of snow.
      expect(said([[13, 20, 75, 35, 2, 2]])).toMatch(/^\d\d% chance of snow today\. /);
    });
    it("ice or thunder doesn't get the chance of the rain or snow after it", () => {
      expect(said([[9, 10, 95, 55], [10, 20, 61, 95]])).toMatch(/^Thunderstorms from about 9 AM\. /);
      expect(said([[9, 13, 95, 35], [14, 20, 61, 90]])).toMatch(/^66% chance of thunderstorms from 9 AM, 9\d% chance of rain from about 2 PM\.$/);
      expect(said([[9, 10, 95, 35], [14, 20, 61, 90]])).toMatch(/^Thunderstorms possible from 9 AM, 9\d% chance of rain from about 2 PM\.$/);
      // Ice beside the thunder that gives the name, and the time of the 15-minute figures.
      expect(said([[9, 16, 66, 90], [17, 20, 95, 90]])).toMatch(/^Freezing rain from 9 AM|^9\d% chance of freezing rain from about 9 AM, thunderstorms from 5 PM\./);
      expect(said([[11, 12, 66, 36], [15, 16, 95, 25]])).toMatch(/^Freezing rain possible from 11 AM, \d\d% chance of thunderstorms today\./);
      expect(said([[8, 12, 95, 49]], true)).toMatch(/^8\d% chance of thunderstorms from 8 AM\./);
      expect(said([[8, 9, 95, 49]], true)).toMatch(/^Thunderstorms possible from 8 AM\./);
      // Ice under 10% in every hour, which has no words of its own: the chance of them all, never an empty heading.
      expect(said([[8, 16, 66, 9]], true)).toMatch(/^\d\d% chance of freezing rain today\./);
      expect(said([[8, 16, 66, 9]])).toMatch(/^\d\d% chance of freezing rain today\./);
      // Unlikely thunder that the 15-minute figures have already doesn't fall out beside likelier snow.
      expect(said([[7, 9, 95, 15], [9, 15, 73, 40]], true)).toMatch(/hunderstorms/);
      expect(said([[8, 12, 95, 49]])).toMatch(/^8\d% chance of thunderstorms today\./);
      // Much of the chance is before the likely hour: no time for the rain, and still one for the ice.
      expect(said([[8, 9, 66, 35], [11, 14, 61, 45], [18, 19, 61, 60]])).toMatch(/^Freezing rain possible from 8 AM, 9\d% chance of rain today\. /);
      expect(said([ICE])).toMatch(/^\d\d% chance of freezing rain today\. /);
    });
    it("no time that's past, and none after the danger's own first hour", () => {
      const at = (h: number, parts: Part[], t = en) => plain(quietHeading(forecast({ now: MIDNIGHT + h * HOUR, ...day(parts), quarters: [MIDNIGHT + Math.floor(h * 4) / 4 * HOUR, Array(4).fill(0)] }), say(h, { t })));
      // The hour of thunder we're in, dry by the 15 minutes; with a likely one to come that one's time.
      expect(at(9.9, [[9, 10, 95, 30], [14, 20, 61, 90]])).toMatch(/^Thunderstorms possible, 9\d% chance of rain from about 2 PM\./);
      expect(at(9.9, [[9, 10, 95, 30], [14, 20, 61, 90]], es)).toMatch(/^Posibles tormentas eléctricas, 9\d% /);
      expect(at(9.9, [[9, 10, 75, 80, 1, 1], [14, 20, 75, 90, 2, 2]])).not.toMatch(/from 9 AM/);
      // 8% at 9, 10% at 10, 25% at 11: possible from 9 on.
      expect(at(8.5, [[9, 10, 95, 8], [10, 11, 95, 10], [11, 12, 95, 25], [14, 15, 61, 45], [18, 19, 61, 45], [20, 21, 61, 45]])).toMatch(/^Thunderstorms possible from 9 AM, \d\d% chance of rain today\./);
    });
    it("a danger past midnight has its day: at 6 AM \"heavy snow from 4 AM\" was read as over already", () => {
      const at = (h: number, parts: Part[], t = en) => plain(quietHeading(forecast({ now: MIDNIGHT + h * HOUR, ...day(parts) }), say(h, { t })));
      const next = (h: number, parts: Part[]) => plain(nextRain(forecast({ now: MIDNIGHT + h * HOUR, ...day(parts) }), say(h))?.title);
      const long: Part[] = [[10, 28, 71, 90, 0.5, 0.5], [28, 40, 75, 95, 2.2, 2.2]];
      expect(at(6.1, long)).toMatch(/^Heavy snow from 4 AM Friday, 9\d% chance of snow from about 10 AM\./);
      expect(next(6.1, long)).toMatch(/^Heavy snow from 4 AM Friday, 9\d% chance of snow from about 10 AM$/);
      expect(at(6.1, long, es)).toMatch(/^Nieve fuerte desde las 4 a\. ?m\. del viernes, 9\d% /);
      // One rain can go on past the next noon.
      expect(at(6.1, [[10, 38, 71, 90, 0.5, 0.5], [38, 44, 75, 95, 2.2, 2.2]])).toMatch(/^Heavy snow from 2 PM Friday, /);
      expect(at(19.1, [[20, 38, 71, 90, 0.5, 0.5], [38, 44, 75, 95, 2.2, 2.2]])).toMatch(/^Heavy snow from 2 PM Friday, /);
      // Today's own hours, midnight, and in the evening the night's: no day.
      expect(at(6.1, [[10, 24, 71, 90, 0.5, 0.5], [24, 30, 75, 95, 2.2, 2.2]])).toMatch(/^Heavy snow from midnight, /);
      expect(at(19.1, [[20, 25, 71, 90, 0.5, 0.5], [25, 30, 75, 95, 2.2, 2.2]])).toMatch(/^Heavy snow from 1 AM, /);
      expect(at(1.1, [[2, 9, 71, 90, 0.5, 0.5], [9, 12, 75, 95, 2.2, 2.2]])).toMatch(/^Heavy snow from 9 AM, /);
    });
    it("the chart's heading has the ice's own hour, not that of the rain before it", () => {
      const now = MIDNIGHT + 6.8 * HOUR;
      const parts: Part[] = [[7, 8, 61, 90], [8, 12, 66, 90]];
      const chart = (p: Part[]) => rainHeading(forecast({ now, ...day(p, true), current: {} }), say(6.8))!;
      expect([chart(parts).title, chart(parts).starts].map(plain)).toEqual(["Freezing rain from 8 AM", "Starts about 7 AM"]);
      expect(plain(chart([[7, 8, 61, 90], [8, 12, 66, 35]]).title)).toBe("Freezing rain possible from 8 AM");
      expect(plain(chart([[7, 12, 61, 90]]).title)).toBe("Light rain from 7 AM");
    });
    it("the chart's heading calls unlikely ice possible too", () => {
      const title = (parts: Part[]) => plain(rainHeading(forecast({ now: MIDNIGHT + 6.8 * HOUR, ...day(parts, true) }), say(6.8))!.title);
      expect(title([ICE, HEAVY])).toBe("Freezing rain possible from 8 AM");
      expect(title([[8, 15, 66, 80]])).toBe("Freezing rain from 8 AM");
    });
  });
  it("doesn't call a polar night sunny, or a polar day's evening dark", () => {
    expect(q(9, { hourly: { isDay: () => 0 } })).toMatch(/^Dry all day\./);
    expect(q(20, { hourly: { isDay: () => 1 } })).toMatch(/^Dry and clear tonight\./);
    expect(q(14, { hourly: { isDay: () => 1 } })).toMatch(/^Dry and sunny for the rest of the day\./);
  });
});

describe("rainHeading", () => {
  const T = 19 + 35 / 60; // 7:35 PM
  /** The picture's storm: 15-minute totals from 7:30 PM. */
  const STORM = [0.8, 7.6, 6.1, 1.3, 0, 0, 0, 0, 0, 0, 0, 0];
  const r = (mm: (number | null)[], h = T, f = {}, s = {}, from = Math.floor(h * 4) / 4) => {
    const x = rainHeading(forecast({ now: MIDNIGHT + h * HOUR, quarters: [MIDNIGHT + from * HOUR, mm], ...f }), say(h, s));
    return x && { title: plain(x.title), starts: x.starts && plain(x.starts), over: x.over && plain(x.over), overSentence: x.overSentence && plain(x.overSentence) };
  };
  it("matches the picture", () => {
    expect(r(STORM)).toEqual({ title: "Heavy rain 7:45 to 8:15 PM", starts: null, over: "Over by 8:30 PM", overSentence: "Rain over by 8:30 PM." });
    expect(r(STORM, T, {}, { t: es })!.title).toBe("Lluvia fuerte de 7:45 a 8:15 p. m.");
    expect(r(STORM, T, {}, { t: es })!.overSentence).toBe("La lluvia termina para las 8:30 p. m.");
  });
  it("covers rain that's on now, later, or past the end", () => {
    expect(r([3, 3, 0, 0, 0, 0])!.title).toBe("Heavy rain until 8 PM");
    expect(r([0.2, 0.2, 0.2, 0.2])!).toMatchObject({ title: "Light rain until at least 8:30 PM", over: null });
    expect(r([0, 0, 0.2, 0.2])!).toMatchObject({ title: "Light rain from 8 PM", over: null });
    expect(r([0, 0.2, 0.2, 3, 0, 0])!).toMatchObject({ title: "Heavy rain 8:15 to 8:30 PM", starts: "Starts about 7:45 PM", over: "Over by 8:30 PM" });
  });
  it("doesn't read as dry now while something lighter falls", () => {
    // Steady rain, a little harder at times.
    expect(r([0.4, 0.4, 0.8, 0.4, 0.9, 0.4, 0.7, 0.4])!.title).toBe("Rain until at least 9:30 PM");
    expect(r([0.4, 0.4, 0, 0, 1.1, 1.1, 0, 0])!).toMatchObject({ title: "Light rain until 8 PM", over: "Over by 9 PM" });
    expect(r([0, 0.4, 0, 0, 1.1, 0.5, 0, 0])!).toMatchObject({ title: "Rain 8:30 to 9 PM", starts: "Starts about 7:45 PM", over: "Over by 9 PM" });
    expect(r([0.4, 0.4, 5, 0, 0, 0, 0, 0])!.title).toBe("Heavy rain 8 to 8:15 PM");
  });
  it("says dry only as far as it knows, an hour at least", () => {
    expect(r([0, 0, 0, 0, 0, 0])!.title).toBe("Dry until at least 9 PM");
    expect(r([0, 0, 0, 0, 0, null, 5])!.title).toBe("Dry until at least 8:45 PM");
    expect(r([0, 0, null, 0])).toBeNull();
    expect(r([null, 0, 0, 0, 0])).toBeNull();
    expect(r([])).toBeNull();
    expect(rainHeading(forecast(), say(9))).toBeNull();
    // Saved hours ago: nothing left of its three hours.
    expect(r(STORM, T, {}, {}, 10)).toBeNull();
  });
  it("takes back 'over' when more is coming", () => {
    expect(r([3, 0, 0, 0.5, 0, 0])!.over).toBe("Over by 8:30 PM");
    expect(r([3, 0, 0, 0.5, null])!.over).toBeNull();
    expect(r(STORM, T, { hourly: wetHours(23, 24) })!.over).toBeNull();
    expect(r(STORM, T, { hourly: { precipProb: () => 19 } })!.over).toBe("Over by 8:30 PM");
    expect(r(STORM, T, { hourly: { precipProb: () => 30 } })!.over).toBeNull();
    expect(r(STORM, T, { hourly: { precipProb: () => 60 } })!.over).toBeNull();
  });
  it("names what falls", () => {
    const kind = (hourly: Hourly) => r([3, 3, 0, 0, 0, 0], T, { hourly })!.title;
    expect(kind({ code: () => 73, temp: () => -3 })).toBe("Heavy snow until 8 PM");
    expect(kind({ code: () => 0, temp: () => 1 })).toBe("Heavy rain or snow until 8 PM");
    expect(kind({ code: () => 66, temp: () => -1 })).toBe("Heavy freezing rain until 8 PM");
    expect(kind({ code: () => 99 })).toBe("Heavy rain until 8 PM");
  });
  it("has a one-line form with tonight's low", () => {
    const f = forecast({ now: MIDNIGHT + T * HOUR, quarters: [MIDNIGHT + 19.5 * HOUR, STORM] });
    expect(plain(rainAndTonight(f, say(T)))).toBe("Rain over by 8:30 PM. Tonight 50°");
    expect(rainAndTonight(forecast(), say(9))).toBeNull();
  });
});

describe("tonightLow", () => {
  it("is the coming night's, or this one's", () => {
    expect(tonightLow(forecast(), say(9))).toBe("Tonight 50°");
    expect(tonightLow(forecast({ hourly: { temp: (h) => (h === 3 ? 0 : h === 27 ? 5 : 20) } }), say(2))).toBe("Tonight 32°");
    expect(tonightLow(forecast({ hourly: { temp: (h) => (h === 3 ? 0 : h === 27 ? 5 : 20) } }), say(22))).toBe("Tonight 41°");
    expect(tonightLow(forecast({ hourly: { temp: (h) => (h === 27 ? null : 20) } }), say(22))).toBeNull();
  });
});

describe("hoursHeading", () => {
  const h = (hour: number, f = {}, s = {}) => plain(hoursHeading(forecast({ now: MIDNIGHT + hour * HOUR, ...f }), say(hour, s)));
  it("matches the pictures", () => {
    expect(h(9.6)).toBe("70° or warmer from 1 to 6 PM, 58° by 10 PM");
    expect(h(14)).toBe("70° or warmer until 6 PM, 58° by 10 PM");
    // A stormy evening that clears overnight.
    expect(h(19.6, { hourly: { code: (x: number) => (x < 27 ? 3 : 0) } })).toBe("61° by 9 PM, clear by morning");
  });
  it("tells how the night goes", () => {
    const night = (hourly: Hourly) => h(19.6, { hourly }).split(", ")[1];
    expect(night({})).toBe("clear all night");
    expect(night({ code: () => 3 })).toBe("cloudy all night");
    expect(night({ code: (x) => (x < 27 ? 0 : 3) })).toBe("cloudy by morning");
    expect(night({ code: (x) => (x < 27 ? 0 : 45) })).toBe("foggy by morning");
    expect(night(wetHours(28, 33))).toBe("rain by morning");
    expect(night({ ...wetHours(0, 40, { code: 73 }), temp: (x) => fToC(DAY_F[x % 24]! - 35) })).toBe("snow all night");
    expect(night({ code: (x) => (x === 31 ? 3 : 0) })).toBeUndefined();
    expect(night({ precip: (x) => (x === 30 ? null : 0) })).toBeUndefined();
    expect(night({ precipProb: () => 30 })).toBeUndefined();
  });
  it("works in °C and Spanish", () => {
    expect(h(9.6, {}, { units: UNIT_PRESETS.metric, t: es })).toBe("21° o más de 1 a 6 p. m., 14° para las 10 p. m.");
  });
  it("is nothing on a flat day or with hours missing", () => {
    expect(h(9, { hourly: { temp: () => 15 } })).toBe("");
    expect(h(9, { hourly: { temp: (x: number) => (x === 12 ? null : 15) } })).toBe("");
  });
});

it("the bars don't give heavy snow a shorter time than the headline", () => {
  // Two hours of heavy snow, of whose quarters only one is wet enough to be called heavy.
  const from = MIDNIGHT + 9.1 * HOUR;
  const f = forecast({ now: from, hourly: { temp: () => -3, code: (x) => (x >= 11 && x <= 12 ? 75 : x >= 9 && x < 16 ? 73 : 3), precip: (x) => (x >= 9 && x < 16 ? 2 : 0), snowfall: (x) => (x >= 11 && x <= 12 ? 3 : x >= 9 && x < 16 ? 1.5 : 0), precipProb: () => 100 }, quarters: [MIDNIGHT + 9 * HOUR, [...Array(11).fill(0.6), 2.8, ...Array(8).fill(0.6)]] });
  expect(plain(rainHeading(f, say(9.1))!.title)).toBe("Heavy snow 10 AM to noon");
});

describe("nextRain", () => {
  const n = (hour: number, f = {}, s = {}) => {
    const x = nextRain(forecast({ now: MIDNIGHT + hour * HOUR, ...f }), say(hour, s));
    return x && { title: plain(x.title), detail: x.detail && plain(x.detail), line: plain(x.line) };
  };
  const days = (o: Daily) => ({ daily: o });
  /** April 20, 2023 is a Thursday: index 3 is Sunday. */
  const sunday = days({ precipProbMax: [0, 5, 10, 55, 0, 0, 0], precipSum: [0, 0, 0, 3.05, 0, 0, 0], code: [0, 0, 0, 61, 0, 0, 0] });
  it("matches the picture", () => {
    expect(n(9, sunday)).toEqual({ title: "Next rain Sunday", detail: "55% chance, 0.12 in", line: "No rain today. Next chance Sunday, 55%" });
    expect(n(9, sunday, { t: es })).toEqual({ title: "Pronóstico de lluvia el domingo", detail: "55% de probabilidad, 0.12 in", line: "Sin lluvia hoy. Próxima probabilidad el domingo, 55%" });
  });
  it("says rain is next only when it's likelier than not", () => {
    const at = (p: number, f = {}) => n(9, { ...days({ precipProbMax: [0, 0, 0, p, 0, 0, 0] }), ...f })!.title;
    expect(at(49)).toBe("Next chance of rain Sunday");
    expect(at(50)).toBe("Next rain Sunday");
    // Elsewhere in the world a day's chance is its largest hour's, which runs low.
    expect(at(40, { lat: 48.9, lon: 2.4 })).toBe("Next rain Sunday");
  });
  it("doesn't skip a small chance before it", () => {
    expect(n(9, days({ precipProbMax: [0, 25, 0, 45, 0, 0, 0] }))).toEqual({ title: "Next chance of rain tomorrow", detail: "25% chance", line: "No rain today. Next chance tomorrow, 25%" });
    // The hours of that day count too.
    expect(n(9, { hourly: { precipProb: (h: number) => (h === 40 ? 30 : 0) } })!.title).toBe("Next chance of rain tomorrow");
  });
  it("leaves a wet night to the day it belongs to", () => {
    // In Seattle the six hours from 11 PM on have a single figure: 40% for the night to Sunday isn't Saturday's.
    const f = forecast({ hourly: { precipProb: (h) => (h >= 72 && h <= 77 ? 40 : 0) }, daily: { precipProbMax: [0, 0, 0, 0, 0, 0, 0] }, lat: 47.6, lon: -122.3, timezone: "America/Los_Angeles", now: MIDNIGHT + 11 * HOUR });
    const later = (times: number[]) => times.map((x) => x + 2 * 3600);
    const seattle = withDayChances({ ...f, hourly: { ...f.hourly, time: later(f.hourly.time) }, daily: { ...f.daily, time: later(f.daily.time) } });
    expect(plain(nextRain(seattle, say(11))!.title)).toBe("Next chance of rain Sunday");
  });
  it("covers rain later today, and is silent while it rains", () => {
    expect(n(9, { hourly: wetHours(17, 19) })).toEqual({ title: "98% chance of rain from about 4 PM", detail: null, line: "98% chance of rain from about 4 PM" });
    expect(n(9, { hourly: { precipProb: (h: number) => (h === 15 ? 35 : 0) } })!.title).toBe("35% chance of rain later today");
    expect(n(9.5, { hourly: wetHours(9, 11) })).toBeNull();
  });
  it("gives the same chance as the day's heading", () => {
    const f = forecast({ now: MIDNIGHT + 21 * HOUR, hourly: { ...wetHours(23, 30), precipProb: (h) => (h >= 23 && h <= 30 ? 60 + h : 5) } });
    expect(plain(quietHeading(f, say(21)))).toMatch(/^99% chance of rain from about 10 PM\./);
    expect(plain(nextRain(f, say(21))!.line)).toBe("99% chance of rain from about 10 PM");
  });
  it("knows what fell earlier", () => {
    expect(n(9, { ...sunday, hourly: wetHours(4, 6) })!.line).toBe("No more rain today. Next chance Sunday, 55%");
    expect(n(9, { ...sunday, hourly: { precip: (h: number) => (h === 3 ? null : 0) } })!.line).toMatch(/^No rain for the rest of today\./);
  });
  it("says none only for days it knows", () => {
    expect(n(9)!.title).toBe("No rain in the next 4 days");
    // Not while a warning of rain or snow is listed, for whenever.
    expect(nextRain(forecast({ now: MIDNIGHT + 9 * HOUR }), { ...say(9), noAhead: true })).toBeNull();
    // Small chances add up: only as far as all days together stay under 5%, and under 20%.
    const chances = (...p: number[]) => n(9, days({ precipProbMax: [0, ...p] }))?.title;
    expect(chances(1, 1, 2, 2, 0, 0)).toBe("No rain in the next 3 days");
    expect(chances(4, 3, 0, 0, 0, 0)).toBe("Little chance of rain in the next 6 days");
    expect(chances(8, 6, 5, 4, 3, 2)).toBe("Little chance of rain in the next 3 days");
    expect(chances(12, 12, 0, 0, 0, 0)).toBeUndefined();
    // "Next chance" would sound as if nothing came before.
    const next = (t: Say["t"], ...p: number[]) => { const x = nextRain(forecast({ now: MIDNIGHT + 9 * HOUR, ...days({ precipProbMax: [0, ...p] }) }), say(9, { t })); return [plain(x?.title), plain(x?.line)]; };
    expect(next(en, 12, 12, 25, 0, 0, 0)).toEqual(["Some chance of rain before Sunday, then 25%", "No rain today. Some chance before Sunday, then 25%"]);
    expect(next(es, 12, 12, 70, 0, 0, 0)[0]).toBe("Alguna probabilidad de lluvia antes del domingo, luego 70%");
    expect(next(en, 9, 9, 25, 0, 0, 0)[1]).toBe("No rain today. Next chance Sunday, 25%");
    expect(n(9, days({ precipSum: [0, 0, 0, 0, null, null, null], precipProbMax: [0, 0, 0, 0, null, null, null] }))!.title).toBe("No rain in the next 3 days");
    expect(n(9, days({ precipSum: [0, null, 9, 0, 0, 0, 0], precipProbMax: [0, null, 90, 0, 0, 0, 0] }))).toBeNull();
    // A trace on Friday, or a small chance today or later: not "no rain".
    for (const f of [days({ precipSum: [0, 0.3, 0, 0, 0, 0, 0] }), { hourly: { precipProb: (h: number) => (h === 15 ? 14 : 0) } }]) expect(n(9, f)!.title).toBe("Little chance of rain in the next 6 days");
    // 2% isn't worth naming, whatever the amount beside it.
    expect(n(9, days({ precipProbMax: [0, 0, 2, 0, 0, 0, 0], precipSum: [0, 0, 3, 0, 0, 0, 0] }))!.line).toBe("Little chance of rain in the next 6 days");
    expect(n(9, { ...days({ precipProbMax: [14, 53, 0, 0, 0, 0, 0] }), hourly: { precipProb: (h: number) => (h === 15 ? 14 : 0) } })!.line).toBe("Little chance of rain today. Next chance tomorrow, 53%");
  });
  it("speaks of snow in the cold, without the water it holds", () => {
    const cold = { hourly: { temp: () => -5 }, daily: { tMax: Array(7).fill(-2), tMin: Array(7).fill(-9), code: [0, 0, 73, 0, 0, 0, 0], precipProbMax: [0, 0, 80, 0, 0, 0, 0], precipSum: [0, 0, 6, 0, 0, 0, 0] } };
    expect(n(9, cold)).toEqual({ title: "Next snow Saturday", detail: "80% chance", line: "No rain or snow today. Next chance of snow Saturday, 80%" });
  });
  it("gives the amount alone when there's no chance to go with it", () => {
    expect(n(9, days({ precipProbMax: Array(7).fill(null), precipSum: [0, 0, 0, 0, 0, 0, 12.7] }))).toMatchObject({ title: "Next rain Wednesday", detail: "0.50 in" });
  });
});

describe("windLine", () => {
  const w = (hour: number, hourly: Hourly, s = {}) => {
    const x = windLine(forecast({ now: MIDNIGHT + hour * HOUR, hourly }), say(hour, s));
    return x && [plain(x.title), plain(x.detail)];
  };
  const mph = (v: number) => v / 2.236936;
  it("matches the picture", () => {
    expect(w(9.6, { gust10: (h) => mph(h <= 18 ? 28 : 12) })).toEqual(["Breezy until 6 PM", "West wind, gusts to 28 mph"]);
  });
  it("knows which hour a gust belongs to", () => {
    // The strongest of the hour before 6 PM; this hour's own gusts are in the next figure.
    const gust10 = (h: number) => mph(h === 18 ? 35 : h === 9 ? 60 : 5);
    expect(w(9.6, { gust10 })).toEqual(["Windy from 5 to 6 PM", "West wind, gusts to 35 mph"]);
    // Steady wind is a reading at its time.
    expect(w(9, { gust10: () => null, wind10: (h) => mph(h >= 13 && h < 18 ? 27 : 5) })![0]).toBe("Windy from 1 to 6 PM");
  });
  it("covers later, all day and light wind", () => {
    expect(w(9, { gust10: (h) => mph(h > 13 && h <= 18 ? 35 : 12) })).toEqual(["Windy from 1 to 6 PM", "West wind, gusts to 35 mph"]);
    expect(w(9, { gust10: () => mph(50) })![0]).toBe("Very windy for the rest of the day");
    expect(w(9, { gust10: (h) => mph(h > 20 ? 25 : 12) })![0]).toBe("Breezy from 8 PM");
    expect(w(9, {})).toEqual(["Light wind for the rest of the day", "West wind, gusts to 11 mph"]);
  });
  it("does without gusts, or a direction that holds", () => {
    expect(w(9, { gust10: () => null, wind10: () => mph(18) })).toEqual(["Breezy for the rest of the day", "West wind, up to 18 mph"]);
    expect(w(9, { dir10: (h) => h * 40 })![1]).toBe("Gusts to 11 mph");
    expect(w(9, { dir10: (h) => (h % 2 ? 350 : 10) })![1]).toMatch(/^North wind/);
    expect(w(9, { gust10: () => null, wind10: (h) => (h === 15 ? null : 3) })).toBeNull();
  });
  it("speaks Spanish and km/h", () => {
    expect(w(9.6, { gust10: (h) => (h <= 18 ? 12 : 4) }, { t: es, units: UNIT_PRESETS.metric })).toEqual(["Viento moderado hasta las 6 p. m.", "Viento del oeste, ráfagas de hasta 43 km/h"]);
  });
});

describe("sunLine", () => {
  const u = (hour: number, uv?: Hourly["uv"], s = {}) => {
    const x = sunLine(forecast({ now: MIDNIGHT + hour * HOUR, ...(uv && { hourly: { uv } }) }), say(hour, s));
    return x && [plain(x.title), plain(x.detail)];
  };
  it("matches the picture", () => {
    expect(u(9.6, (h) => (h >= 12 && h < 15 ? 8 : light(h) ? 4 : 0))).toEqual(["Strong sun noon to 3 PM", "UV 8, very high"]);
    expect(u(9.6, (h) => (h >= 12 && h < 15 ? 8 : light(h) ? 4 : 0), { t: es })).toEqual(["Sol fuerte de 12 a 3 p. m.", "UV 8, muy alto"]);
    expect(u(13, (h) => (h >= 12 && h < 15 ? 11 : 0))).toEqual(["Strong sun until 3 PM", "UV 11, extreme"]);
  });
  it("says so when it isn't strong, and nothing at night or without figures", () => {
    expect(u(9, (h) => (light(h) ? 2 : 0))).toEqual(["No strong sun today", "UV 2, low"]);
    expect(u(17, (h) => (h === 13 ? 9 : light(h) ? 4 : 0))).toEqual(["No strong sun for the rest of the day", "UV 4, moderate"]);
    expect(u(21)).toBeNull();
    expect(u(9, () => 0)).toBeNull();
    expect(u(9, () => null)).toBeNull();
    expect(u(9, (h) => (h === 14 ? null : 8))).toBeNull();
  });
});

describe("airLine", () => {
  const air = (aqi: (number | null)[], fetchedAt = MIDNIGHT) => ({ timezone: "America/Chicago", fetchedAt, hourly: { time: aqi.map((_, h) => MIDNIGHT / 1000 + h * 3600), usAqi: aqi } }) as unknown as AirQuality;
  const line = (aqi: number | null) => airLine(air([aqi]), say(0.5));
  it("names the EPA's categories", () => {
    expect(line(38)).toEqual({ title: "Air quality is good", detail: "US AQI 38" });
    expect([50, 51, 101, 151, 201, 301, 700].map((n) => line(n)!.title.replace("Air quality is ", ""))).toEqual(["good", "moderate", "unhealthy for sensitive groups", "unhealthy", "very unhealthy", "hazardous", "hazardous"]);
    // 50.4 shows as 50, and reads as 50.
    expect(line(50.4)).toEqual({ title: "Air quality is good", detail: "US AQI 50" });
    expect(airLine(air([38]), { t: es, now: MIDNIGHT })).toEqual({ title: "La calidad del aire es buena", detail: "AQI de EE. UU.: 38" });
  });
  it("is null without this hour's figure", () => {
    expect(line(null)).toBeNull();
    expect(line(-1)).toBeNull();
    expect(airLine(null, say(0))).toBeNull();
    expect(airLine(undefined, say(0))).toBeNull();
    expect(airLine(air([38]), say(3))).toBeNull();
    expect(airLine(air([38], MIDNIGHT - 30 * HOUR), say(0.5))).toBeNull();
  });
});

/* ---------- A few hundred odd forecasts ---------- */

/** A small deterministic random source (mulberry32). */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

const ZONES = ["America/Chicago", "Asia/Kolkata", "Asia/Kathmandu", "Europe/Berlin", "America/St_Johns", "Arctic/Longyearbyen", "Pacific/Auckland", "Pacific/Kiritimati", "Africa/Abidjan", "Nowhere/Atall"];
/** Ordinary days, both nights the clocks change, midsummer and midwinter. */
const STARTS = ["2026-07-10", "2026-03-08", "2026-11-01", "2026-03-29", "2026-10-25", "2026-06-21", "2026-12-21", "2026-04-05"];

function odd(seed: number): { f: Forecast; now: number; units: Say["units"]; clock: "12" | "24" } {
  const r = random(seed);
  const pickOf = <T,>(list: readonly T[]) => list[Math.floor(r() * list.length)]!;
  const timezone = pickOf(ZONES);
  const start = Date.parse(`${pickOf(STARTS)}T00:00:00Z`) - Math.floor(r() * 12) * HOUR;
  const mood = pickOf(["dry", "dry", "dry", "showers", "wet", "snow"]);
  const n = pickOf([30, 72, 120, 168]);
  const gaps = r() < 0.25;
  const noChance = r() < 0.2;
  const maybe = (v: number) => (gaps && r() < 0.03 ? null : v);
  const offset = (() => {
    try {
      const p = new Intl.DateTimeFormat("en-US", { timeZone: timezone, timeZoneName: "longOffset" }).formatToParts(start).find((x) => x.type === "timeZoneName")!.value;
      const m = /GMT([+-])(\d+):?(\d+)?/.exec(p);
      return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) * 60 : 0;
    } catch {
      return 0;
    }
  })();
  // Hours on the place's own clock, as the feeds give them.
  const first = Math.floor((start / 1000 + offset) / 86_400) * 86_400 - offset;
  const time = Array.from({ length: n }, (_, i) => first + i * 3600);
  const polar = timezone === "Arctic/Longyearbyen" ? (r() < 0.5 ? 1 : 0) : null;
  const hourOfDay = (i: number) => i % 24;
  const base = mood === "snow" ? -6 : pickOf([-12, 1, 14, 27, 40]);
  const swing = pickOf([0, 1, 5, 9]);
  let drift = 0;
  let sky = pickOf([0, 1, 2, 3, 45]);
  let falling = 0;
  const h: Record<string, (number | null)[]> = { temp: [], precip: [], precipProb: [], snowfall: [], code: [], isDay: [], wind10: [], gust10: [], dir10: [], uv: [] };
  let gusty = r() * 10;
  for (let i = 0; i < n; i++) {
    drift += (r() - 0.5) * 1.5;
    if (r() < 0.12) sky = pickOf([0, 1, 2, 3, 3, 45]);
    if (mood !== "dry" && r() < 0.12) falling = falling ? 0 : r() * (mood === "wet" ? 9 : 2);
    gusty = Math.max(0, gusty + (r() - 0.5) * 4);
    const temp = base + swing * Math.sin(((hourOfDay(i) - 9) / 24) * 2 * Math.PI) + drift;
    const day = polar ?? (hourOfDay(i) >= 7 && hourOfDay(i) < 19 ? 1 : 0);
    h.temp!.push(maybe(temp));
    h.precip!.push(maybe(falling));
    h.precipProb!.push(noChance ? null : maybe(Math.min(100, Math.round(falling ? 30 + r() * 70 : mood === "dry" ? r() * 12 : r() * 40))));
    h.snowfall!.push(maybe(mood === "snow" ? falling * 0.7 : 0));
    h.code!.push(maybe(falling ? pickOf(mood === "snow" ? [71, 73, 75, 85, 86] : [61, 63, 80, 95, 66, sky]) : sky));
    h.isDay!.push(maybe(day));
    h.wind10!.push(maybe(gusty * 0.6));
    h.gust10!.push(noChance ? null : maybe(gusty));
    h.dir10!.push(maybe((200 + drift * 20 + 720) % 360));
    h.uv!.push(maybe(day ? Math.max(0, 9 - Math.abs(hourOfDay(i) - 12) * 1.6) : 0));
  }
  const now = (first + Math.floor(r() * Math.min(n, 60) * 3600)) * 1000;
  const dayCount = Math.ceil(n / 24);
  const wide = (fn: (a: number[]) => number, key: string) =>
    Array.from({ length: dayCount }, (_, d) => {
      const v = h[key]!.slice(d * 24, d * 24 + 24).filter((x): x is number => x != null);
      return v.length ? maybe(fn(v)) : null;
    });
  // The place's midnights, whatever its clocks do.
  const daily = Array.from({ length: dayCount }, (_, d) => {
    let m = first + d * 86_400;
    if (timezone === "Nowhere/Atall") return m;
    const fmt = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hourCycle: "h23", hour: "numeric", minute: "numeric" });
    const clock = fmt.format(m * 1000);
    if (clock === "23:00") m += 3600;
    if (clock === "01:00") m -= 3600;
    return m;
  });
  const quarterStart = Math.floor(now / 1000 / 900) * 900 - Math.floor(r() * 3) * 900;
  let shower = r() < 0.4 ? r() * 3 : 0;
  const quarters = Array.from({ length: 12 }, () => {
    if (r() < 0.25) shower = mood === "dry" && r() < 0.9 ? 0 : shower ? 0 : r() * 4;
    return mood === "dry" && r() < 0.95 ? 0 : maybe(shower);
  });
  const google = r() < 0.2;
  return {
    now,
    units: { ...(r() < 0.5 ? UNIT_PRESETS.metric : UNIT_PRESETS.imperial) },
    clock: r() < 0.3 ? "24" : "12",
    f: ((x: Forecast) => (google ? x : withDayChances(x, null, now)))({
      ...forecast(),
      timezone, utcOffsetSeconds: offset, fetchedAt: now - pickOf([1, 5, 300, 900, 1600]) * 60_000,
      current: { ...forecast().current, time: now / 1000 - pickOf([0, 900, 40_000]), temp: r() < 0.3 ? null : base + (r() - 0.5) * 4 },
      hourly: { ...forecast().hourly, ...h, time } as Forecast["hourly"],
      daily: {
        ...forecast().daily, time: daily, code: wide((v) => Math.max(...v), "code"), tMax: wide((v) => Math.max(...v), "temp"), tMin: wide((v) => Math.min(...v), "temp"),
        precipSum: wide((v) => v.reduce((a, b) => a + b, 0), "precip"), precipProbMax: noChance ? Array(dayCount).fill(null) : wide((v) => Math.max(...v), "precipProb"),
      } as Forecast["daily"],
      minutely15: r() < 0.3 ? null : { time: quarters.map((_, i) => quarterStart + (i + 1) * 900), precip: quarters },
      ...(google && { source: "google" }),
    }),
  };
}

describe("a few hundred odd forecasts", () => {
  const SEEDS = 600;
  const seen: Record<string, number> = {};
  const count = (k: string) => (seen[k] = (seen[k] ?? 0) + 1);

  /** Every moment a clock in a sentence can mean, in the next 36 hours: hours and quarters. */
  function moments(f: Forecast, now: number): number[] {
    const q = (f.minutely15?.time ?? []).flatMap((x) => [x * 1000 - HOUR / 4, x * 1000]);
    const h = f.hourly.time.flatMap((x) => [x * 1000]);
    return [...new Set([...q, ...h])].filter((x) => x > now - HOUR && x < now + 36 * HOUR).sort((a, b) => a - b);
  }

  it("never says what the data doesn't", () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { f, now, units, clock } = odd(seed);
      setTimePrefs({ clock });
      const s: Say = { t: en, units, now };
      const where = `seed ${seed}`;
      const all = moments(f, now);
      /** The moment a clock means. The night the clocks go back a reading comes twice: then the one that fits, if any. */
      const when = (text: string, fits: (x: number) => boolean = () => true) => {
        // "4 AM Tuesday": then it's that day's.
        const [, clock, day] = /^(.*?)(?: (\w+day))?\.?$/.exec(text)!;
        const m = all.filter((x) => x >= now - HOUR && atHour(f.timezone, x, en) === clock && (!day || fmtIn(f.timezone, { weekday: "long" }, en.locale).format(x) === day));
        expect(m.length, `${where}: no such time as "${text}" in ${quietHeading(f, s)}`).toBeGreaterThan(0);
        return m.find(fits) ?? m[0]!;
      };
      const H = f.hourly;
      const spans = H.time.map((x, i) => {
        const from = x * 1000 - HOUR;
        return { i, from, to: from + HOUR, mm: H.precip[i], p: H.precipProb[i], code: H.code[i], snow: (H.snowfall[i] ?? 0) >= 0.07 };
      });
      const Q = (f.minutely15?.time ?? []).map((x, i) => ({ from: x * 1000 - HOUR / 4, to: x * 1000, mm: f.minutely15!.precip[i] })).filter((x) => x.to > now);
      const known = f.timezone !== "Nowhere/Atall";
      const dates = new Intl.DateTimeFormat("en-CA", { timeZone: known ? f.timezone : "UTC", dateStyle: "short" });
      const clocks = new Intl.DateTimeFormat("en-US", { timeZone: known ? f.timezone : "UTC", hourCycle: "h23", hour: "numeric" });
      const day = (x: number) => dates.format(x);
      const local = (x: number) => Number(clocks.format(x)) % 24;
      const rounded = (c: number) => Math.round(convertTemp(c, units.temp)) + 0;
      const tempAt = (x: number) => rounded(H.temp[H.time.indexOf(x / 1000)]!);
      const today = (x: number) => day(x) === day(now);
      const dry = (from: number, to: number, below = 20) => {
        // An hour that's partly over by then: its quarters say the rest of it is dry.
        const settled = (x: { from: number; to: number }) => x.from < from && from > now && Q.some((y) => y.to >= x.to) && Q.every((y) => y.to <= from || y.from >= x.to || (y.mm ?? 1) < 0.1);
        const over = spans.filter((x) => x.from < to && x.to > from && !settled(x));
        for (const x of over) {
          expect(x.mm, `${where}: unknown or wet hour called dry`).not.toBeNull();
          expect(x.mm!, `${where}: wet hour called dry`).toBeLessThan(0.1);
          expect(x.p ?? 0, `${where}: likely rain called dry`).toBeLessThan(below);
        }
        for (const x of Q.filter((y) => y.from < to && y.to > from)) expect(x.mm ?? 0, `${where}: wet quarter called dry`).toBeLessThan(0.1);
        return over;
      };
      const endOfDay = all.concat(H.time.map((x) => x * 1000)).filter((x) => x > now && !today(x)).sort((a, b) => a - b)[0] ?? H.time.at(-1)! * 1000 + HOUR;

      // Everything said, in both languages: whole, plain sentences.
      const say2 = (t: Say["t"]) => {
        const x = { t, units, now };
        const [r, n, w, u] = [rainHeading(f, x), nextRain(f, x), windLine(f, x), sunLine(f, x)];
        return [quietHeading(f, x), hoursHeading(f, x), tonightLow(f, x), rainAndTonight(f, x), r?.title, r?.starts, r?.over, r?.overSentence, n?.title, n?.detail, n?.line, w?.title, w?.detail, u?.title, u?.detail];
      };
      const [english, spanish] = [say2(en), say2(es)];
      english.forEach((e, i) => {
        expect(!!e, `${where}: said in one language only`).toBe(!!spanish[i]);
        for (const x of [e, spanish[i]]) if (x) expect(x, where).not.toMatch(/—|NaN|undefined|null|Infinity|[{}!·]|\.\.|\s{2}|-0°|Invalid/);
        if (e) expect(e.length, `${where}: ${e}`).toBeLessThanOrEqual(/(thunderstorms|freezing rain|heavy snow) .*from .*,/i.test(e) ? 170 : 120);
        if (spanish[i]) expect(spanish[i], where).not.toMatch(/\b(rain|snow|dry|by|until|chance|wind|from|the|today|tonight|heavy|light|freezing|thunderstorms|breezy|windy|gusts|strong|sun|tomorrow|or)\b/i);
      });
      // Too old, or not about now.
      const past = (now - f.fetchedAt) / HOUR > 24 || !known || now / 1000 >= H.time.at(-1)! + 3600;
      if (past) expect(english.filter((_, i) => i < 4 || i > 7).every((x) => !x), where).toBe(true);
      if ((now - f.fetchedAt) / HOUR > 24) expect(english.every((x) => !x), where).toBe(true);

      const google = f.source === "google";
      const ofToday = f.daily.precipProbMax[f.daily.time.findLastIndex((x) => x * 1000 <= now)];

      /* quietHeading */
      const quiet = quietHeading(f, s);
      if (quiet) {
        const [whole, ...rest] = quiet.split(/(?<=\.) (?=[\dDB-])/);
        // Behind the sentence of this part of the day, or an end or a beginning: a turn, or what the early morning has, each at an hour that has it.
        const [, said0, behind] = /^((?:Dry|.*?(?: over by | from about |ittle chance|% chance of (?:rain|snow|rain or snow) (?:tonight|today|for the))).*?)((?:, (?:\d+% chance of )?(?:snow|rain|rain or snow|freezing rain|heavy snow|thunderstorms) (?:possible |again )?from (?!about)[^,]+)+)\.$/.exec(whole!) ?? [];
        const said = said0 ? `${said0}.` : whole;
        for (const [, what, at] of (behind ?? "").matchAll(/, (?:\d+% chance of )?(.+?) (?:possible |again )?from (.+?)(?=, |$)/g)) {
          count("behind");
          const has = (x: number) => H.code.some((c, i) => H.time[i]! * 1000 - HOUR === x && ((H.precip[i] ?? 0) >= 0.1 || (H.snowfall[i] ?? 0) >= 0.07 || c! >= 51) && (what === "thunderstorms" ? c! >= 95 : what === "heavy snow" ? [75, 86].includes(c!) : what === "freezing rain" ? [56, 57, 66, 67].includes(c!) : true));
          expect(has(when(at!, has)), `${where}: ${whole}`).toBe(true);
        }
        // Dangers to come stand before the milder rain; here they're read after it.
        const item = String.raw`(?:\d+% chance of )?(?:thunderstorms|freezing rain|heavy snow) (?:now|possible|(?:possible |again )?from (?!about)[^,]+(?:, likely from [^,]+)?)`;
        const first = new RegExp(`^((?:${item}, (?!little))+)(.*)\\.$`, "i").exec(said!);
        const alone = new RegExp(`^${item}(?:, ${item})*\\.$`, "i").test(said!);
        for (const [, p, what, maybe, at] of said!.matchAll(/(?:(\d+)% chance of )?(thunderstorms|freezing rain|heavy snow) (?:again )?(possible )?from (?!about)(.+?)(?=, |\.$)/gi)) {
          const hour = spans.find((x) => x.from === when(at!, (y) => spans.some((x) => x.from === y && x.code != null && (/thunder/i.test(what!) ? x.code >= 95 : /heavy/i.test(what!) ? [75, 86].includes(x.code) : [56, 57, 66, 67].includes(x.code)))));
          expect(hour, `${where}: ${said}`).toBeDefined();
          // A figure or "possible" only where that hour isn't likely by itself, and they don't contradict each other.
          if (p || maybe) expect(hour!.p ?? 100, `${where}: ${said}`).toBeLessThan(50);
          if (p) expect(Number(p), `${where}: ${said}`).toBeGreaterThanOrEqual(50);
        }
        const head = alone ? "" : first ? `${first[2]!.replace(/^[a-z]/, (x) => x.toUpperCase())}, ${first[1]!.charAt(0).toLowerCase()}${first[1]!.slice(1, -2)}.` : said;
        const night = local(now) >= 18 || local(now) < 4;
        if (/tonight/.test(head!)) expect(night, `${where}: ${head}`).toBe(true);
        const six = H.time.map((x) => x * 1000).find((x) => x > now && local(x) === 6) ?? spans.at(-1)!.to;
        // What begins from 6 to 9 AM has its hour, and its chance is for up to 9. "Tonight" ends at 6 all the same.
        const nine = H.time.map((x) => x * 1000).find((x) => x > now && local(x) === 9) ?? six;
        const early = night && / from about /.test(head!) && when(/from about (.+?)(?=, |\.$)/.exec(head!)![1]!) >= six;
        const until = early ? nine : night ? six : endOfDay;
        if (alone) {
          count("dangers alone");
        } else if (head!.startsWith("Dry")) {
          count("dry");
          // Before 4 AM "tonight" ends at 6: what the day brings later isn't its business.
          if (!google && local(now) >= 4) expect(ofToday ?? 0, `${where}: dry, but the day has a chance`).toBeLessThan(5);
          const over = dry(now, until, 5);
          if (/all day/.test(head!)) dry(H.time.map((x) => x * 1000).find(today)!, until);
          const codes = H.time.map((_, i) => i).filter((i) => H.time[i]! * 1000 > now - HOUR && H.time[i]! * 1000 < until && (night || H.isDay[i] === 1)).map((i) => H.code[i]);
          if (/ and (sunny|clear)/.test(head!)) expect(codes.every((c) => c === 0 || c === 1), `${where}: ${head}`).toBe(true);
          if (/cloudy/.test(head!)) expect(codes.every((c) => c === 3), `${where}: ${head}`).toBe(true);
          if (/sunny/.test(head!)) expect(codes.length, `${where}: sunny in the dark`).toBeGreaterThan(2);
          expect(over.length, where).toBeGreaterThan(0);
        } else if (/ittle chance/.test(head!)) {
          count("little chance");
          // A small chance, or an amount without one: more than nothing, less than what gets a figure.
          const list = spans.filter((x) => x.from < until && x.to > now);
          expect(Math.max(...list.map((x) => x.p ?? 0)), `${where}: ${head}`).toBeLessThan(20);
          const all = chanceIn(f, list.map((x) => x.i)) ?? 0;
          expect(all, `${where}: ${head}`).toBeLessThan(20);
          expect(all >= 5 || list.some((x) => (x.p ?? 0) >= 5 || (x.mm ?? 0) >= 0.1 || x.snow || (H.snowfall[x.i] ?? 0) > 0 || (H.code[x.i] ?? 0) >= 51) || Q.some((x) => (x.mm ?? 0) >= 0.1), `${where}: ${head}: nothing at all`).toBe(true);
        } else if (/ from about /.test(head!)) {
          count("rain from");
          const [, p, time, then] = /^(?:(\d+)% chance of )?.*?from about (.+?)((?:, (?:\d+% chance of )?(?:thunderstorms|freezing rain|heavy snow) (?:now|possible(?=[,.])|(?:possible |again )?from .+?))*)\.$/.exec(head!)!;
          // Each danger at an hour that has it.
          for (const [, what, at] of (then ?? "").matchAll(/, (thunderstorms|freezing rain|heavy snow) (?:possible |again )?from (.+?)(?=, |$)/g)) {
            const has = (x: number) => H.code.some((c, i) => H.time[i]! * 1000 - HOUR === x && (what === "thunderstorms" ? c! >= 95 : what === "heavy snow" ? [75, 86].includes(c!) : [56, 57, 66, 67].includes(c!)));
            expect(has(when(at!, has)), `${where}: ${head}`).toBe(true);
          }
          const falls = (x: number) => {
            const hour = spans.find((y) => y.from === x);
            return (hour?.mm ?? 0) >= 0.1 || !!hour?.snow || (Q.find((y) => y.from === x)?.mm ?? 0) >= 0.1;
          };
          const start = when(time!, falls);
          expect(falls(start), `${where}: ${head}`).toBe(true);
          // From Google the likeliest hour's; else at least that of the hour it starts in.
          if (p && google) expect(spans.some((x) => x.p === Number(p)), `${where}: ${head}`).toBe(true);
          else if (p) expect(Number(p), `${where}: ${head}`).toBeGreaterThanOrEqual(spans.find((x) => x.from === start)?.p ?? 0);
          // What the hours from there on have, never more; the day's figure is at most a few points higher.
          if (p && !google) {
            const on = H.time.map((_, i) => i).filter((i) => H.time[i]! * 1000 > start && H.time[i]! * 1000 <= until);
            expect(Number(p), `${where}: ${head}`).toBe(Math.round(chanceIn(f, on)!));
            if (!night) expect(ofToday! - Number(p), `${where}: ${head}`).toBeLessThan(11);
          }
          // The hours' row under it: the column of that hour is one with rain, not the one before.
          const column = H.time.indexOf(start / 1000);
          if (p && column >= 0) expect(H.precipProb[fallsIn(f, column)] ?? 100, `${where}: ${head}`).toBeGreaterThanOrEqual(50);
          if (!night) expect(start, `${where}: tomorrow's rain today`).toBeLessThan(until);
        } else if (/% chance/.test(head!) && !/ now,/.test(head!)) {
          count("chance");
          const most = Math.max(...spans.filter((x) => x.from < until && x.to > now).map((x) => x.p ?? 0));
          const said = Number(/^(\d+)%/.exec(head!)![1]);
          if (google) expect(said, where).toBe(most);
          else expect(said, where).toBeGreaterThanOrEqual(most);
          if (!google && !night) expect(said, `${where}: the day says something else`).toBe(ofToday);
          expect(said).toBeGreaterThanOrEqual(someChance(f));
        } else if (/^Thunderstorms possible (?:tonight|today|for the rest of the day)/.test(head!)) {
          // Of a chance nobody knows: no word of how likely rain is.
          expect(spans.some((x) => x.to > now && x.from < until && (x.code ?? 0) >= 95 && x.p == null), `${where}: ${head}`).toBe(true);
        } else {
          expect(head, where).toMatch(/ now(\.|, over by |, (?:\d+% chance of )?(thunderstorms|freezing rain|heavy snow|snow|rain) (possible |again )?from )/);
          // The danger it names is in one of the hours to come.
          const danger = / now, (?:\d+% chance of )?(thunderstorms|freezing rain|heavy snow|snow|rain) /.exec(head!)?.[1];
          if (danger) expect(H.code.some((c, i) => H.time[i]! * 1000 > now && (danger === "thunderstorms" ? c! >= 95 : danger === "freezing rain" ? [56, 57, 66, 67].includes(c!) : danger === "heavy snow" ? c === 75 || c === 86 : danger === "snow" ? (c! >= 71 && c! <= 77) || (H.snowfall[i] ?? 0) > 0 || H.temp[i]! <= 0 : c! < 71 || c! >= 80)), where).toBe(true);
          count("rain now");
          const current = Q[0] && Q[0].from <= now ? Q[0].mm : null;
          const hour = spans.find((x) => x.from <= now && x.to > now)!;
          expect(current == null ? hour.mm! >= 0.1 || hour.snow : current >= 0.1, `${where}: ${head}`).toBe(true);
          const by = /over by (.+)\.$/.exec(head!)?.[1];
          if (by) {
            const dryFrom = (x: number) => spans.every((y) => y.to <= x || y.from >= until || (y.mm ?? 1) < 0.1);
            dry(when(by, dryFrom), until);
          }
        }
        if (rest.length) {
          count("temperature");
          const below = /^Below freezing from (.+?)(?:, down to .+)?\.?$/.exec(rest.join(" "))?.[1];
          if (below) {
            const ice = units.temp === "F" ? 32 : 0;
            const from = when(below, (y) => H.time.includes(y / 1000) && tempAt(y) < ice);
            const ahead = H.time.map((y) => y * 1000).filter((y) => y > now && (night ? y <= until : y < until));
            expect(ahead.every((y) => tempAt(y) < ice === y >= from || y < from), `${where}: ${quiet}`).toBe(true);
          } else {
            const [, down, n, time] = /^(Down to )?(-?\d+)° by (.+?)\.?$/.exec(rest.join(" "))!;
            const x = when(time!, (y) => H.time.includes(y / 1000) && tempAt(y) === Number(n));
            expect(tempAt(x), `${where}: ${quiet}`).toBe(Number(n));
            const between = H.time.map((y) => y * 1000).filter((y) => y > now && (night ? y <= until + 2 * HOUR : y < until)).map(tempAt);
            expect(Number(n), `${where}: ${quiet}`).toBe(down ? Math.min(...between) : Math.max(...between));
          }
        }
      }

      /* rainHeading */
      const rain = rainHeading(f, s);
      if (rain) {
        const near = Math.max(0, ...spans.filter((x) => x.to > now && x.from < (Q.at(-1)?.to ?? now)).map((x) => x.p ?? 0));
        const small = /^Little chance|^(\d+)% chance/.exec(rain.title);
        if (small) {
          count("chance until");
          expect(near, `${where}: ${rain.title}`).toBeLessThanOrEqual(small[1] ? Number(small[1]) : 19);
          expect(Q.every((x) => (x.mm ?? 0) < 0.1 || x.from >= when(/until (.+)$/.exec(rain.title)![1]!, (y) => y > now)), `${where}: ${rain.title}`).toBe(true);
        }
        const icy = /^(?:Heavy f|F)reezing rain (possible )?from (.+)$/.exec(rain.title);
        if (icy) {
          // Never before the ice's own first hour, and "possible" while that one isn't likely.
          const ice = (x: number) => spans.find((y) => y.from <= x && y.to > x && [56, 57, 66, 67].includes(H.code[y.i]!));
          const own = ice(when(icy[2]!, (x) => !!ice(x)));
          expect(own, `${where}: ${rain.title}`).toBeDefined();
          if (icy[1]) expect(own!.p ?? 100, `${where}: ${rain.title}`).toBeLessThan(50);
        }
        const words = small || icy ? "Chance" : /^(Dry|Light|Heavy|Rain|Snow|Freezing)/.exec(rain.title)![1]!;
        if (words === "Chance") {
          // Looked at above.
        } else if (words === "Dry") {
          count("dry until");
          const end = when(/at least (.+)$/.exec(rain.title)![1]!, (x) => x > now);
          expect(Q.filter((x) => x.from < end).every((x) => x.mm != null && x.mm < 0.1), `${where}: ${rain.title}`).toBe(true);
        } else {
          count("rain chart");
          let upTo = Q.findIndex((x) => x.mm == null);
          if (upTo < 0) upTo = Q.length;
          const most = Math.max(...Q.slice(0, upTo).map((x) => x.mm!));
          const force = (mm: number) => (mm >= 2 ? "heavy" : mm >= 0.6 ? "moderate" : "light");
          const heavy = /^Heavy/.test(rain.title);
          expect(heavy, `${where}: ${rain.title}`).toBe(force(most) === "heavy");
          const tail = rain.title.replace(/^.*?(rain or snow|rain|snow) /i, "");
          const runs = Q.slice(0, upTo).flatMap((x, a) => Q.slice(a, upTo).map((y) => [x.from, y.to] as const));
          const said = runs.filter(([a, b]) => {
            const u = atHour(f.timezone, b, en);
            if (a <= now) return tail === `until ${u}` || tail === `until at least ${u}`;
            return tail === hourSpan(f.timezone, a, b, en) || (tail === `from ${atHour(f.timezone, a, en)}` && (b === Q[upTo - 1]!.to || (!heavy && (spans.find((x) => x.from >= b)?.p ?? 0) >= 50)));
          });
          // An end is only named where the next hour isn't likelier wet than dry.
          const ends = /until (?!at least)(.+)$/.exec(rain.title)?.[1];
          if (ends && !heavy) expect(spans.find((x) => x.from >= when(ends, (y) => y > now))?.p ?? 0, `${where}: ${rain.title}`).toBeLessThan(50);
          // The night the clocks go back, one reading can be two moments: one of them must fit.
          // Hours after the figures: each of them surely wet.
          const on = /until (?:at least )?(.+)$/.exec(rain.title)?.[1];
          // One rain has one end: never "over by 4 PM" above "until at least 4 PM".
          const overBy = / now, over by (.+?)\.(?: |$)/.exec(quiet ?? "")?.[1];
          if (overBy) expect(rain.title, `${where}: ${quiet}`).not.toBe(`${rain.title.split(" until ")[0]} until at least ${overBy}`);
          const last = /through the night$/.test(rain.title) ? Q[upTo - 1]!.to + 60_000 : on && !said.length ? when(on, (y) => y > Q[0]!.to) : null;
          if (last != null) {
            count("rain goes on");
            const wetTo = Q[Q.slice(0, upTo).findLastIndex((x) => x.mm! >= 0.1)]!.to;
            expect(spans.filter((x) => x.from >= wetTo && x.to <= last).every((x) => (x.p ?? 0) >= 80), `${where}: ${rain.title}`).toBe(true);
          }
          const fits = last != null || said.some(([a, b]) => {
            const inside = Q.filter((x) => x.from >= a && x.to <= b).map((x) => x.mm!);
            const top = force(Math.max(...inside));
            return inside.every((x) => x >= 0.1 && (!heavy || force(x) === "heavy")) && (/^Light/.test(rain.title) ? top === "light" : /^(Rain|Snow)/.test(rain.title) ? top === "moderate" : true);
          });
          expect(fits, `${where}: ${rain.title}`).toBe(true);
          // Raining now: it says so, unless it tells of something heavy to come.
          if (Q[0]!.mm! >= 0.1 && !heavy) expect(rain.title, where).toMatch(/ until | now, /);
          if (rain.over) {
            count("over");
            const end = when(rain.over.replace("Over by ", ""), (x) => Q.every((y) => y.from < x || (y.mm ?? 0) < 0.1));
            expect(Q.filter((x) => x.from >= end).every((x) => (x.mm ?? 0) < 0.1), `${where}: ${rain.over}`).toBe(true);
            expect(spans.filter((x) => x.from >= end && x.from < end + 3 * HOUR).every((x) => x.mm != null && x.mm < 0.1), `${where}: ${rain.over}`).toBe(true);
          }
          if (rain.starts) {
            const start = when(rain.starts.replace("Starts about ", ""), (x) => Q.every((y) => y.to > x || (y.mm ?? 0) < 0.1));
            expect(Q.filter((x) => x.to <= start).every((x) => x.mm! < 0.1), `${where}: ${rain.starts}`).toBe(true);
          }
        }
      }

      /* hoursHeading */
      const hours = hoursHeading(f, s);
      if (hours) {
        for (const [, n, time] of hours.matchAll(/(-?\d+)° by ([^,]+)/g)) {
          count("by");
          expect(tempAt(when(time!, (y) => H.time.includes(y / 1000) && tempAt(y) === Number(n))), `${where}: ${hours}`).toBe(Number(n));
        }
        const warm = /^(-?\d+)° or warmer (.+?)(?:,|$)/.exec(hours);
        if (warm) {
          count("warmer");
          const xs = H.time.map((x) => x * 1000).filter((x) => x > now - HOUR && x < now + 26 * HOUR);
          const said = xs.flatMap((a) => xs.filter((b) => b > a).map((b) => [a, b] as const)).filter(([a, b]) => (a <= now ? warm[2] === `until ${atHour(f.timezone, b, en)}` : warm[2] === hourSpan(f.timezone, a, b, en, { from: true })));
          expect(said.length, `${where}: ${hours}`).toBeGreaterThan(0);
          expect(xs.filter((x) => x >= said[0]![0] && x <= said[0]![1]).every((x) => tempAt(x) >= Number(warm[1])), `${where}: ${hours}`).toBe(true);
        }
        const morning = /, (clear|cloudy|foggy|rain|snow) (by morning|all night)$/.exec(hours);
        if (morning) {
          count("morning");
          const xs = H.time.map((_, i) => i).filter((i) => H.time[i]! * 1000 > now && H.time[i]! * 1000 < now + 15 * HOUR);
          const seven = xs.find((i) => atHour(f.timezone, H.time[i]! * 1000, en).startsWith(clock === "24" ? "07:00" : "7 AM") || atHour(f.timezone, H.time[i]! * 1000, en) === "7:00");
          if (seven != null) {
            const ok = { clear: [0, 1], cloudy: [3], foggy: [45, 48], rain: null, snow: null }[morning[1]!];
            if (ok) expect(ok, `${where}: ${hours}`).toContain(H.code[seven]);
            else expect((H.precip[seven] ?? 0) >= 0.1 || (H.snowfall[seven] ?? 0) >= 0.07, `${where}: ${hours}`).toBe(true);
          }
        }
      }

      /* nextRain */
      const next = nextRain(f, s);
      if (next) {
        count("next rain");
        const D = f.daily;
        const i0 = D.time.findLastIndex((x) => x * 1000 <= now);
        if (/^No (more )?rain/.test(next.line) && / today\./.test(next.line)) dry(now, endOfDay, 5);
        if (/^No rain( or snow)? today\./.test(next.line)) dry(D.time[i0]! * 1000 + 1, now);
        const n = /in the next (\d+) days/.exec(next.title)?.[1];
        if (n) {
          count("none in days");
          // Together, not only each alone.
          const together = 100 * (1 - D.precipProbMax.slice(i0 + 1, i0 + 1 + Number(n)).reduce<number>((p, x) => p * (1 - (x ?? 0) / 100), 1));
          expect(together, `${where}: ${next.title}`).toBeLessThan(/^No/.test(next.title) ? 5 : 20);
          if (/^No/.test(next.title)) expect(Number(n)).toBeLessThanOrEqual(4);
          for (let i = i0 + 1; i <= i0 + Number(n); i++) {
            if (/^No/.test(next.title)) expect(D.precipSum[i] ?? 0, `${where}: ${next.title}`).toBeLessThan(0.1);
            expect(D.precipProbMax[i] ?? 0, `${where}: ${next.title}`).toBeLessThan(/^No/.test(next.title) ? 5 : 20);
          }
        }
        // Never a figure not worth one: "Next chance Jan 1, 2%".
        const named = /(\d+)%/.exec(next.line)?.[1];
        if (named) expect(Number(named), `${where}: ${next.line}`).toBeGreaterThanOrEqual(someChance(f));
        const p = /(\d+)%/.exec(next.detail ?? next.title)?.[1];
        // Rain that's given a time has the chance of its own hours; everything else a day's.
        const timed = / about /.test(next.title);
        if (p && (google || !timed)) expect([...H.precipProb, ...D.precipProbMax].some((x) => x === Number(p)), `${where}: ${next.title}`).toBe(true);
        if (p && !google && / later today/.test(next.title)) expect(Number(p), `${where}: ${next.title}`).toBe(ofToday);
        if (/tomorrow/.test(next.title)) expect((D.precipProbMax[i0 + 1] ?? 0) >= someChance(f) || [56, 57, 66, 67, 95, 96, 99].includes(D.code[i0 + 1]!) || (D.precipSum[i0 + 1] ?? 0) >= 0.1 || spans.some((x) => x.i >= 24 * (i0 + 1) - 2 && ((x.mm ?? 0) >= 0.1 || (x.p ?? 0) >= someChance(f))), `${where}: ${next.title}`).toBe(true);
      }

      /* windLine, sunLine */
      const wind = windLine(f, s);
      if (wind) {
        count("wind");
        // Each gust with the hour it was the strongest of; steady wind from its reading on.
        const gusty = /usts to/.test(wind.detail!);
        const early = gusty ? HOUR : 0;
        const xs = H.time.map((x, i) => ({ from: x * 1000 - early, v: (gusty ? H.gust10 : H.wind10)[i], steady: H.wind10[i] ?? 0 })).filter((x) => x.from + HOUR > now && x.from < endOfDay);
        const most = Math.max(...xs.map((x) => x.v!));
        const tail = wind.title.replace(/^(Light wind|Breezy|Windy|Very windy) /, "");
        const step = ["Light", "Breezy", "Windy", "Very"].findIndex((x) => wind.title.startsWith(x));
        const strength = (x: (typeof xs)[number]) => Math.max((gusty ? [8.9, 13.4, 20.1] : [6.7, 11.2, 17.9]).filter((y) => x.v! >= y).length, [6.7, 11.2, 17.9].filter((y) => x.steady >= y).length);
        expect(Math.max(...xs.map(strength)), `${where}: ${wind.title}`).toBe(step);
        const u = (x: number) => atHour(f.timezone, x, en);
        const stretch = xs.flatMap((x, a) => xs.slice(a).map((y) => [x.from, y.from + HOUR] as const)).filter(([a, b]) =>
          tail === "for the rest of the day" ? a <= now && b >= endOfDay : b >= endOfDay ? tail === `from ${u(a)}` : a <= now ? tail === `until ${u(b)}` : tail === hourSpan(f.timezone, a, b, en, { from: true }),
        );
        expect(stretch.some(([a, b]) => xs.filter((x) => x.from >= a && x.from < b).every((x) => strength(x) === step)), `${where}: ${wind.title}`).toBe(true);
        const shown = Number(/(\d+)\D*$/.exec(wind.detail!.replace(/km\/h|mph/, ""))![1]);
        expect(shown, `${where}: ${wind.detail}`).toBe(Math.round(most * (units.wind === "mph" ? 2.236936 : 3.6)));
      }
      const sun = sunLine(f, s);
      if (sun) {
        count("sun");
        const xs = H.time.map((_, i) => i).filter((i) => H.time[i]! * 1000 > now - HOUR && H.time[i]! * 1000 <= endOfDay);
        const top = Math.round(Math.max(...xs.map((i) => H.uv[i]!)));
        expect(sun.detail, where).toContain(`UV ${top},`);
        expect(/^Strong/.test(sun.title), `${where}: ${sun.title}`).toBe(top >= 6);
      }
    }
    // The odd forecasts did reach every kind of sentence.
    for (const k of ["dry", "little chance", "rain from", "chance", "rain now", "temperature", "dry until", "rain chart", "over", "by", "warmer", "morning", "next rain", "none in days", "wind", "sun"]) expect([k, (seen[k] ?? 0) >= 5]).toEqual([k, true]);
  }, 60_000);
});

it("promises no dry weather while a warning or a storm leads the page", () => {
  const DRY = /\bdry\b|little chance|poca probabilidad|no (more )?rain|no (more )?precip|over by|clear (by|all)|cloudy (by|all)|\bsec[oa]\b|sin (más )?lluvia|despejad/i;
  const all = (f: Forecast, s: Say) => [quietHeading(f, s), ...Object.values(rainHeading(f, s) ?? {}), rainAndTonight(f, s), hoursHeading(f, s), ...Object.values(nextRain(f, s) ?? {})].filter(Boolean).map(plain);
  const days: [string, number, Parameters<typeof forecast>[0]][] = [
    ["dry", 14.5, { quarters: [MIDNIGHT + 14.5 * HOUR, Array(12).fill(0)] }],
    ["rain soon over", 19.5, { quarters: [MIDNIGHT + 19.5 * HOUR, [0.8, 7.6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]], hourly: { precip: (h) => (h === 20 ? 8 : 0), precipProb: (h) => (h === 20 ? 90 : 0) } }],
    ["clearing", 19.5, { hourly: { code: (h) => (h < 27 ? 3 : 0) } }],
    ["cloudy", 19.5, { hourly: { code: () => 3 } }],
    ["rain on another day", 9, { hourly: { precip: (h) => (h === 60 ? 5 : 0), precipProb: (h) => (h === 60 ? 90 : 0) } }],
  ];
  for (const [name, h, o] of days)
    for (const t of [en, es]) {
      const f = forecast({ now: MIDNIGHT + h * HOUR, ...o });
      expect(all(f, say(h, { t })).some((x) => DRY.test(x)), name).toBe(true);
      expect(all(f, say(h, { t, noDry: true })).filter((x) => DRY.test(x)), name).toEqual([]);
    }
  // The rain there is stays.
  const [, h, o] = days[1]!;
  expect(rainHeading(forecast({ now: MIDNIGHT + h * HOUR, ...o }), say(h, { noDry: true }))!.title).toMatch(/^Heavy rain/);
});
