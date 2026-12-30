import { describe, expect, it } from "vitest";
import type { Forecast } from "../api/forecast-shape";
import { translator } from "../i18n/core";
import "../i18n/all";
import { UNIT_PRESETS } from "../weather/units";
import { heatNear, levelNear, withHeat } from "./heat";
import type { AirportNow } from "./now";

/** Burlington, December 28, 2026, 2:33 PM: 39 °F on the page, 33 °F and light snow at the airport 3 miles away. */
const NOW = Date.parse("2026-12-28T19:33:00Z");
const [MIN, HOUR] = [60_000, 3_600_000];
const PLACE = { lat: 44.48, lon: -73.21, elevM: 101 };
const start = Date.parse("2026-12-28T05:00:00Z") / 1000;
const n = Array.from({ length: 48 }, (_, i) => i);
const forecast = ({ temp = 3.9, mixed = true, hourly = n.map((): number => temp) } = {}) =>
  ({
    ...PLACE, ...(mixed && { mixed }), timezone: "America/New_York", utcOffsetSeconds: -18_000,
    current: { time: NOW / 1000 - 300, temp, feelsLike: temp - 3, rh: 70 },
    hourly: { time: n.map((i) => start + i * 3600), temp: hourly, feelsLike: hourly.map((v) => v - 3), dewPoint: hourly.map((v) => v - 1), code: n.map(() => 3) },
    daily: { time: [start, start + 86_400], tMin: [2.8, 1], tMax: [4.4, 3] },
  }) as unknown as Forecast;
const airport = (over: Partial<AirportNow> = {}, miles = 3): AirportNow => ({ id: "KBTV", town: "Burlington", lat: PLACE.lat, lon: PLACE.lon + (miles * 1.609) / 79.3, at: NOW - 39 * MIN, falls: "-SN BR", tempC: 0.6, elevM: 101, ...over });
const page = (f: Forecast, a: AirportNow[], now = NOW, place: { lat: number; lon: number; elevM?: number } = PLACE) => withHeat(f, now, heatNear(a, place, NOW));
const temp = (...x: Parameters<typeof page>) => Math.round(page(...x).current.temp! * 10) / 10;

describe("the big number while rain or snow falls at an airport nearby", () => {
  it("is the airport's, and the forecast's where nothing falls there or it's too far", () => {
    expect(temp(forecast(), [airport()])).toBe(0.6);
    expect(temp(forecast(), [airport({ falls: "RA", tempC: 8 })])).toBe(8);
    for (const a of [airport({ falls: "" }), airport({ falls: "TS" }), airport({}, 13), airport({ at: NOW - 76 * MIN }), airport({ tempC: undefined })]) expect(temp(forecast(), [a])).toBe(3.9);
    // The nearest one that can tell, not the one behind it.
    expect(temp(forecast(), [airport({ falls: "", tempC: 3 }), airport({ id: "KPBG" }, 6)])).toBe(3.9);
    // Only the mix was counted, and 9 °C apart is a broken thermometer.
    expect([temp(forecast({ mixed: false }), [airport()]), temp(forecast({ temp: 9.7 }), [airport()])]).toEqual([3.9, 9.7]);
  });
  it("goes by the place's height, and by what the forecast has become since the report", () => {
    expect(temp(forecast(), [airport({ elevM: 301 })])).toBe(1.9);
    // One degree warmer an hour by the forecast: at 1:54 PM it had 13.9, now 14.55.
    const f = forecast({ temp: 14.55, hourly: n.map((i) => i) });
    expect(temp(f, [airport({ tempC: 12.9 })])).toBe(13.6);
  });
  it("doesn't jump back when the rain stops, but fades", () => {
    const after = (hours: number) => temp(forecast(), [airport({ at: NOW - 5 * MIN, falls: "", wetAt: NOW - hours * HOUR })]);
    expect([1, 2, 4, 5, 6].map(after)).toEqual([0.6, 0.6, 2.3, 3.1, 3.9]);
  });
  it("takes the next hours, what it feels like and the day's low with it, less and less", () => {
    const [f, was] = [page(forecast(), [airport()]), forecast()];
    const at = (h: number) => Math.round((was.hourly.temp[14 + h]! - f.hourly.temp[14 + h]!) * 100) / 100;
    // 2 PM has begun; 3 PM, 4 PM, 5 PM, 8 PM and midnight.
    expect([0, 1, 2, 3, 6, 10].map(at)).toEqual([0, 2.71, 1.83, 1.5, 1.05, 0]);
    expect(f.current.feelsLike).toBeCloseTo(-2.4);
    expect(f.hourly.temp[15]! - f.hourly.feelsLike[15]!).toBeCloseTo(3);
    expect(f.hourly.temp.every((v, i) => f.hourly.dewPoint[i]! <= v!)).toBe(true);
    expect(f.daily.tMin).toEqual([expect.closeTo(0.6), 1]);
    expect(f.daily.tMax).toEqual([4.4, 3]);
    expect(page(forecast(), [airport({ falls: "RA", tempC: 8 })]).daily.tMax).toEqual([expect.closeTo(8), 3]);
    // Colder air of the same dampness is more humid.
    expect(f.current.rh).toBeGreaterThan(80);
  });
  it("isn't moved past the line its word can't follow, now and in the hours after", () => {
    const beside = (was: number, code: number, tempC: number, elevM = 101, falls = true) => {
      const f = forecast({ temp: was });
      const g = { ...f, current: { ...f.current, code, falls }, hourly: { ...f.hourly, code: n.map(() => code) } } as Forecast;
      const p = page(g, [airport({ tempC, falls: "RA", elevM: 101 })], NOW, { ...PLACE, elevM });
      return [p.current.temp!, p.hourly.temp[15]!, p.current.feelsLike! - p.current.temp!].map((x) => Math.round(x * 10) / 10);
    };
    // Snow by the forecast at 31 and 34 °F, the airport 43 and 41: up to 37. Light snow at 30, the airport 38.
    expect([beside(-0.6, 73, 6), beside(1.1, 73, 5), beside(-1.1, 71, 3.5)]).toEqual([[3, 3, -3], [3, 3, -3], [3, 2.7, -3]]);
    // Light rain at 36 °F, the airport 30: no colder than 33.
    expect(beside(2.2, 61, -1)).toEqual([0.6, 0.6, -3]);
    // Hills above a valley's airport.
    for (const elevM of [301, 401, 500]) expect(beside(2.2, 61, 1, elevM)[0], `${elevM}`).toBe(0.6);
    // Freezing rain no warmer than 33.
    expect(beside(-0.5, 66, 4)[0]).toBe(0.6);
    // Past the line by the forecast itself: no further, but back.
    expect([beside(0, 61, -2)[0], beside(0, 61, 3)[0], beside(3.6, 71, 5)[0], beside(3.6, 71, 1)[0]]).toEqual([0, 3, 3.6, 1]);
    // Nothing to hold it to where nothing falls, or beside thunder.
    expect([beside(2.2, 61, -1, 101, false)[0], beside(2.2, 95, -1)[0]]).toEqual([-1, -1]);
  });
  it("holds the last hour of rain too, whose heat is read at its end, and freezing rain while the 15 minutes have nothing", () => {
    const f = forecast({ temp: 2.2 });
    const ends = { ...f, current: { ...f.current, code: 66, falls: true }, hourly: { ...f.hourly, code: n.map((i) => (i <= 16 ? 61 : 3)) } } as Forecast;
    const hours = page(ends, [airport({ tempC: -4, falls: "-FZRA" })]).hourly.temp;
    // Rain up to 4 PM; then nothing holds it.
    expect([hours[15]! > 0.56, hours[16]! > 0.56, hours[17]! < 0.56]).toEqual([true, true, true]);
    const ice = forecast({ temp: 0 });
    for (const a of [{ falls: "RA" }, { falls: "", wetAt: NOW - HOUR }]) expect(temp({ ...ice, current: { ...ice.current, code: 66, falls: undefined } } as Forecast, [airport({ tempC: 6, ...a })])).toBe(0.6);
  });
  it("says what the airport has where the number is held", () => {
    const f = forecast({ temp: 2.2 });
    const rain = { ...f, current: { ...f.current, code: 61, falls: true }, hourly: { ...f.hourly, code: n.map(() => 61) } } as Forecast;
    const said = (over: Partial<AirportNow>, lang: "en" | "es" = "en") => page(rain, [airport({ tempC: -1.1, falls: "-RA", ...over })]).current.heat?.({ t: translator(lang), units: UNIT_PRESETS.imperial }).replace(/\s/g, " ");
    expect([said({}), said({}, "es")]).toEqual(["30° at Burlington airport, 3 mi away.", "30° en el aeropuerto de Burlington, a 3 mi."]);
    expect(said({ station: "Central Park, New York" })).toBe("30° at the weather station at Central Park, New York, 3 mi away.");
    expect(said({ town: null })).toBe("30° at a weather station 3 mi away.");
    expect(said({ tempC: 1.5 })).toMatch(/^Temperature by/);
  });
  it("only tells of the airport's freezing air where the forecast isn't NOAA's mix, as in Toronto: 36° / Freezing rain beside 28 there", () => {
    const f = forecast({ temp: 2.2, mixed: false });
    const beside = (code: number, over: Partial<AirportNow> = {}, was = f) => page({ ...was, current: { ...was.current, code, falls: true } } as Forecast, [airport({ town: "Toronto", tempC: -2.2, falls: "-FZRA", ...over })]);
    const said = (g: Forecast, lang: "en" | "es" = "en") => g.current.heat?.({ t: translator(lang), units: UNIT_PRESETS.imperial }).replace(/\s/g, " ");
    const g = beside(66);
    expect([said(g), said(g, "es")]).toEqual(["28° at Toronto airport, 3 mi away. Cold enough for ice on the roads.", "28° en el aeropuerto de Toronto, a 3 mi. Hace suficiente frío para que haya hielo en las carreteras."]);
    expect([g.current.temp, g.hourly, g.daily]).toEqual([2.2, f.hourly, f.daily]);
    // Another word, an airport that isn't freezing either, a number that sounds like ice already, an old report.
    for (const h of [beside(61), beside(66, { tempC: 1.5 }), beside(66, {}, forecast({ temp: 0, mixed: false })), beside(66, { at: NOW - 76 * MIN })]) expect(said(h)).toBeUndefined();
  });
  it("says whose it is", () => {
    const said = (a: AirportNow, lang: "en" | "es" = "en") => page(forecast(), [a]).current.heat?.({ t: translator(lang), units: lang === "en" ? UNIT_PRESETS.imperial : UNIT_PRESETS.metric }).replace(/\s/g, " ");
    expect(said(airport())).toBe("Temperature by Burlington airport, 3 mi away.");
    expect(said(airport(), "es")).toBe("Temperatura según el aeropuerto de Burlington, a 5 km.");
    expect(said(airport({ station: "Central Park, New York" }))).toBe("Temperature by the weather station at Central Park, New York, 3 mi away.");
    expect(said(airport({ town: null }))).toBe("Temperature by a weather station 3 mi away.");
    expect(said(airport({ falls: "" }))).toBeUndefined();
  });
});

describe("the hours after an airport's snow, where the forecast has rain", () => {
  /** 2:33 PM: the codes of the hours that end at 3, 4, 5, 6 and 7 PM. */
  const codes = (tempC: number, { word = 71, code = 61, was = 3.9, falls = "-SN", at = NOW - 9 * MIN, miles = 3 } = {}) => {
    const f = forecast({ temp: was });
    const g = { ...f, current: { ...f.current, code: word, falls: true }, hourly: { ...f.hourly, code: n.map(() => code) } } as Forecast;
    return page(g, [airport({ tempC, falls, at }, miles)]).hourly.code.slice(15, 20);
  };
  it("are snow as long as what's left of its cold is 34 °F or less, three hours at most", () => {
    // 3.9 °C by the forecast: at -0.5 °C there it is 0.7 after half an hour and 1.4 an hour later.
    expect(codes(-0.5)).toEqual([71, 61, 61, 61, 61]);
    expect(codes(0.5, { was: 1.3 })).toEqual([71, 71, 71, 61, 61]);
    expect(codes(-6, { was: 1.3 })).toEqual([71, 71, 71, 61, 61]);
    expect(codes(3)).toEqual([61, 61, 61, 61, 61]);
    expect(codes(0.5, { was: 1.3, code: 65 }).slice(0, 4)).toEqual([75, 75, 75, 65]);
    // After "rain or wet snow" too.
    expect(codes(0.5, { was: 1.3, word: 69 })[0]).toBe(71);
  });
  it("keep thunder, ice and dry hours, and need the snow to be that airport's", () => {
    for (const code of [95, 66, 3]) expect(codes(0.5, { was: 1.3, code })[0]).toBe(code);
    expect(codes(0.5, { was: 1.3, falls: "-RA" })[0]).toBe(61);
    expect(codes(0.5, { was: 1.3, word: 61 })[0]).toBe(61);
    expect(codes(0.5, { was: 1.3, miles: 13 })[0]).toBe(61);
  });
});

describe("the big number while the National Weather Service's forecast stands in", () => {
  const stands = (over: object = {}, hourly: object = {}) => {
    const f = forecast({ temp: 10, mixed: false });
    return { ...f, source: "nws", elevation: 101, current: { ...f.current, code: 3, ...over }, hourly: { ...f.hourly, ...hourly } } as Forecast;
  };
  const dry = (over: Partial<AirportNow> = {}, miles = 3) => airport({ falls: "", tempC: 7, ...over }, miles);
  const near = (f: Forecast, list: AirportNow[], now = NOW) => withHeat(f, now, heatNear(list, PLACE, NOW), levelNear(list, PLACE, NOW));

  it("is half the grid's and half the airport's, with what it feels like, the dampness and the day's low", () => {
    const [was, f] = [stands(), near(stands(), [dry()])];
    expect(f.current.temp).toBe(8.5);
    expect(f.current.feelsLike).toBe(5.5);
    expect(f.current.rh).toBeGreaterThan(70);
    expect(near(stands(), [dry({ tempC: 14 })]).current.temp).toBe(12);
    expect(near(stands({ temp: 3 }), [dry({ tempC: 2 })]).daily.tMin).toEqual([2.5, 1]);
    // The hours after are the forecast's own.
    expect(f.hourly).toEqual(was.hourly);
    // As near as next door, and a report of 75 minutes; its thermometer as it is, whatever the height.
    for (const a of [dry({}, 0.5), dry({ at: NOW - 75 * MIN }), dry({ elevM: 250 }), dry({ wetAt: NOW - HOUR })]) expect(near(stands(), [a]).current.temp).toBe(8.5);
  });
  it("stays the grid's where that wasn't counted", () => {
    for (const a of [dry({}, 13), dry({ at: NOW - 76 * MIN }), dry({ elevM: 251 }), dry({ elevM: undefined }), dry({ tempC: undefined }), dry({ falls: "-RA" }), dry({ falls: "-SN" }), dry({ tempC: 1.9 })]) expect(near(stands(), [a]).current.temp).toBe(10);
    // Rain here: by its word, in this hour, or told of near by. And a forecast kept from this morning.
    const reported = { what: "Light rain" };
    for (const f of [stands({ code: 61 }), stands({ falls: true }), stands({ reported }), stands({}, { code: n.map(() => 61) }), stands({ time: NOW / 1000 - 3700 })]) expect(near(f, [dry()])).toBe(f);
    // An airport up on a hill doesn't hide the one behind it, and a report grows too old while the page is open.
    expect(near(stands(), [dry({ elevM: 400, tempC: 2 }), dry({ id: "KPBG" }, 6)]).current.temp).toBe(8.5);
    expect(near(stands(), [dry()], NOW + 37 * MIN).current.temp).toBe(10);
  });
  it("is for that forecast alone: no other source, and not the mix that comes after it", () => {
    for (const source of ["own", "eccc", "google", undefined]) {
      const f = { ...stands(), source } as Forecast;
      expect(near(f, [dry()])).toBe(f);
      expect(withHeat({ ...f, mixed: true }, NOW, heatNear([dry()], PLACE, NOW), levelNear([dry()], PLACE, NOW)).current.temp).toBe(10);
    }
  });
  it("still tells of ice where freezing rain falls and the airport is colder", () => {
    // Also from an airport higher up than the dry weather was counted with, before a dry one that isn't.
    for (const list of [[dry({ falls: "FZRA", tempC: -1 })], [dry({ falls: "FZRA", tempC: -1, elevM: 400 }), dry({ id: "KPBG" }, 6)]]) {
      const f = near(stands({ code: 66, temp: 2, falls: true }), list);
      expect([f.current.temp, f.current.heat!({ t: translator("en"), units: UNIT_PRESETS.imperial })]).toEqual([2, expect.stringMatching(/Cold enough for ice on the roads\.$/)]);
    }
  });
  it("says what it's made of, in both languages", () => {
    const said = (a: AirportNow, lang: "en" | "es" = "en") => near(stands(), [a]).current.heat!({ t: translator(lang), units: UNIT_PRESETS.imperial }).replace(/\u00a0/g, " ");
    expect(said(dry())).toBe("Temperature: halfway between the forecast and Burlington airport, 3 mi away.");
    expect(said(dry({ station: "Central Park, New York" }))).toBe("Temperature: halfway between the forecast and the weather station at Central Park, New York, 3 mi away.");
    expect(said(dry({ town: null }))).toBe("Temperature: halfway between the forecast and a weather station 3 mi away.");
    expect(said(dry(), "es")).toBe("Temperatura: a medio camino entre el pronóstico y el aeropuerto de Burlington, a 3 mi.");
  });
});
