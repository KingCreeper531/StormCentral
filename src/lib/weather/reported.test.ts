import { describe, expect, it } from "vitest";
import type { Forecast } from "../api/forecast-shape";
import type { AirportNow } from "../aviation/now";
import { dryNear, nearer, nowWord, reportedNear, stationNear, stationWord, withReported, type NowWord, type Reported } from "../aviation/word";
import { translator } from "../i18n/core";
import "../i18n/all";
import { withReading } from "./day-view";
import { mayFall, withNowWord } from "./now-word";
import { hoursHeading, nextRain, quietHeading, rainHeading } from "./sentences";
import { UNIT_PRESETS } from "./units";

/** Harrisburg, December 25, 2026, 9:14 AM: the airport had light snow at 8:56, the page said "Dry and partly sunny for the rest of the day." */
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
    daily: { time: [start, start + 86_400], tMin: [-4, -5], tMax: [2, 1], code: [2, 2], precipProbMax: [3, 3], precipSum: [0, 0] },
  }) as unknown as Forecast;
/** So many miles to the east. */
const airport = (falls: string, { minutes = 18, miles = 6, town = "Harrisburg" as string | null } = {}): AirportNow => ({ id: `K${miles}`, town, lat: PLACE.lat, lon: PLACE.lon + (miles * 1.609) / (111.195 * Math.cos((PLACE.lat * Math.PI) / 180)), at: NOW - minutes * 60_000, falls });
const both = (f: Forecast, now: number, word: NowWord | null, reported: Reported | null) => withReported(withNowWord(f, now, word), f, now, reported);
const page = (f: Forecast, airports: AirportNow[], now = NOW) => both(f, now, nowWord(airports, PLACE, now, f.current.temp), reportedNear(airports, PLACE, now, f.current.temp));
const say = (lang: "en" | "es" = "en", now = NOW) => ({ t: translator(lang), units: lang === "en" ? UNIT_PRESETS.imperial : UNIT_PRESETS.metric, now });
const heading = (f: Forecast, airports: AirportNow[], lang: "en" | "es" = "en") => quietHeading(page(f, airports), say(lang))?.replace(/\s/g, " ");

describe("an airport nearby reports what the forecast doesn't have", () => {
  it("the first sentence says what, where, how far and how old, and nothing says dry", () => {
    expect(heading(dry(), [])).toMatch(/^Dry and /);
    expect(heading(dry(), [airport("-SN BR")])).toBe("Light snow at Harrisburg airport, 6 mi away, 18 min ago. 36° by 3 PM EST.");
    expect(heading(dry(), [airport("-SN", { town: null })])).toMatch(/^Light snow at an airport 6 mi away, 18 min ago\./);
    expect(heading(dry(), [airport("-SN")], "es")).toMatch(/^Nieve ligera en el aeropuerto de Harrisburg, a 10 km, hace 18 min\. /);
    expect(heading(dry(), [airport("-SN", { minutes: 0, miles: 0.2 })])).toMatch(/, 1 mi away, 1 min ago\./);
    for (const f of [dry(), dry(-1, { quarters: 0 }), dry(-1, { now: 0 })]) {
      const p = page(f, [airport("-SN")]);
      const quiet = { ...say(), noDry: true };
      expect([quietHeading(p, say()), hoursHeading(p, quiet), rainHeading(p, quiet)?.title, nextRain(p, quiet)?.line].join(" ")).not.toMatch(/dry|no rain|little chance|sunny|clear/i);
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
    // The report ages while the page stands open.
    expect(quietHeading(page(dry(), [airport("-SN", { minutes: 30 })], NOW + 31 * 60_000), say("en", NOW + 31 * 60_000))).toMatch(/, 61 min ago\./);
    expect(quietHeading(page(dry(), [airport("-SN", { minutes: 30 })]), say("en", NOW))).toMatch(/, 30 min ago\./);
    expect(quietHeading(both(dry(), NOW + 46 * 60_000, null, reportedNear([airport("-SN", { minutes: 30 })], PLACE, NOW, -1)), say("en", NOW + 46 * 60_000))).toMatch(/^Dry and/);
  });
  it("a nearer airport with nothing falling proves nothing", () => {
    expect(heading(dry(), [airport("", { miles: 3, town: "Capital City" }), airport("-SN", { miles: 9 }), airport("SN", { miles: 15 })])).toMatch(/^Light snow at Harrisburg airport, 9 mi away/);
    // The nearest snow is a mountain's, where it's warm here: the next one's rain counts.
    expect(heading(dry(8), [airport("SN", { miles: 5 }), airport("-RA", { miles: 9 })])).toMatch(/^Light rain at/);
  });
  it("keeps what's still to come with its time, and no small chance beside it", () => {
    // Snow is likely from 4 PM on.
    const later = dry(-1, { chance: (i) => (i >= 16 && i < 20 ? 80 : 1), code: (i) => (i >= 16 && i < 20 ? 73 : 2), mm: (i) => (i >= 16 && i < 20 ? 1 : 0) });
    expect(heading(later, [airport("-SN")])).toMatch(/^Light snow at Harrisburg airport, 6 mi away, 18 min ago\. .*snow from about 4 PM/);
    const ice = dry(-1, { chance: (i) => (i >= 16 && i < 20 ? 80 : 1), code: (i) => (i >= 16 && i < 20 ? 66 : 2), mm: (i) => (i >= 16 && i < 20 ? 1 : 0) });
    expect(heading(ice, [airport("-SN")])).toMatch(/18 min ago\. .*freezing rain/i);
    // Burlington's page: "20% chance of rain or snow today."
    const small = dry(-1, { chance: (i) => (i === 15 ? 20 : 1), code: (i) => (i === 15 ? 71 : 3) });
    expect(heading(small, [])).toMatch(/chance of/);
    expect(heading(small, [airport("-SN")])).toMatch(/^Light snow at Harrisburg airport, 6 mi away, 18 min ago\.( [-−]?\d+° by .*)?$/);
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
  it("asks only under a sky that has clouds for it", () => {
    expect([0, 10, 50, 100].map((cloud) => mayFall(dry(-1, { cloud }), NOW))).toEqual([false, false, true, true]);
    expect(mayFall({ ...dry(), current: { ...dry().current, cloud: null } }, NOW)).toBe(true);
  });
  it("says the same of a Canadian station, and names one that is no airport", () => {
    const station = { what: "Light snow", code: 71, name: "Deer Lake Airport", km: 4, at: NOW - 14 * 60_000 };
    const said = (over: Partial<typeof station> = {}, lang: "en" | "es" = "en", temp = -1) => quietHeading(both(dry(temp), NOW, null, stationNear({ ...station, ...over }, NOW, temp)), say(lang))?.replace(/\s/g, " ");
    expect(said({}, "es")).toMatch(/^Nieve ligera en el aeropuerto de Deer Lake, a 4 km, hace 14 min\. /);
    expect(said()).toMatch(/^Light snow at Deer Lake airport, 2 mi away, 14 min ago\. /);
    expect(said({ name: "Halifax Dockyard" })).toMatch(/^Light snow at Halifax Dockyard, 2 mi away, 14 min ago\. /);
    expect(said({ name: "Toronto Pearson Int'l Airport" })).toMatch(/^Light snow at Toronto Pearson airport/);
    expect(said({ at: NOW - 76 * 60_000 })).toMatch(/^Dry and/);
    expect(said({}, "en", 8)).toMatch(/^Dry and/);
    // Its own forecast stands in, which has that word and no amounts: it's said whose it is.
    const own = { ...dry(-1, { now: 71, mm: () => null as unknown as number }), source: "eccc" } as Forecast;
    expect(quietHeading(both(own, NOW, stationWord(station), stationNear(station, NOW, -1)), say())?.replace(/\s/g, " ")).toMatch(/^Light snow at Deer Lake airport, 2 mi away/);
    // Of an airport over the border and a station the nearer one counts; and its word where the forecast is wet.
    const over = reportedNear([airport("-RA", { miles: 1 })], PLACE, NOW, 1);
    expect(nearer(over, stationNear(station, NOW, 1))?.what).toBe("Light rain");
    expect(nearer(null, stationNear(station, NOW, 1))?.what).toBe("Light snow");
    expect(stationWord(station)).toEqual({ code: 71, at: station.at });
    expect(stationWord({ ...station, code: 95, km: 25 })).toBeNull();
  });
  it("an airport with nothing falling makes the forecast's rain or snow of now a possible one", () => {
    // Reno, December 28, 2026: "Light snow" on the page 36 minutes after the airport said that it had stopped.
    const snows = (over: Parameters<typeof dry>[1] = {}) => dry(-1, { now: 71, code: () => 71, chance: () => 60, mm: () => 0.2, quarters: 0.2, ...over });
    const said = (f: Forecast, airports: AirportNow[], lang: "en" | "es" = "en", now = NOW) => {
      const p = withReported(withNowWord(f, now, nowWord(airports, PLACE, now, -1)), f, now, reportedNear(airports, PLACE, now, -1), dryNear(airports, PLACE, now));
      return { text: quietHeading(p, say(lang, now))?.replace(/\s/g, " "), code: p.current.code };
    };
    const none = airport("", { minutes: 36, miles: 3, town: "Reno" });
    expect(said(snows(), [none])).toEqual({ text: expect.stringMatching(/^Light snow possible now\. Nothing was falling at Reno airport, 3 mi away, 36 min ago\./), code: 3 });
    expect(said(snows(), [none], "es").text).toMatch(/^Nieve ligera posible ahora\. En el aeropuerto de Reno, a 5 km, no caía nada hace 36 min\./);
    expect(said(snows(), [none]).text).not.toMatch(/snow now/i);
    // Not when it's old, far or alone in it, nor against thunder and ice, now or to come.
    for (const others of [[airport("", { minutes: 61, miles: 3 })], [airport("", { miles: 20 })], [none, airport("-SN", { miles: 9 })], [airport("", { miles: 3, town: null })], []]) expect(said(snows(), others).text).toMatch(/^(Light s|S)now now/);
    expect(said(snows({ now: 95 }), [none]).text).toMatch(/^Thunderstorms now/);
    expect(said(snows({ now: 66 }), [none]).text).toMatch(/^Freezing rain now/);
    expect(said(snows({ code: (i) => (i >= 14 ? 66 : 71) }), [none]).text).toMatch(/freezing rain/i);
    // An hour later it no longer counts.
    expect(said(snows(), [none], "en", NOW + 25 * 60_000).text).not.toMatch(/possible now/);
  });
});
