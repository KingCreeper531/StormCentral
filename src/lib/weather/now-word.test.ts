import { describe, expect, it } from "vitest";
import type { Forecast } from "../api/forecast-shape";
import type { AirportNow } from "../aviation/now";
import { nowWord, reportedNear, withAirport } from "../aviation/word";
import { withDayChances } from "../day-chance";
import { translator } from "../i18n/core";
import "../i18n/all";
import { rainTotal } from "./rain-total";
import { nextRain, quietHeading, rainHeading, thunderIn } from "./sentences";
import { UNIT_PRESETS } from "./units";
import { fallsNow } from "./now-word";

/** Boston, December 24, 11:06 PM: steady rain at 61 °F. */
const NOW = Date.parse("2026-12-25T04:06:00Z");
const HOUR = 3_600_000;
const BOSTON = { lat: 42.36, lon: -71.06 };
const forecast = (code: number, mm: number, temp = 16, hourly = code) => {
  const from = Date.parse("2026-12-25T04:00:00Z") / 1000;
  const n = Array.from({ length: 24 }, (_, i) => i);
  return {
    ...BOSTON, timezone: "America/New_York", fetchedAt: NOW, current: { time: NOW / 1000 - 300, code, temp, cloud: 100, isDay: 0 },
    minutely15: { time: [1, 2, 3, 4].map((k) => from + k * 900), precip: [mm, mm, mm, mm] },
    hourly: { time: n.map((i) => from + i * 3600), temp: n.map(() => temp), precip: n.map(() => 1), precipProb: n.map(() => 100), snowfall: n.map(() => 0), code: n.map(() => hourly), isDay: n.map(() => 0) },
    daily: { time: [from - 23 * 3600, from + 3600], tMin: [null, null], tMax: [null, null], code: [code, code], precipProbMax: [100, 100] },
  } as unknown as Forecast;
};
const airport = (falls: string, minutes = 12, lat = 42.36, lon = -71.01): AirportNow => ({ id: "KBOS", town: "Boston", lat, lon, at: NOW - minutes * 60_000, falls });
const word = (code: number, mm: number, reports: AirportNow[] = [], temp = 16) => withAirport(forecast(code, mm, temp), NOW, nowWord(reports, BOSTON, NOW, temp)).current.code;

it("the airport nearby has the word, and the sentence says the same", () => {
  expect([word(51, 0.4, [airport("RA")]), word(53, 0.4, [airport("-RA BR")]), word(61, 0.8, [airport("+RA")])]).toEqual([63, 61, 65]);
  // No "heavy" where the 15 minutes say light.
  expect(word(61, 0.2, [airport("+RA")])).toBe(63);
  const said = (reports: AirportNow[], mm = 0.4) => quietHeading(withAirport(forecast(51, mm), NOW, nowWord(reports, BOSTON, NOW, 16)), { t: translator("en"), units: UNIT_PRESETS.imperial, now: NOW });
  expect(said([airport("RA")])).toMatch(/^Rain now\./);
  expect(said([airport("+RA")], 0.8)).toMatch(/^Heavy rain now\./);
  expect(said([])).toMatch(/^Light drizzle now\./);
});
it("not from an old report, one too far, or one that can't be the place's", () => {
  expect([word(51, 0.4, [airport("RA", 70)]), word(51, 0.4, [airport("RA", 5, 42.9)]), word(61, 0.4, [airport("-SN")], 10), word(71, 0.4, [airport("RA")], -5)]).toEqual([51, 51, 61, 71]);
  // Nothing falls there, or something without a word: the forecast's stays. Thunder and ice aren't talked away.
  expect([word(61, 0.4, [airport("")]), word(61, 0.4, [airport("UP")]), word(95, 0.4, [airport("RA")]), word(66, 0.4, [airport("RA")], 0)]).toEqual([61, 61, 95, 66]);
});
it("just above freezing a report decides between rain and snow only where it fits the place's heat, but says that it falls", () => {
  // Mount Pocono, December 28, 2026, 12:46 UTC: light snow at 11:53, rain since 11:59.
  expect([word(61, 0.4, [airport("-SN")], 1.7), word(61, 0.4, [airport("-SN")], 0.8), word(61, 0.4, [airport("-SN", 53)], -1)]).toEqual([61, 71, 71]);
  expect([word(71, 0.4, [airport("-RA")], 0.8), word(71, 0.4, [airport("-RA", 53)], 1.7)]).toEqual([71, 61]);
  expect([word(61, 0, [airport("-SN", 53)], 1.7), word(61, 0, [airport("", 20)], 1.7)]).toEqual([61, 3]);
  expect(word(61, 0.4, [airport("-FZRA", 53)], 0.4)).toBe(66);
});
describe("snow at an airport that is cold enough for it, under a forecast that is too warm", () => {
  // Miles to the east of the place, and minutes old.
  const at = (tempC: number | undefined, minutes = 9, { miles = 1, elevM = 101, falls = "-SN BR" } = {}): AirportNow => ({ ...airport(falls, minutes, 42.36, BOSTON.lon + (miles * 1.609) / 82.2), elevM, ...(tempC != null && { tempC }) });
  const under = (a: AirportNow | AirportNow[], temp = 3.3, code = 61, elevM = 101, mm = 0.4) => withAirport(forecast(code, mm, temp), NOW, nowWord([a].flat(), { ...BOSTON, elevM }, NOW, temp));
  const here = (...a: Parameters<typeof under>) => under(...a).current.code;
  it("is the place's by the airport's own air: snow, or rain or snow where it isn't clear", () => {
    // December 28, 2026. Mount Pocono at 20:34 UTC, 34 °F, 9 minutes old, and Burlington at 19:33, 33 °F, 39 minutes old: light rain on the page.
    expect([here(at(1.1)), here(at(0.6, 39)), here(at(0.6))]).toEqual([69, 71, 71]);
    // Old ones at an airport above 1 °C that stood against rain: Mount Pocono at 11:33 (36 °F) and 12:34 (35 °F).
    expect([here(at(2.2, 40), 2.8), here(at(1.7, 41), 2.8)]).toEqual([69, 69]);
    expect([1, 1.1, 3, 3.1].map((t) => here(at(t)))).toEqual([71, 69, 69, 61]);
    // From 20 km on less sure from a forecast of 3 °C on; from 40 km on nothing.
    for (const minutes of [9, 59]) expect([1, 1.1, 3, 3.1].map((t) => here(at(t, minutes, { miles: 15 }), 3))).toEqual([71, 69, 69, 61]);
    expect([3.1, 4, 4.1].map((temp) => here(at(0, 9, { miles: 15 }), temp))).toEqual([69, 69, 61]);
    expect([here(at(0), 6), here(at(-3, 9, { miles: 26 }))]).toEqual([71, 61]);
    expect([here(at(undefined)), here(at(0, 61))]).toEqual([61, 61]);
  });
  it("goes by the place's height", () => {
    // A valley town 300 m below has it 2 °C warmer than the mountain's airport, one 600 m below hears nothing of it.
    expect([here(at(-1, 9, { elevM: 401 })), here(at(0, 9, { elevM: 401 })), here(at(-9, 9, { elevM: 701 }))]).toEqual([71, 69, 61]);
  });
  it("is both where the airport has both, in whatever order, and what the forecast has as well", () => {
    expect(["-RASN", "-SNRA", "-RASNPL"].map((falls) => here(at(0.6, 9, { falls })))).toEqual([68, 68, 68]);
    // With ice pellets alone it's snow: no rain is reported.
    expect(["-SNPL", "+SNPL", "-PLSN"].map((falls) => here(at(0.6, 9, { falls })))).toEqual([71, 73, 71]);
    // Unclear, it's either; too warm by both, rain; cold by the forecast, both.
    expect([here(at(2, 9, { falls: "-SNRA" })), here(at(8, 9, { falls: "-SNRA" }), 9, 51), here(at(undefined, 9, { falls: "-SNRA" }), 0.5)]).toEqual([69, 61, 68]);
    expect(reportedNear([at(0.6, 9, { falls: "-SNRA" })], { ...BOSTON, elevM: 101 }, NOW, 4)?.what).toBe("Rain and snow");
    expect([here(at(0.6, 40), 1.7, 71), here(at(3), -1), here(at(3, 50), 0.5)]).toEqual([71, 71, 71]);
  });
  it("changes nothing below freezing: heavy snow in the forecast stays that", () => {
    const cold = (falls: string, own: number, mm: number) => under(at(-2, 9, { falls }), -3, own, 101, mm).current.code;
    const both = (falls: string) => [cold(falls, 75, 3), cold(falls, 73, 0.8)];
    // Rain first doesn't fit such cold: the forecast's own word stands. Snow first is snow, as strong as it's reported.
    expect(["-RASN", "RASN", "-RASNPL"].map(both)).toEqual([[75, 73], [75, 73], [75, 73]]);
    expect(["-SNRA", "-SNPL", "-PLSN", "+SNPL"].map(both)).toEqual([[71, 71], [71, 71], [71, 71], [75, 75]]);
  });
  it("leaves rain and thunder their rules, and freezing rain within 10 miles goes by the airport's own air", () => {
    expect([here(at(0.6, 9, { falls: "-RA" })), here(at(0.6), 3.3, 95)]).toEqual([61, 95]);
    const ice = (miles: number, tempC: number | undefined = -0.6) => at(tempC, 9, { miles, falls: "-FZRA" });
    expect([here(ice(6)), here(ice(12)), here(at(undefined, 9, { miles: 6, falls: "-FZRA" }))]).toEqual([66, 61, 61]);
    // Also at a place 75 m lower, though it's 0.8 °C there by the height (Evans Mills by Fort Drum, NY, December 28, 2026):
    // cold air lies low in freezing rain, and 54 of 66 such looks had ice, snow, something unknown or rain at 33 °F or less there.
    expect([here(at(0.3, 9, { miles: 5, falls: "-FZRA", elevM: 176 })), here(at(0.6, 9, { miles: 5, falls: "-FZRA", elevM: 176 }))]).toEqual([66, 61]);
    // And at one so much higher that it freezes there.
    expect([here(at(1.2, 9, { miles: 5, falls: "-FZRA", elevM: 0 })), here(at(1.5, 9, { miles: 5, falls: "-FZRA", elevM: 0 }))]).toEqual([66, 61]);
    expect(reportedNear([ice(2)], { ...BOSTON, elevM: 101 }, NOW, 4)?.what).toBe("Freezing rain");
    // Until the next report can be there, snow and rain for an hour.
    const old = (minutes: number, falls = "-FZRA") => here(at(-0.6, minutes, { miles: 6, falls }));
    expect([old(60), old(61), old(75), old(76), old(61, "FZDZ")]).toEqual([66, 66, 66, 61, 56]);
    expect([old(60, "-SN"), old(61, "-SN")]).toEqual([71, 61]);
    // Beside a nearer airport's snow too.
    expect(here([at(0), ice(6)])).toBe(66);
    expect(reportedNear([at(0), ice(6)], { ...BOSTON, elevM: 101 }, NOW, 4)?.what).toBe("Freezing rain");
  });
  it("the line below doesn't take the snow into hours of rain", () => {
    const said = (a: AirportNow, mm = 0.2, lang: "en" | "es" = "en", temp = 3.3) => {
      const p = under(a, temp, 61, 101, mm);
      return [quietHeading(p, { ...EN, t: translator(lang) })!.split(". ")[0], rainHeading(p, { ...EN, t: translator(lang) })?.title].map((x) => x?.replace(/\s/g, " "));
    };
    expect(said(at(0.6))).toEqual(["Light snow now.", expect.stringMatching(/^Light rain or snow until/)]);
    expect(said(at(1.6))).toEqual(["Rain or wet snow now.", expect.stringMatching(/^Rain or wet snow until/)]);
    expect(said(at(1.6), 0.2, "es")).toEqual(["Lluvia o nieve húmeda ahora.", expect.stringMatching(/^Lluvia o nieve húmeda al menos/)]);
    // Its light snow doesn't hide the forecast's heavy rain.
    expect(said(at(0.6), 4)).toEqual(["Light snow now.", expect.stringMatching(/^Heavy rain or snow until/)]);
    expect(said(at(1.6, 9, { falls: "-RA" }), 4)[1]).toMatch(/^Heavy rain/);
  });
  it("heavy rain that comes after the snow is still said, and warm hours aren't called snow", () => {
    // Light rain now; from 11:30 PM on `mm` in 15 minutes, and from midnight on `warm`.
    const later = (temp: number, warm: number, mm: number, code = 63, cold = 1) => {
      const f = forecast(61, 0.2, temp);
      const from = Date.parse("2026-12-25T04:00:00Z") / 1000;
      f.minutely15 = { time: Array.from({ length: 12 }, (_, k) => from + (k + 1) * 900), precip: Array.from({ length: 12 }, (_, k) => (k < 4 ? 0.2 : mm)) };
      f.hourly.temp = f.hourly.temp.map((_, i) => (i < cold ? temp : warm));
      f.hourly.code = f.hourly.code.map((_, i) => (i < 2 ? 61 : code));
      f.hourly.precip = f.hourly.precip.map((_, i) => (i < 2 ? 0.8 : mm * 4));
      return withAirport(f, NOW, nowWord([at(0.6, 9, { miles: 2 })], { ...BOSTON, elevM: 101 }, NOW, temp));
    };
    const title = (f: Forecast, lang: "en" | "es" = "en") => rainHeading(f, { ...EN, t: translator(lang) })?.title.replace(/\s/g, " ");
    for (const temp of [1, 3.3]) {
      const f = later(temp, 8, 3, 65);
      expect(quietHeading(f, EN), `${temp}`).toMatch(/snow now/i);
      expect(title(f), `${temp}`).toMatch(/^Heavy rain from midnight/);
      expect(title(f, "es"), `${temp}`).toMatch(/^Lluvia fuerte desde/);
      expect(rainTotal(f, EN, NOW + 5 * HOUR, { flood: null, wary: false })).toEqual({ force: "Heavy at times.", total: null, flood: null });
      expect(rainTotal(f, EN, NOW + 5 * HOUR, { flood: "Flood Watch", wary: false })).toMatchObject({ force: expect.stringMatching(/heavy/i), total: null });
    }
    // 46 °F from midnight on: no "Snow until at least 2 AM".
    for (const temp of [1, 1.5, 3.3]) expect(title(later(temp, 8, 0.8)), `${temp}`).toMatch(/^(?:Light r|R)ain or snow until/);
    // Nor where only the later hours are that warm.
    for (const temp of [1, 1.5]) for (const cold of [2, 3]) expect(title(later(temp, 8, 0.8, 63, cold)), `${temp} ${cold}`).toMatch(/^(?:Light r|R)ain or snow until/);
    expect(title(later(1, 1, 0.8))).toMatch(/^(?:Light s|S)now until/);
  });
  it("has no melted inches that read as its depth", () => {
    const total = (a: AirportNow[], flood: string | null = null) => rainTotal(under(a.length ? a : at(9, 9, { falls: "-RA" }), 3.3), EN, NOW + 5 * HOUR, { flood, wary: false });
    expect(total([])?.total).toMatch(/^About/);
    for (const a of [at(0.6), at(1.5), at(0.6, 9, { falls: "-RASN" })]) expect(total([a])).toEqual({ force: null, total: null, flood: null });
    const pours = under(at(0.6), 3.3);
    pours.hourly.precip = pours.hourly.precip.map(() => 9);
    expect(rainTotal(pours, EN, NOW + 5 * HOUR, { flood: null, wary: false })).toEqual({ force: "Heavy at times.", total: null, flood: null });
    expect(total([at(0.6)], "Flood Watch")).toMatchObject({ force: null, total: null, flood: expect.stringMatching(/Flood Watch/) });
  });
});
it("the sky's word goes with the 15 minutes: no drizzle without any, no overcast in the rain", () => {
  expect([word(51, 0), word(3, 0.4), word(3, 1), word(3, 0.4, [], -5), word(3, 0)]).toEqual([3, 61, 63, 71, 3]);
  // An old reading isn't touched.
  const f = forecast(51, 0);
  expect(withAirport({ ...f, current: { ...f.current, time: (NOW - 2 * HOUR) / 1000 } }, NOW, null).current.code).toBe(51);
});

const EN = { t: translator("en"), units: UNIT_PRESETS.imperial, now: NOW };
/** The heading, the line on the next hours, and when the heading's storms begin. */
const page = (code: number, mm: number, temp: number, hourly = code, reports: AirportNow[] = []) => {
  const f = withAirport(forecast(code, mm, temp, hourly), NOW, nowWord(reports, BOSTON, NOW, temp));
  const heading = quietHeading(f, EN);
  return [heading?.split(". ")[0]!.replace(/\.$/, ""), rainHeading(f, EN)?.title, thunderIn(heading, f, EN)] as const;
};
it("the more dangerous word never gives way to a milder one", () => {
  for (const code of [61, 3]) expect(page(code, 0.3, -1, 66).slice(0, 2)).toEqual(["Freezing rain now", "Freezing rain now, and on through the night"]);
  for (const code of [63, 3]) expect(page(code, 0.5, 16, 95)).toEqual(["Thunderstorms now", expect.stringMatching(/^Rain/), NOW]);
  // Nor an airport's thunder, nor the forecast's ice to an airport's rain. The heading keeps to it without the airport's step too.
  expect(page(61, 0.4, 16, 61, [airport("-TSRA")])).toEqual(["Thunderstorms now", expect.any(String), NOW]);
  expect(page(66, 0.3, 0, 66, [airport("RA")])[0]).toBe("Freezing rain now");
  expect(quietHeading(forecast(61, 0.3, -1, 66), EN)).toMatch(/^Freezing rain now/);
});
it("light snow stays, however little the 15 minutes have", () => {
  expect([word(71, 0.07, [], -5), word(71, 0.03, [], -5), word(71, 0, [], -5)]).toEqual([71, 71, 3]);
  expect(page(71, 0.07, -5)[0]).toBe("Light snow now");
  expect(page(71, 0.07, -5)[1]).toMatch(/^Light snow/);
  // The airport is asked then too, and at nothing at all.
  expect([fallsNow(forecast(71, 0, -5), NOW), fallsNow(forecast(3, 0, -5), NOW)]).toEqual([true, false]);
  expect(page(71, 0, -5, 71, [airport("-SN")])[0]).toBe("Light snow now");
});
it("the line on the next hours has the heading's word", () => {
  expect(page(71, 0.3, -3, 71, [airport("FZRA")]).slice(0, 2)).toEqual(["Freezing rain now", "Freezing rain now"]);
  expect(page(61, 0.3, 1, 61, [airport("SN")]).slice(0, 2)).toEqual(["Snow now", expect.stringMatching(/^Snow /)]);
  expect(page(61, 0.2, 16, 61, [airport("+RA")]).slice(0, 2)).toEqual(["Rain now", expect.stringMatching(/^Rain /)]);
});
it("an airport's thunder counts as far as it's heard, its freezing rain where it may freeze here", () => {
  // 5, 14 and 20 miles to the east.
  const [near, off, far] = [-70.96, -70.79, -70.67];
  const at = (lon: number, falls = "TSRA", temp = 16) => withAirport(forecast(61, 0.3, temp), NOW, nowWord([airport(falls, 5, 42.36, lon)], BOSTON, NOW, temp)).current;
  expect(at(near)).toMatchObject({ code: 95 });
  expect(at(near)).not.toHaveProperty("thunder");
  for (const lon of [off, far]) expect(at(lon)).toMatchObject({ code: 61, thunder: { town: "Boston" } });
  expect(Math.round(at(far).thunder!.km / 1.609)).toBe(20);
  expect([at(near, "FZRA", 1.5).code, at(far, "FZRA", 1.5).code, at(far, "FZRA", 0.5).code]).toEqual([66, 61, 66]);
  // Thunder without rain at the airport, and freezing rain with thunder: both are told.
  expect(at(near, "TS")).toMatchObject({ code: 61, thunder: { town: "Boston" } });
  // Where nothing falls by the forecast's 15 minutes, thunder alone doesn't make it rain.
  const dry = withAirport(forecast(61, 0, 16), NOW, nowWord([airport("TS", 5, 42.36, near)], BOSTON, NOW, 16)).current;
  expect(dry).toMatchObject({ falls: false, thunder: { town: "Boston" } });
  expect(dry.code).toBeLessThan(4);
  expect(at(near, "-TSFZRA", -1)).toMatchObject({ code: 66, thunder: { town: "Boston" } });
});
it("an airport's freezing rain speaks for now: how long it lasts is only said as far as the forecast has ice", () => {
  /** Rain all night, and `icy` for so many hours from the one we're in on, by its code or by its cold. */
  const said = (hours: number, by: "code" | "cold" = "code", lang: "en" | "es" = "en", dryFrom = 99, falls = "FZRA") => {
    const f = forecast(61, 0.3, 2.2);
    const is = (i: number) => i >= 1 && i <= hours;
    const g = { ...f, hourly: { ...f.hourly, code: f.hourly.code.map((_, i) => (i >= dryFrom ? 3 : by === "code" && is(i) ? 66 : 61)), temp: f.hourly.temp.map((_, i) => (by === "cold" && is(i) ? 0.5 : 2.2)), precip: f.hourly.precip.map((v, i) => (i >= dryFrom ? 0 : v)), precipProb: f.hourly.precipProb.map((v, i) => (i >= dryFrom ? 0 : v)) } } as Forecast;
    const say = { ...EN, t: translator(lang) };
    const named = withAirport(g, NOW, nowWord([{ ...airport(falls), tempC: -0.5 }], BOSTON, NOW, 2.2));
    const h = rainHeading(named, say);
    return [quietHeading(named, say)!.split(". ")[0]!.replace(/\.$/, ""), h?.title, h?.over, h?.overSentence].map((x) => x?.replace(/\s/g, " ") ?? null);
  };
  expect(said(0)).toEqual(["Freezing rain now", "Freezing rain now", null, null]);
  expect(said(0, "code", "en", 5)).toEqual(["Freezing rain now", "Freezing rain now", null, null]);
  expect(said(0, "code", "en", 99, "+FZRA")[1]).toMatch(/^(?:Heavy f|F)reezing rain now$/);
  expect(said(0, "code", "es").slice(0, 2)).toEqual(["Lluvia helada ahora", "Lluvia helada ahora"]);
  // Two hours of ice by the forecast, then rain: up to there, by its code or its cold.
  for (const by of ["code", "cold"] as const) {
    expect(said(2, by)[1], by).toMatch(/^Freezing rain until (?:1 AM|at least midnight)/);
    expect(said(2, by)[0], by).toBe("Freezing rain now");
    expect(said(99, by)[1], by).toMatch(/until at least|through the night/);
    if (by === "code") expect(said(12)[1]).toBe("Freezing rain until 11 AM EST");
  }
});
it("the report of ice now never hides the forecast's next ice", () => {
  /** Rain all night, but ice in the hours that end at these; 11 PM's is 0. */
  const said = (icy: number[], report = "FZRA", lang: "en" | "es" = "en", more: { cold?: Record<number, number>; chance?: number; storm?: number } = {}) => {
    const f = forecast(61, 0.3, 2.2);
    const g = { ...f, hourly: { ...f.hourly, code: f.hourly.code.map((_, i) => (i === more.storm ? 95 : icy.includes(i) ? 66 : 61)), temp: f.hourly.temp.map((_, i) => more.cold?.[i] ?? 2.2), precipProb: f.hourly.precipProb.map((v, i) => (more.chance && icy.includes(i) && i > 3 ? more.chance : v)) } } as Forecast;
    const say = { ...EN, t: translator(lang) };
    const named = withAirport(g, NOW, nowWord([{ ...airport(report), tempC: -0.5 }], BOSTON, NOW, 2.2));
    return [quietHeading(named, say)!.split(". ")[0]!.replace(/\.$/, ""), rainHeading(named, say)?.title].map((x) => x?.replace(/\s/g, " ").replace(/ EST/g, ""));
  };
  // Ice, rain between, ice again; and ice only later on. The hour we're in ends at 11 PM.
  expect(said([1, 2, 5, 6, 7, 8])).toEqual(["Freezing rain now, freezing rain again from 3 AM", "Freezing rain until 1 AM, freezing rain again from 3 AM"]);
  expect(said([5, 6, 7])).toEqual(["Freezing rain now, freezing rain again from 3 AM", "Freezing rain now, freezing rain again from 3 AM"]);
  expect(said([5, 6, 7], "FZRA", "es")[0]).toMatch(/^Lluvia helada ahora, lluvia helada de nuevo desde las 3 a\. ?m/);
  expect(said([5, 6], "FZRA", "en", { chance: 30 })[0]).toBe("Freezing rain now, freezing rain possible from 3 AM");
  // As much as beside a report of plain rain, and thunder keeps its place too.
  expect(said([5, 6, 7], "RA")[0]).toBe("Freezing rain from 3 AM, rain now");
  expect(said([6, 7], "FZRA", "en", { storm: 4 })[0]).toBe("Freezing rain now, thunderstorms from 2 AM, freezing rain again from 4 AM");
  // Ice all along has no "again".
  expect(said([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])[0]).toBe("Freezing rain now");
  // An hour a hair warmer ends nothing.
  expect(said([], "FZRA", "en", { cold: { 1: 0.5, 2: 0.6, 3: 0.5, 4: 0.5, 5: 0.5, 6: 0.5 } })[1]).toMatch(/until at least/);
});
it("a freezing report in its last quarter of an hour gives way to a nearer airport's fresher rain", () => {
  const here = (iceMin: number, rain: Partial<AirportNow> = {}) => withAirport(forecast(61, 0.3, 2.2), NOW, nowWord([{ ...airport("-FZRA", iceMin, 42.36, -70.93), tempC: -0.5 }, { ...airport("-RA", 5, 42.36, -71.01), id: "KNEAR", tempC: 2.2, ...rain }], BOSTON, NOW, 2.2)).current.code;
  expect([here(60), here(61), here(75)]).toEqual([66, 61, 61]);
  // Not to snow with it, thunder's own rules apart, nor to rain where that freezes, nor to one that's no fresher or further off.
  expect([here(70, { falls: "" }), here(70, { tempC: 0.5 }), here(70, { lon: -70.88 }), here(70, { tempC: undefined })]).toEqual([66, 66, 66, 66]);
  // Nor where the place itself is that cold.
  const cold = nowWord([{ ...airport("-FZRA", 70, 42.36, -70.93), tempC: -0.5 }, { ...airport("-RA", 5, 42.36, -71.01), id: "KNEAR", tempC: 2.2 }], BOSTON, NOW, -1);
  expect(cold?.code).toBe(66);
});
it("names what comes within these hours, if it isn't what falls now", () => {
  /** Rain or snow now, at 3:06 PM, and from the second hour on (5 PM) something else. */
  const title = (code: number, then: number, temp: number, reports: AirportNow[] = []) => {
    const f = forecast(code, 0.3, temp);
    const n = Array.from({ length: 12 }, (_, i) => f.hourly.time[0]! + (i + 1) * 900);
    const turning = { ...f, minutely15: { time: n, precip: n.map(() => 0.3) }, hourly: { ...f.hourly, code: f.hourly.code.map((_, i) => (i <= 2 ? code : then)) } };
    return rainHeading(withAirport(turning, NOW, nowWord(reports, BOSTON, NOW, temp)), EN)?.title.replace(/\s/g, " ");
  };
  expect(title(61, 66, 1)).toBe("Freezing rain from 1 AM EST");
  expect(title(71, 66, -1)).toBe("Freezing rain from 1 AM EST");
  expect(title(71, 61, 1)).toMatch(/rain or snow until/i);
  // The airport's word still stands for hours that don't change.
  expect(title(61, 61, 1, [airport("SN")])).toMatch(/^Snow/);
  expect(title(66, 61, 1)).toMatch(/^Freezing rain until/);
});
it("the heading names ice and thunder to come, with their time, before it says that the rain is over", () => {
  const head = (code: number, then: number, chance = 90, lang: "en" | "es" = "en") => {
    const f = forecast(code, 0.3, 1);
    // From 2 AM on for two hours, then dry.
    const turning = { ...f, hourly: { ...f.hourly, code: f.hourly.code.map((_, i) => (i <= 2 ? code : i <= 4 ? then : 3)), precipProb: f.hourly.precipProb.map((_, i) => (i <= 2 ? 95 : i <= 4 ? chance : 2)), precip: f.hourly.precip.map((_, i) => (i <= 4 ? 1 : 0)) } };
    return quietHeading(withAirport(turning, NOW, null), { ...EN, t: translator(lang) })!.replace(/\s/g, " ").replace(/ EST/g, "").split(/(?<=\.) (?=[A-Z])/)[0];
  };
  expect(head(61, 66)).toBe("Freezing rain from 1 AM, light rain now.");
  expect(head(61, 66, 30)).toBe("Freezing rain possible from 1 AM, light rain now.");
  expect(head(63, 95)).toBe("Thunderstorms from 1 AM, rain now.");
  expect(head(66, 95)).toBe("Freezing rain now, thunderstorms from 1 AM.");
  expect(head(61, 66, 30, "es")).toMatch(/^Posible lluvia helada desde la 1 a\. ?m\., lluvia ligera ahora\./);
  expect(head(61, 95, 30, "es")).toMatch(/^Posibles tormentas eléctricas desde la 1 a\. ?m\., /);
  expect(head(61, 66, 90, "es")).toMatch(/^Lluvia helada desde la 1 a\. ?m\., lluvia ligera ahora\./);
  // Rain that turns to snow isn't "over" at the end of both.
  expect(head(63, 73)).toBe("Rain now, snow from 1 AM.");
  expect(head(73, 63)).toBe("Snow now, rain from 1 AM.");
  expect(head(63, 73, 30)).toMatch(/^Rain now/);
  // Thunder now doesn't hide the ice to come.
  expect(head(95, 66)).toBe("Thunderstorms now, freezing rain from 1 AM.");
  // Nothing milder to come takes its place.
  expect(head(66, 61)).toMatch(/^Freezing rain now(\.|, over)/);
  expect(head(61, 61)).toMatch(/^Light rain now(\.|, over)/);
});

it("a danger has its own time, not that of the rain before it", () => {
  const f = forecast(3, 0, 5);
  const day = (codes: Record<number, number>, chance = 95) =>
    withDayChances({ ...f, daily: { ...f.daily, precipSum: [0, 5] }, hourly: { ...f.hourly, code: f.hourly.code.map((_, i) => codes[i] ?? 3), precipProb: f.hourly.precipProb.map((_, i) => (codes[i] ? chance : 1)), precip: f.hourly.precip.map((_, i) => (codes[i] ? 1 : 0)) } }, null, NOW);
  const say = (g: Forecast, lang: "en" | "es" = "en") => [quietHeading(g, { ...EN, t: translator(lang) })!, nextRain(g, { ...EN, t: translator(lang) })?.title].map((x) => x?.replace(/\s/g, " ").replace(/ EST/g, "").replace(/(\.) (Down|\d).*/, "$1"));
  const turning = day({ 3: 61, 4: 61, 5: 66, 6: 66 });
  expect(say(turning)[1]).toMatch(/^Freezing rain from 3 AM, (\d+% chance of|next) rain (from )?about 1 AM$|^Next /);
  expect(say(turning)[0]).toMatch(/^Freezing rain from 3 AM, \d+% chance of rain from about 1 AM\./);
  expect(say(day({ 3: 61, 4: 95, 5: 66 }))[0]).toMatch(/^Thunderstorms from 2 AM, freezing rain from 3 AM, \d+% chance of rain from about 1 AM\./);
  // After a pause too; an unlikely one is possible, ice under 10% goes unsaid.
  expect(say(day({ 3: 61, 4: 61, 6: 66 }))[0]).toMatch(/^Freezing rain from 4 AM, .*rain from about 1 AM\./);
  expect(say(day({ 3: 61, 4: 61, 6: 95 }))[0]).toMatch(/^Thunderstorms from 4 AM, .*rain from about 1 AM\./);
  // From its first likely hour, when it has one.
  const rising = day({ 3: 61, 4: 66, 5: 66 });
  const likely = { ...rising, hourly: { ...rising.hourly, precipProb: rising.hourly.precipProb.map((p, i) => (i === 4 ? 25 : p)) } };
  expect(say(likely)[0]).toMatch(/^Freezing rain from 3 AM, /);
  expect(say(day({ 3: 66, 4: 61 }))[0]).toMatch(/chance of freezing rain from about 1 AM\./);
  expect(say(turning, "es")[0]).toMatch(/^Lluvia helada desde las 3 a\. ?m\., .*lluvia .*la 1 a\. ?m\./);
});
