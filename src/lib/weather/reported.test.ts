import { describe, expect, it } from "vitest";
import type { Forecast } from "../api/forecast-shape";
import { stationOf, type AirportNow } from "../aviation/now";
import { dryNear, nearer, nowWord, reportedNear, stationIce, stationNear, stationWord, withReported, type NowWord, type Reported, withAirport } from "../aviation/word";
import { translator } from "../i18n/core";
import "../i18n/all";
import { withReading } from "./day-view";
import { dayDetail } from "./forecast-detail";
import { hoursHeading, nextRain, quietHeading, rainHeading } from "./sentences";
import { UNIT_PRESETS } from "./units";

/** December 25, 2026, 9:14 AM, in Detroit and Burlington: snow fell until 9:53 and 9:45, the page said "Dry and partly sunny for the rest of the day." */
const NOW = Date.parse("2026-12-25T14:14:00Z");
const PLACE = { lat: 40.19, lon: -76.88 };
const start = Date.parse("2026-12-25T05:00:00Z") / 1000;
const n = Array.from({ length: 48 }, (_, i) => i);
/** `chance` (%) and `code` by hour from 1 AM on. */
const dry = (temp = -1, over: { cloud?: number; chance?: (i: number) => number; code?: (i: number) => number; mm?: (i: number) => number; now?: number; quarters?: number } = {}) =>
  ({
    ...PLACE, timezone: "America/New_York", utcOffsetSeconds: -18_000, fetchedAt: NOW - 60_000, source: "nws",
    current: { time: NOW / 1000 - 300, code: over.now ?? 2, temp, feelsLike: temp - 3, cloud: over.cloud ?? 50, isDay: 1 },
    minutely15: over.quarters == null ? null : { time: n.slice(0, 12).map((i) => NOW / 1000 - 840 + (i + 1) * 900), precip: n.slice(0, 12).map(() => over.quarters!) },
    hourly: { time: n.map((i) => start + (i + 1) * 3600), temp: n.map((i) => temp + (i === 14 ? 3 : 0)), precip: n.map((i) => over.mm?.(i) ?? 0), precipProb: n.map((i) => over.chance?.(i) ?? 1), snowfall: n.map(() => 0), code: n.map((i) => over.code?.(i) ?? 2), isDay: n.map(() => 1), ...Object.fromEntries(["feelsLike", "wind10", "dir10", "gust10"].map((k) => [k, n.map(() => 5)])) },
    daily: { time: [start, start + 86_400], tMin: [-4, -5], tMax: [2, 1], code: [2, 2], precipProbMax: [3, 3], precipSum: [0, 0], windMax: [], gustMax: [] },
  }) as unknown as Forecast;
/** So many miles to the east. */
const airport = (falls: string, { minutes = 12, miles = 6, town = "Harrisburg" as string | null } = {}): AirportNow => ({ id: `K${miles}`, town, lat: PLACE.lat, lon: PLACE.lon + (miles * 1.609) / (111.195 * Math.cos((PLACE.lat * Math.PI) / 180)), at: NOW - minutes * 60_000, falls });
const both = (f: Forecast, now: number, word: NowWord | null, reported: Reported | null) => withReported(withAirport(f, now, word), f, now, reported);
const page = (f: Forecast, airports: AirportNow[], now = NOW) => both(f, now, nowWord(airports, PLACE, now, f.current.temp), reportedNear(airports, PLACE, now, f.current.temp));
const say = (lang: "en" | "es" = "en", now = NOW) => ({ t: translator(lang), units: lang === "en" ? UNIT_PRESETS.imperial : UNIT_PRESETS.metric, now });
const heading = (f: Forecast, airports: AirportNow[], lang: "en" | "es" = "en") => quietHeading(page(f, airports), say(lang))?.replace(/\s/g, " ");

describe("an airport nearby reports what the forecast doesn't have", () => {
  it("the first sentence says what, where, how far and how old, and nothing says dry", () => {
    expect(heading(dry(), [])).toMatch(/^Dry and /);
    expect(heading(dry(), [airport("-SN BR")])).toBe("Light snow at Harrisburg airport, 6 mi away, 12 min ago. 36° by 3 PM EST.");
    expect(heading(dry(), [airport("-SN", { town: null })])).toMatch(/^Light snow at an airport 6 mi away, 12 min ago\./);
    expect(heading(dry(), [airport("-SN")], "es")).toMatch(/^Nieve ligera en el aeropuerto de Harrisburg, a 10 km, hace 12 min\. /);
    expect(heading(dry(), [airport("-SN", { minutes: 0, miles: 0.2 })])).toMatch(/, 1 mi away, 1 min ago\./);
    for (const f of [dry(), dry(-1, { quarters: 0 }), dry(-1, { now: 0 })]) {
      const p = page(f, [airport("-SN")]);
      const quiet = { ...say(), noDry: true };
      expect([quietHeading(p, say()), hoursHeading(p, quiet), rainHeading(p, quiet)?.title, nextRain(p, quiet)?.line].join(" ")).not.toMatch(/dry|no rain|little chance|sunny|clear/i);
    }
  });
  it("the word alone isn't a dry one beside it, as long as the report is named, or the hour called Now has rain", () => {
    const alone = (f: Forecast, lang: "en" | "es" = "en", now = NOW) => f.current.reported?.alone?.({ t: translator(lang), now }) ?? null;
    const p = page(dry(8), [airport("-RA")]);
    expect([alone(p), alone(p, "es")]).toEqual(["Probably light rain", "Probablemente lluvia ligera"]);
    expect(alone(p, "en", NOW + 20 * 60_000)).toBeNull();
    // An older report, and rain in the hour we're in: Boston, December 29, 2026, "47° Overcast" beside "Now: Rain".
    const old = airport("-RA", { minutes: 53 });
    expect(alone(page(dry(8), [old]))).toBeNull();
    const wet = page(dry(8, { code: (i) => (i >= 8 ? 63 : 2) }), [old]);
    expect([alone(wet), alone(wet, "es")]).toEqual(["Maybe rain", "Quizás lluvia"]);
    expect(alone(page(dry(8, { code: () => 63 }), [airport("TSRA")]))).toBe("Maybe rain");
    // Thunder and freezing rain have their sentence.
    for (const falls of ["TSRA", "-FZRA"]) expect(alone(page(dry(-1), [airport(falls)])), falls).toBeNull();
  });
  it("the hour we're in has a cloud then, however much cloud the forecast had", () => {
    for (const code of [0, 1, 2, 3, 4]) {
      const f = dry(-1, { now: code });
      const cloudy = { ...f, hourly: { ...f.hourly, code: f.hourly.code.map(() => code) } } as Forecast;
      const at = f.hourly.time.findIndex((t) => t * 1000 > NOW);
      expect(page(cloudy, [airport("-SN")]).hourly.code[at], `code ${code}`).toBe(3);
    }
  });
  it("rain, snow, ice and thunder, also where the sensor can't tell the kind", () => {
    const what = (falls: string, temp = 1) => heading(dry(temp), [airport(falls)])?.split(" at ")[0];
    expect(["-SN", "SN", "+SN", "-RA", "DZ", "FZRA", "-FZDZ", "PL", "TSRA", "VCTS -TSRA", "UP", "-SHSN", "GR"].map((x) => what(x))).toEqual(["Light snow", "Snow", "Heavy snow", "Light rain", "Drizzle", "Freezing rain", "Freezing drizzle", "Ice pellets", "Thunderstorm", "Thunderstorm", "Precipitation", "Light snow", "Hail"]);
    for (const falls of ["", "VCSH", "VCTS", "BLSN", "DRSN", "BR", "FG"]) expect(what(falls)).toMatch(/^Dry and/);
  });
  it("not where it can't be the place's: too far, too old, snow where it's warm, rain where it freezes", () => {
    for (const a of [airport("-SN", { miles: 26 }), airport("-SN", { minutes: 76 })]) expect(heading(dry(), [a])).toMatch(/^Dry and/);
    for (const falls of ["-SN", "FZRA", "PL"]) expect(heading(dry(8), [airport(falls)])).toMatch(/^Dry and/);
    expect(heading(dry(-6), [airport("-RA")])).toMatch(/^Dry and/);
    expect(heading(dry(8), [airport("TSRA")])).toMatch(/^Thunderstorm at/);
  });
  it("names rain and snow for a quarter of an hour, and still nothing says dry beside an older report", () => {
    const later = (minutes: number, falls = "-SN", temp = -1) => {
      const at = NOW + minutes * 60_000;
      // The report ages while the page stands open: it was of 9:14.
      return quietHeading(both(dry(temp), at, null, reportedNear([airport(falls, { minutes: 0 })], PLACE, NOW, temp)), { ...say("en", at), noDry: true })?.replace(/\s/g, " ");
    };
    expect(later(15)).toMatch(/^Light snow at Harrisburg airport, 6 mi away, 15 min ago\./);
    for (const minutes of [16, 74]) expect(later(minutes) ?? "").not.toMatch(/Light snow|dry|sunny/i);
    // Ice and thunder are named as long as it counts.
    expect([later(74, "-FZRA"), later(74, "TSRA", 8)].map((x) => x?.split(" at ")[0])).toEqual(["Freezing rain", "Thunderstorm"]);
    // What keeps the page from saying "dry".
    const until = (minutes: number) => page(dry(), [airport("-SN", { minutes })]).current.reported?.until;
    expect([until(18), until(60), until(76)]).toEqual([NOW + 57 * 60_000, NOW + 15 * 60_000, undefined]);
  });
  it("names it for half an hour where the report before had some too", () => {
    const at = (minutes: number, over: Partial<AirportNow> = { goesOn: true }) => heading(dry(), [{ ...airport("-SN", { minutes }), ...over }]);
    expect([at(16), at(30)].map((x) => x?.split(" at ")[0])).toEqual(["Light snow", "Light snow"]);
    for (const x of [at(31), at(16, {})]) expect(x).not.toMatch(/^Light snow/);
    // Not from further off.
    expect(heading(dry(), [{ ...airport("-SN", { miles: 7, minutes: 5 }), goesOn: true }])).not.toMatch(/^Light snow/);
  });
  it("names rain and snow from under 10 km, thunder and ice from 10 miles, and says dry beside none", () => {
    const quiet = (temp: number, ...airports: AirportNow[]) => quietHeading(page(dry(temp), airports), { ...say(), noDry: true })?.replace(/\s/g, " ") ?? "";
    expect(quiet(-1, airport("-SN", { miles: 6.1 }))).toMatch(/^Light snow at/);
    expect(quiet(8, airport("TSRA", { miles: 9.9 }))).toMatch(/^Thunderstorm at/);
    for (const ice of ["-FZRA", "-FZDZ"]) expect(quiet(-1, airport(ice, { miles: 9.9, minutes: 74 }))).toMatch(/^Freezing (rain|drizzle) at/);
    for (const a of [airport("-SN", { miles: 6.3 }), airport("-SN", { miles: 24 }), airport("TS", { miles: 10.1 }), airport("-FZRA", { miles: 10.1 }), airport("-FZDZ", { miles: 24 })]) {
      expect(quiet(-1, a)).not.toMatch(/ at |dry|sunny/i);
      expect(page(dry(-1), [a]).current).toMatchObject({ code: 2, reported: { until: NOW + 63 * 60_000 } });
    }
    // Also from behind nearer ones without it, and before a nearer one's snow.
    expect(quiet(-1, ...[2, 3, 4].map((miles) => airport("", { miles })), airport("-SN", { miles: 5 }), airport("-FZRA", { miles: 9 }))).toMatch(/^Freezing rain at .* 9 mi away/);
  });
  it("hears freezing rain 8 miles off under a dry forecast, by any age that counts", () => {
    // Indianapolis, February 5, 2025, 5 and 5:45 PM: light freezing rain at the airport and at Eagle Creek, 33 °F, none by HRRR.
    for (const minutes of [6, 22]) expect(heading(dry(0.6, { cloud: 100, code: () => 3 }), [airport("-FZRA", { miles: 8, minutes, town: "Indianapolis" })])).toMatch(new RegExp(`^Freezing rain at Indianapolis airport, 8 mi away, ${minutes} min ago\\.`));
  });
  it("says that freezing rain comes again where an airport nearby has just had some", () => {
    // Rain from 1 PM on, which freezes from 4 PM on.
    const later = dry(0.5, { chance: (i) => (i >= 13 && i < 20 ? 80 : 1), code: (i) => (i >= 16 && i < 20 ? 66 : i >= 13 && i < 20 ? 61 : 2), mm: (i) => (i >= 13 && i < 20 ? 1 : 0) });
    const ice = (falls: string, over = {}, lang: "en" | "es" = "en") => heading(later, [airport(falls, { minutes: 40, ...over })], lang);
    expect(ice("-FZRA")).toMatch(/40 min ago\. Freezing rain again from 4 PM/);
    expect(ice("-FZRA", {}, "es")).toMatch(/hace 40 min\. Lluvia [a-z ]+ de nuevo desde las 4 p\.m\./);
    // Not after drizzle or snow, nor where the report isn't named.
    for (const x of [ice("-FZDZ"), ice("-SN", { minutes: 5 }), ice("-FZRA", { miles: 12 })]) expect(x).not.toMatch(/again/);
  });
  it("one that is named goes before a nearer one that isn't", () => {
    expect(heading(dry(), [airport("-SN", { miles: 3, minutes: 50, town: "Capital City" }), airport("SN", { miles: 5 })])).toMatch(/^Snow at Harrisburg airport, 5 mi away/);
  });
  describe("names no beginning of the rain to come beside an airport under 10 km that had some", () => {
    // Portland, Maine, December 28, 2026, 8:35 AM: light rain at the airport by its report of 7:51, "100% chance of rain from about 9 AM" on Daily.
    const portland = (over: { snow?: boolean; quarters?: number[]; chance?: number | null } = {}) => {
      const f = dry(over.snow ? -3 : 5, { cloud: 100, now: 3, quarters: 0, chance: (i) => (i >= 10 ? (over.chance === undefined ? 100 : (over.chance as number)) : 5), code: (i) => (i >= 10 ? (over.snow ? 73 : 61) : 3), mm: (i) => (i >= 10 ? 1 : 0) });
      if (over.quarters) over.quarters.forEach((mm, k) => (f.minutely15!.precip[k] = mm));
      return f;
    };
    const report = (falls: string, over = {}) => airport(falls, { miles: 3, minutes: 44, town: "Portland", ...over });
    const all = (f: Forecast, a: AirportNow[], lang: "en" | "es" = "en") => {
      const [p, quiet] = [page(f, a), { ...say(lang), noDry: true }];
      return [quietHeading(p, quiet), nextRain(p, quiet)?.line, rainHeading(p, quiet)?.title, dayDetail(p, 0, { ...quiet, until: 0 } as never).title].map((x) => x?.replace(/\s/g, " "));
    };
    it("the chance stays, the time goes", () => {
      expect(all(portland(), [])[0]).toMatch(/^100% chance of rain from about 10 AM EST\./);
      expect(all(portland(), [report("-RA")])[0]).toMatch(/^100% chance of rain today\./);
      expect(all(portland(), [report("-RA")])[1]).toBe("100% chance of rain today");
      expect(all(portland(), [report("-RA")], "es")[0]).toMatch(/^100% de probabilidad de lluvia hoy\./);
      expect(all(portland({ snow: true }), [report("-SN")])[0]).toMatch(/^100% chance of snow today\./);
      expect(all(portland({ snow: true }), [report("-SN")], "es")[0]).toMatch(/^100% de probabilidad de nieve hoy\./);
      // Named, a quarter of an hour long: the same.
      expect(all(portland(), [report("-RA", { minutes: 5 })])[0]).toMatch(/^Light rain at Portland airport, 3 mi away, 5 min ago\. 100% chance of rain today\./);
    });
    it("nowhere, also where the 15-minute figures have it, or no chance is known", () => {
      const quarters = [0, 0, 0, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3];
      for (const lang of ["en", "es"] as const)
        for (const f of [portland(), portland({ quarters }), portland({ chance: null }), portland({ quarters, chance: null })])
          for (const text of all(f, [report("-RA")], lang)) expect(text ?? "").not.toMatch(/(?:rain|lluvia)[^.]* (?:from|about|desde|hacia|a partir)|starts|empieza|dry|seco/i);
      expect(all(portland({ quarters, chance: null }), [report("-RA")])[0]).toMatch(/^Rain today\./);
      expect(all(portland({ quarters, chance: null }), [report("-RA")], "es")[0]).toMatch(/^Lluvia hoy\./);
      expect(all(portland({ quarters }), [])[2]).toMatch(/^Rain from|^Light rain from/);
    });
    it("but from further off or longer ago it stays, and so does the hour of what's dangerous", () => {
      for (const a of [report("-RA", { miles: 7 }), report("-RA", { minutes: 76 })]) expect(all(portland(), [a])[0]).toMatch(/rain from about 10 AM/);
      const ice = portland();
      ice.hourly.code = ice.hourly.code.map((c, i) => (i === 14 ? 66 : c));
      expect(all(ice, [report("-RA")])[0]).toMatch(/^Freezing rain from 2 PM EST, 100% chance of rain today\./);
    });
  });
  it("an old report with nothing falling counts as much as a fresh one", () => {
    // Reno, December 28, 2026: "Light snow now", 36 minutes after it had ended.
    const f = dry(-1, { cloud: 100, now: 71, quarters: 0.1, code: () => 71, chance: () => 60, mm: () => 0.1 });
    expect(quietHeading(withReported(withAirport(f, NOW, null), f, NOW, null, dryNear([airport("", { miles: 3, minutes: 36, town: "Reno" })], PLACE, NOW)), say())?.replace(/\s/g, " ")).toMatch(/^Light snow possible now\. Nothing was falling at Reno airport, 3 mi away, 36 min ago\./);
  });
  it("tells of snow at a near airport that is cold enough for it, though the forecast is too warm", () => {
    const cold = { ...airport("-SN", { miles: 3, town: "Burlington" }), tempC: 0.6 };
    expect(heading(dry(4), [cold])).toMatch(/^Light snow at Burlington airport, 3 mi away, 12 min ago\./);
    expect(heading(dry(4), [{ ...cold, tempC: 2 }])).toMatch(/^Dry and/);
    // Not from 20 km on.
    const far = (miles: number) => page(dry(4), [{ ...airport("-SN", { miles }), tempC: 0 }]).current.reported?.what;
    expect([far(12), far(13)]).toEqual(["Light snow", undefined]);
  });
  it("a nearer airport with nothing falling proves nothing", () => {
    expect(heading(dry(), [airport("", { miles: 3, town: "Capital City" }), airport("-SN", { miles: 5 }), airport("SN", { miles: 6 })])).toMatch(/^Light snow at Harrisburg airport, 5 mi away/);
    // The nearest snow is a mountain's, where it's warm here: the next one's rain counts.
    expect(heading(dry(8), [airport("SN", { miles: 3 }), airport("-RA", { miles: 6 })])).toMatch(/^Light rain at/);
  });
  it("keeps what's still to come, and no small chance beside it", () => {
    // Snow is likely from 4 PM on.
    const later = dry(-1, { chance: (i) => (i >= 16 && i < 20 ? 80 : 1), code: (i) => (i >= 16 && i < 20 ? 73 : 2), mm: (i) => (i >= 16 && i < 20 ? 1 : 0) });
    expect(heading(later, [airport("-SN")])).toMatch(/^Light snow at Harrisburg airport, 6 mi away, 12 min ago\. 80% chance of snow today\./);
    const ice = dry(-1, { chance: (i) => (i >= 16 && i < 20 ? 80 : 1), code: (i) => (i >= 16 && i < 20 ? 66 : 2), mm: (i) => (i >= 16 && i < 20 ? 1 : 0) });
    expect(heading(ice, [airport("-SN")])).toMatch(/12 min ago\. .*freezing rain/i);
    // Burlington's page: "20% chance of rain or snow today."
    const small = dry(-1, { chance: (i) => (i === 15 ? 20 : 1), code: (i) => (i === 15 ? 71 : 3) });
    expect(heading(small, [])).toMatch(/chance of/);
    expect(heading(small, [airport("-SN")])).toMatch(/^Light snow at Harrisburg airport, 6 mi away, 12 min ago\.( [-−]?\d+° by .*)?$/);
  });
  it("says it also where the hours to come aren't known", () => {
    const f = dry();
    expect(quietHeading(page({ ...f, timezone: "No/Where" }, [airport("-SN")]), say())).toMatch(/^Light snow at/);
  });
  it("leaves a wet forecast to the word it had", () => {
    const wet = dry(-1, { now: 71, code: () => 71, chance: () => 90, mm: () => 0.4 });
    const p = page(wet, [airport("-SN")]);
    expect(p.current).not.toHaveProperty("reported");
    expect(quietHeading(p, say())).toMatch(/^Light snow now/);
    // Its code is snow, its 15 minutes have none, and the nearest airport neither: another one still counts.
    const none = page(dry(-1, { now: 71, quarters: 0 }), [airport("", { miles: 2 }), airport("-SN", { miles: 9 })]);
    expect(none.current).toMatchObject({ code: 2, falls: false, reported: { what: "Light snow" } });
  });
  it("has no sun as the icon of the hour called Now", () => {
    const icons = (f: Forecast) => withReading(f, NOW).hourly.code.slice(9, 12);
    expect([icons(page(dry(), [airport("-SN")])), icons(dry())]).toEqual([[3, 2, 2], [2, 2, 2]]);
  });
  it("tells of freezing drizzle also under a clear forecast", () => {
    // Anchorage, December 28, 2026, 5:14 AM: freezing drizzle at the air base 1 km away, "Mostly clear. Dry and sunny all day."
    const f = dry(-14, { cloud: 5, now: 1, quarters: 0, code: () => 1 });
    expect(heading(f, [airport("-FZDZ", { miles: 1, town: "Elmendorf", minutes: 20 })])).toMatch(/^Freezing drizzle at Elmendorf airport, 1 mi away, 20 min ago\./);
    expect(page(f, [airport("-FZDZ", { miles: 1 })]).current).toMatchObject({ code: 2, reported: { until: NOW + 63 * 60_000 } });
  });
  it("tells of a Canadian station's freezing rain by its own air, within 10 miles, whatever the forecast's", () => {
    const ice = { what: "Freezing rain", code: 66, name: "Deer Lake Airport", lat: 49.21, lon: -57.39, km: 5, at: NOW - 10 * 60_000, tempC: -0.5 };
    const near = (over: object, temp = 3) => [stationNear({ ...ice, ...over }, NOW, temp)?.what, stationIce({ ...ice, ...over }, PLACE, NOW)?.airport.town, stationWord({ ...ice, ...over }, temp)?.ice];
    expect([near({}), near({ tempC: 0.5 })]).toEqual([["Freezing rain", "Deer Lake", true], ["Freezing rain", "Deer Lake", true]]);
    // Too warm there, no word of its air, or too far off: by the forecast's, but Radar quotes it.
    for (const over of [{ tempC: 0.6 }, { tempC: undefined }, { km: 17 }]) expect([near(over), near(over, 1)[0]]).toEqual([[undefined, "Deer Lake", undefined], "Freezing rain"]);
    expect(stationIce({ ...ice, code: 61 }, PLACE, NOW)).toBeNull();
    expect([56, 57, 66, 67].map((code) => stationIce({ ...ice, code, name: "Halifax Dockyard" }, PLACE, NOW)).map((r) => [r?.falls?.descriptor, r?.falls?.phenomena[0], r?.falls?.intensity, r?.airport.station])).toEqual([["FZ", "DZ", null, "Halifax Dockyard"], ["FZ", "DZ", "heavy", "Halifax Dockyard"], ["FZ", "RA", null, "Halifax Dockyard"], ["FZ", "RA", "heavy", "Halifax Dockyard"]]);
  });
  it("says the same of a Canadian station, and names one that is no airport", () => {
    const station = { what: "Light snow", code: 71, name: "Deer Lake Airport", lat: 49.21, lon: -57.39, km: 4, at: NOW - 14 * 60_000 };
    const said = (over: Partial<typeof station> = {}, lang: "en" | "es" = "en", temp = -1) => quietHeading(both(dry(temp), NOW, null, stationNear({ ...station, ...over }, NOW, temp)), say(lang))?.replace(/\s/g, " ");
    expect(said({}, "es")).toMatch(/^Nieve ligera en el aeropuerto de Deer Lake, a 4 km, hace 14 min\. /);
    expect(said()).toMatch(/^Light snow at Deer Lake airport, 2 mi away, 14 min ago\. /);
    expect(said({ name: "Halifax Dockyard" })).toMatch(/^Light snow at the weather station at Halifax Dockyard, 2 mi away, 14 min ago\. /);
    expect(said({ name: "Toronto Pearson Int'l Airport" })).toMatch(/^Light snow at Toronto Pearson airport/);
    expect(said({ at: NOW - 76 * 60_000 })).toMatch(/^Dry and/);
    expect(said({}, "en", 8)).toMatch(/^Dry and/);
    // Its own forecast stands in, which has that word and no amounts: it's said whose it is.
    const own = { ...dry(-1, { now: 71, mm: () => null as unknown as number }), source: "eccc" } as Forecast;
    expect(quietHeading(both(own, NOW, stationWord(station, -1), stationNear(station, NOW, -1)), say())?.replace(/\s/g, " ")).toMatch(/^Light snow at Deer Lake airport, 2 mi away/);
    // Of an airport over the border and a station the nearer one counts; and its word where the forecast is wet.
    const over = reportedNear([airport("-RA", { miles: 1 })], PLACE, NOW, 1);
    expect(nearer(over, stationNear(station, NOW, 1), NOW)?.what).toBe("Light rain");
    expect(nearer(null, stationNear(station, NOW, 1), NOW)?.what).toBe("Light snow");
    expect(stationWord(station, -1)).toEqual({ code: 71, at: station.at });
    expect(stationWord({ ...station, code: 95, km: 25 }, 20)).toBeNull();
  });
  it("calls only an airport one", () => {
    // Names as the Aviation Weather Center has them.
    const names = {
      "New York/La Guardia Arpt, NY, US": undefined, "Newark Intl, NJ, US": undefined, "Boulder Muni, CO, US": undefined, "McGuire AFB, NJ, US": undefined, "Steamboat Springs/Adams Fld, CO, US": undefined, "Farmingdale/Monmouth Exec, NJ, US": undefined,
      "New York/Central Park, NY, US": "Central Park, New York", "Austin/Camp Mabry, TX, US": "Camp Mabry, Austin", "Wolf Creek Pass, CO, US": "Wolf Creek Pass", "Copper Mtn/Red Cliff, CO, US": "Red Cliff, Copper Mountain", "Mt Washington, NH, US": "Mount Washington",
      // Called after a county or a person: an airport.
      "Aspen/Pitkin Cnty, CO, US": undefined, "Greenwood Cnty, SC, US": undefined, "Bridgeport/Sikorsky Mem, CT, US": undefined, "Hot Springs Mem, AR, US": undefined, "Peru/Grissom ARB, IN, US": undefined,
    };
    expect(Object.fromEntries(Object.keys(names).map((n) => [n, stationOf(n)]))).toEqual(names);
    const at = (station: string) => ({ ...airport("-SN", { miles: 3 }), station });
    expect(heading(dry(), [at("Central Park, New York")])).toMatch(/^Light snow at the weather station at Central Park, New York, 3 mi away, 12 min ago\./);
    expect(heading(dry(), [at("Wolf Creek Pass")], "es")).toMatch(/^Nieve ligera en la estación meteorológica de Wolf Creek Pass, a 5 km, hace 12 min\./);
    expect(heading(dry(), [at("")])).toMatch(/^Light snow at a weather station 3 mi away, 12 min ago\./);
  });
  it("an airport with nothing falling makes the forecast's rain or snow of now a possible one", () => {
    // Reno, December 28, 2026: "Light snow" on the page 36 minutes after the airport said that it had stopped.
    const snows = (over: Parameters<typeof dry>[1] = {}) => dry(-1, { now: 71, code: () => 71, chance: () => 60, mm: () => 0.2, quarters: 0.2, ...over });
    const said = (f: Forecast, airports: AirportNow[], lang: "en" | "es" = "en", now = NOW) => {
      const p = withReported(withAirport(f, now, nowWord(airports, PLACE, now, -1)), f, now, reportedNear(airports, PLACE, now, -1), dryNear(airports, PLACE, now));
      return { text: quietHeading(p, say(lang, now))?.replace(/\s/g, " "), code: p.current.code };
    };
    const none = airport("", { minutes: 36, miles: 3, town: "Reno" });
    expect(said(snows(), [none])).toEqual({ text: expect.stringMatching(/^Light snow possible now\. Nothing was falling at Reno airport, 3 mi away, 36 min ago\./), code: 3 });
    expect(said(snows(), [none], "es").text).toMatch(/^Nieve ligera, quizás ahora\. En el aeropuerto de Reno, a 5 km, no caía nada hace 36 min\./);
    expect(said(snows(), [none]).text).not.toMatch(/snow now/i);
    expect(said(snows(), [{ ...none, station: "Central Park, New York" }]).text).toMatch(/^Light snow possible now\. Nothing was falling at the weather station at Central Park, New York, 3 mi away/);
    // Not when it's old, far or alone in it, nor against thunder and ice, now or to come.
    for (const others of [[airport("", { minutes: 61, miles: 3 })], [airport("", { miles: 20 })], [none, airport("-SN", { miles: 9 })], [airport("", { miles: 3, town: null })], []]) expect(said(snows(), others).text).toMatch(/^(Light s|S)now now/);
    expect(said(snows({ now: 95 }), [none]).text).toMatch(/^Thunderstorms now/);
    expect(said(snows({ now: 66 }), [none]).text).toMatch(/^Freezing rain now/);
    expect(said(snows({ code: (i) => (i >= 14 ? 66 : 71) }), [none]).text).toMatch(/freezing rain/i);
    // An hour later it no longer counts.
    expect(said(snows(), [none], "en", NOW + 25 * 60_000).text).not.toMatch(/possible now/);
  });
  it("hears the airport where the forecast has nothing falling", () => {
    // Providence, December 28, 2026, 7:32 AM: steady rain, the forecast had none, and nobody was asked.
    const f = dry(7, { cloud: 100, now: 3, quarters: 0, code: () => 3 });
    expect(heading(f, [airport("-RA BR", { miles: 2, town: "Providence", minutes: 6 })])).toMatch(/^Light rain at Providence airport, 2 mi away, 6 min ago\./);
  });
  it("an airport at the place with nothing falling isn't overruled by a trace in the forecast", () => {
    // Scranton at 6:32 AM and Portland at 6:33 AM, December 28, 2026: "Light drizzle now" for an amount above zero.
    for (const [now, quarters] of [[51, 0.05], [51, 0.1], [3, 0.2]] as const) {
      const f = dry(4, { cloud: 100, now, quarters, code: () => 51, chance: () => 40, mm: () => 0.1 });
      const p = withReported(withAirport(f, NOW, null), f, NOW, null, dryNear([airport("", { miles: 4, minutes: 20, town: "Scranton" })], PLACE, NOW));
      const text = [quietHeading(p, { ...say(), noDry: true })?.replace(/\s/g, " "), p.current.code].join(" ");
      expect(text).toMatch(/^Light (?:drizzle|rain) possible now\. Nothing was falling at Scranton airport, 4 mi away, 20 min ago\..* 3$/);
      expect(text).not.toMatch(/(?:drizzle|rain) now/i);
    }
  });
  it("tells of thunder without rain, and of freezing rain with thunder where it can freeze", () => {
    const what = (falls: string, temp: number) => reportedNear([airport(falls, { miles: 5 })], PLACE, NOW, temp)?.what;
    expect([what("TS", 20), what("-TSFZRA", -1), what("-TSFZRA", 8), what("-VCTSRA", 20)]).toEqual(["Thunderstorm", "Freezing rain", "Thunderstorm", "Light rain"]);
  });
  it("a station high above the place doesn't speak for it", () => {
    const pass = { ...airport("SN", { miles: 12, town: "Wolf Creek Pass" }), station: "Wolf Creek Pass", elevM: 3570 };
    const said = (elevM: number | undefined, a = pass) => reportedNear([a], { ...PLACE, elevM }, NOW, -5)?.what;
    expect([said(2170), said(3100), said(undefined), said(2170, { ...pass, elevM: undefined as never })]).toEqual([undefined, "Snow", "Snow", "Snow"]);
    expect(dryNear([{ ...airport("", { miles: 12 }), elevM: 3570 }], { ...PLACE, elevM: 2170 }, NOW)).toBeNull();
  });
});
