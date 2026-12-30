import { describe, expect, it } from "vitest";
import cases from "../../../android/app/src/test/resources/warm-snow.json";
import type { Forecast } from "../api/forecast-shape";
import { withDayChances } from "../day-chance";
import { addWords, translator } from "../i18n/core";
import { ES, fillEs } from "../i18n/es";
import { type Blend, mixUs } from "../us-mix";
import { hourDetail } from "./forecast-detail";
import { quietHeading, rainAndTonight, rainHeading } from "./sentences";
import { UNIT_PRESETS } from "./units";
import { RAIN_FROM, RAIN_FROM_ELSEWHERE, snowAt, withoutWarmSnow } from "./warm-snow";

addWords("es", ES, fillEs);

const HOUR = 3600;
const start = Date.parse("2026-12-28T08:00:00Z") / 1000; // midnight in San Francisco
const now = start + 9.4 * HOUR;
const n = Array.from({ length: 96 }, (_, i) => i);
/** `code` falls from 9 AM to 3 PM at `temp` °C. */
const forecast = (temp: number, code = 73, o: Partial<Forecast> = {}, place = { lat: 37.78, lon: -122.42 }) => {
  const falls = (i: number) => i >= 9 && i <= 15;
  return {
    ...place, elevation: 31, timezone: "America/Los_Angeles", utcOffsetSeconds: -28_800, fetchedAt: now * 1000, us: place.lon < -60,
    current: { time: now, temp, feelsLike: temp, rh: 95, code, precip: 2.4, cloud: 100, isDay: 1, windSpeed: 3, windDir: 180, windGust: 5 },
    hourly: {
      time: n.map((i) => start + i * HOUR), temp: n.map(() => temp), feelsLike: n.map(() => temp), dewPoint: n.map(() => temp - 1), rh: n.map(() => 95), code: n.map((i) => (falls(i) ? code : 3)), precip: n.map((i) => (falls(i) ? 4 : 0)),
      precipProb: n.map((i) => (falls(i) ? 87 : 3)), snowfall: n.map((i) => (falls(i) ? 1.2 : 0)), cloud: n.map(() => 100), isDay: n.map(() => 1), wind10: n.map(() => 3), gust10: n.map(() => 5), wind80: n.map(() => 5), wind120: n.map(() => 5), wind180: n.map(() => 5), dir10: n.map(() => 180),
    },
    daily: { time: [0, 1, 2, 3].map((k) => start + k * 24 * HOUR), code: [code, 3, 3, 3], tMax: n.slice(0, 4).map(() => temp), tMin: n.slice(0, 4).map(() => temp), precipSum: [28, 0, 0, 0], precipProbMax: [87, 3, 3, 3], windMax: [3, 3, 3, 3], gustMax: [5, 5, 5, 5], uvMax: [1, 1, 1, 1], sunrise: [], sunset: [] },
    minutely15: { time: n.slice(0, 16).map((i) => start + (9.25 + i / 4) * HOUR), precip: n.slice(0, 16).map(() => 1) },
    ...o,
  } as unknown as Forecast;
};
const words = (f: Forecast) => [f.current.code, f.hourly.code[11], f.daily.code[0], f.hourly.snowfall[11]];

describe("a forecast's snow where it's too warm for it", () => {
  it("is rain from the limits on, by the same cases as Android", () => {
    const from = { here: RAIN_FROM, elsewhere: RAIN_FROM_ELSEWHERE, blend: Infinity } as Record<string, number>;
    for (const c of cases) expect(snowAt(c.code, c.cold, from[c.where]!), JSON.stringify(c)).toBe(c.is);
  });

  it("San Francisco, 51 °F: rain in the symbol, the hours, the day and the sentences, and no inches of snow", () => {
    const f = withDayChances(forecast(10.3), null, now * 1000);
    expect(words(f)).toEqual([63, 63, 63, 0]);
    const say = { t: translator("en"), units: UNIT_PRESETS.imperial, now: now * 1000 };
    expect(quietHeading(f, say)).toMatch(/^Rain now/);
    expect([quietHeading(f, say), ...hourDetail(f, 11, say).lines].join(" ")).not.toMatch(/snow/i);
    // Once more changes nothing, and what was right is the very same.
    expect(words(withDayChances(f, null, now * 1000))).toEqual(words(f));
    const cold = forecast(1.4);
    expect(withoutWarmSnow(cold, true)).toMatchObject(cold);
    expect(words(withDayChances(cold, null, now * 1000))).toEqual([73, 73, 73, 1.2]);
  });

  it("heavy wet snow just above freezing stays, freezing rain and thunder at any heat, and other countries' snow up to 5 °C", () => {
    expect(words(withDayChances(forecast(2.9, 75), null, now * 1000))).toEqual([75, 75, 75, 1.2]);
    for (const code of [66, 95, 96]) expect(words(withDayChances(forecast(10.3, code), null, now * 1000)).slice(0, 3), String(code)).toEqual([code, code, code]);
    const munich = { lat: 48.1, lon: 11.6 };
    expect(words(withDayChances(forecast(4, 73, {}, munich), null, now * 1000))).toEqual([73, 73, 73, 1.2]);
    expect(words(withDayChances(forecast(5, 73, {}, munich), null, now * 1000))).toEqual([63, 63, 63, 0]);
    // Another model wasn't counted here either.
    expect(words(withDayChances(forecast(4), "ecmwf_ifs025", now * 1000))[1]).toBe(73);
  });

  it("goes by the colder end of the hour, and the day keeps the snow that some of its hours have", () => {
    const f = forecast(6);
    f.hourly.temp = f.hourly.temp.map((v, i) => (i <= 11 ? 2 : v));
    const cured = withDayChances(f, null, now * 1000);
    expect(cured.hourly.code.slice(10, 15)).toEqual([73, 73, 73, 63, 63]);
    expect(withoutWarmSnow(f, true).daily.code[0]).toBe(73);
  });

  it("cooling through 3 °C, and just below it: the first sentence never hides the snow of the hours", () => {
    const say = (lang: "en" | "es") => ({ t: translator(lang), units: UNIT_PRESETS.imperial, now: now * 1000 });
    const cooling = forecast(3.4);
    cooling.hourly.temp = cooling.hourly.temp.map((_, i) => Math.max(-2, 3.4 - 0.8 * Math.max(0, i - 9)));
    cooling.current.temp = 3.2;
    const steady = forecast(2.9);
    steady.current.temp = 3;
    for (const f of [cooling, steady]) {
      const cured = withDayChances(f, null, now * 1000);
      expect(cured.current.code).toBe(73);
      expect(quietHeading(cured, say("en"))).toMatch(/^Snow now, over by 3\sPM/);
      expect(quietHeading(cured, say("es"))).toMatch(/^Nieve ahora/);
    }
    // A report of now that's hours old isn't in the hour we're in.
    const old = { ...steady, current: { ...steady.current, time: start - 7 * HOUR } } as Forecast;
    expect(withoutWarmSnow(old, true).current.code).toBe(63);
    // Rain now in an hour of snow, from wherever: the snow has its time.
    const rain = { ...forecast(1), current: { ...forecast(1).current, code: 63 } } as Forecast;
    expect(quietHeading(rain, say("en"))).toMatch(/^Rain now, snow from 10\sAM/);
    expect(quietHeading(rain, say("es"))).toMatch(/^Lluvia ahora, nieve (desde|a partir de) las 10/);
    // Snow now and rain later, as before.
    const snow = { ...forecast(5, 63), current: { ...forecast(5, 63).current, code: 73 } } as Forecast;
    expect(quietHeading(snow, say("en"))).toMatch(/^Snow now/);
  });

  it("dry now: rain that starts in one to three hours and turns to snow has both, in their order", () => {
    // It starts at 10, 11 and noon at 4 °C, 1 °C colder each hour, up to 11 PM.
    for (const ahead of [1, 2, 3]) {
      const first = 9 + ahead;
      const falls = (i: number) => i > first && i <= 23;
      const f = forecast(4);
      const put = <T,>(wet: T, dry: T) => n.map((i) => (falls(i) ? wet : dry));
      f.hourly = { ...f.hourly, temp: n.map((i) => Math.max(-5, 4 - Math.max(0, i - first))), code: put(71, 3), precip: put(1, 0), precipProb: put(87, 3), snowfall: put(0.7, 0) };
      f.current = { ...f.current, temp: 4, code: 3, precip: 0 };
      f.minutely15!.precip = f.minutely15!.time.map((s) => (s > start + first * HOUR ? 0.25 : 0));
      const cured = withDayChances(f, null, now * 1000);
      const [en, es] = (["en", "es"] as const).map((lang) => quietHeading(cured, { t: translator(lang), units: UNIT_PRESETS.imperial, now: now * 1000 })!.replace(/\s/g, " "));
      expect(en).toMatch(["", /^Rain from about 10 AM PST, snow from 11 AM PST\./, /^Rain from about 11 AM PST, snow from noon PST\./, /^Rain from about noon PST, snow from 1 PM PST\./][ahead] as RegExp);
      expect(es).toMatch(/^Lluvia .*, nieve desde /);
    }
  });

  it("the box beside \"rain now, snow from 11 AM\" doesn't say rain for hours of snow", () => {
    const f = { ...forecast(2), current: { ...forecast(2).current, code: 61, precip: 1 } } as Forecast;
    const say = { t: translator("en"), units: UNIT_PRESETS.imperial, now: now * 1000 };
    expect(quietHeading(f, say)).toMatch(/^Light rain now, snow from/);
    expect(rainHeading(f, say)!.title).toMatch(/^(Light rain or snow|Rain or snow) until/);
    // Rain up to 10, an hour's pause, and snow up to noon.
    const pause = { ...f, hourly: { ...f.hourly, temp: n.map((i) => (i < 11 ? 4 : 1)), code: n.map((i) => (i === 10 ? 61 : i === 12 ? 71 : 3)), precip: n.map((i) => (i === 10 || i === 12 ? 2 : 0)), precipProb: n.map((i) => (i === 10 || i === 12 ? 87 : 3)), snowfall: n.map((i) => (i === 12 ? 1 : 0)) }, minutely15: { time: f.minutely15!.time, precip: f.minutely15!.time.map((s) => (s <= start + 10 * HOUR || (s > start + 11 * HOUR && s <= start + 12 * HOUR) ? 0.5 : 0)) } } as Forecast;
    expect(rainAndTonight(pause, say)).toMatch(/^Rain or snow over by noon/);
  });

  it("a report that nothing falls keeps the turn to snow, and snow after a warm spell isn't over", () => {
    const say = (lang: "en" | "es") => ({ t: translator(lang), units: UNIT_PRESETS.imperial, now: now * 1000 });
    const read = (f: Forecast, lang: "en" | "es" = "en") => quietHeading(f, say(lang))!.replace(/\s/g, " ");
    const there = "Rain possible now. Nothing was falling at Kansas City airport, 2 mi away, 9 min ago.";
    const rain = forecast(1);
    rain.hourly.code[10] = 61;
    rain.current = { ...rain.current, code: 3, falls: false, reported: { named: now * 1000 + 1, what: "", instead: 61, say: () => there } } as unknown as Forecast["current"];
    expect(read(rain)).toBe(`${there} Snow from 10 AM PST.`);
    expect(read(rain, "es")).toMatch(/ Nieve desde las 10/);
    // Snow at 10, rain from 11 to 1 PM, snow again for two hours; and for one.
    const spell = forecast(1);
    const codes = (...list: number[]) => read({ ...spell, hourly: { ...spell.hourly, code: n.map((i) => (i >= 10 && i <= 15 ? list[i - 10]! : 3)) } } as Forecast);
    expect(codes(71, 61, 61, 71, 71, 71)).toMatch(/^Snow now, over by 3 PM PST\./);
    // One hour of it again, fewer hours than of rain, and rain at the end: the rain is named.
    for (const list of [[71, 61, 61, 61, 61, 71], [71, 61, 61, 61, 71, 71], [71, 61, 71, 71, 71, 61]]) expect(codes(...list)).toMatch(/^Snow now, rain from 10 AM PST\./);
    // Snow now in an hour of rain, with rain after it: "over by" would be the rain's.
    expect(codes(61, 61, 61, 61, 61, 61)).toMatch(/^Snow now\./);
    // Rain is in the word itself: then the end is its end too.
    for (const code of [68, 69]) {
      const both = { ...spell, current: { ...spell.current, code, falls: true }, hourly: { ...spell.hourly, code: n.map((i) => (i >= 10 && i <= 15 ? 61 : 3)) } } as Forecast;
      expect(read(both)).toMatch(/^Rain (and|or wet) snow now, over by 3 PM PST\./);
    }
  });

  it("a word in doubt names the turn however little falls, by what it says itself, and after a pause", () => {
    const reports = {
      airport: (what: string) => `${what} possible now. Nothing was falling at Kansas City airport, 2 mi away, 9 min ago.`,
      radar: (what: string) => `${what} possible now. Radar shows none here.`,
    };
    for (const said of Object.values(reports)) {
      const doubt = (what: "Rain" | "Snow", list: number[], mm: number) => {
        const f = forecast(1);
        const codes = n.map((i) => (i >= 10 && i < 10 + list.length ? list[i - 10]! : 3));
        f.hourly = { ...f.hourly, code: codes, precip: codes.map((c) => (c > 50 ? mm : 0)), precipProb: codes.map((c) => (c > 50 ? 90 : 3)), snowfall: codes.map((c) => (c === 71 ? mm * 0.7 : 0)) };
        f.minutely15!.precip = f.minutely15!.time.map((s) => f.hourly.precip[Math.ceil((s - start) / HOUR)]! / 4);
        f.current = { ...f.current, code: 3, falls: false, reported: { named: now * 1000 + 1, what: "", instead: what === "Snow" ? 71 : 61, say: () => said(what) } } as unknown as Forecast["current"];
        return (["en", "es"] as const).map((lang) => quietHeading(f, { t: translator(lang), units: UNIT_PRESETS.imperial, now: now * 1000 })!.replace(/\s/g, " "));
      };
      for (const mm of [0.2, 2]) {
        const [en, es] = doubt("Rain", [61, 61, 71, 71, 71, 71], mm);
        expect(en).toContain(`${said("Rain")} Snow from 11 AM PST.`);
        expect(es).toContain(`${said("Rain")} Nieve desde las 11`);
        // A dry spell between them.
        expect(doubt("Rain", [61, 3, 3, 71, 71, 71], mm)[0]).toContain(`${said("Rain")} Snow from noon PST.`);
        // The National Blend's snow is the word, the hour's own is rain: snow isn't said twice.
        expect(doubt("Snow", [61, 71, 71, 71], mm)[0]!.match(/snow/gi)).toHaveLength(1);
        expect(doubt("Snow", [71, 71, 61, 61], mm)[0]).toContain("Rain from 11 AM PST.");
      }
    }
  });

  it("where the Blend has snow too, and colder, the snow stays; at 3 °C and more in both it's rain without centimeters", () => {
    const base = withDayChances(forecast(3.5), null, now * 1000);
    expect(base.hourly.code[12]).toBe(63);
    const blend = (temp: number) => ({ ...forecast(temp, 75), hourly: { ...forecast(temp, 75).hourly, precipProb: n.map((i) => (i >= 9 && i <= 15 ? 87 : 3)) }, ground: 31 }) as unknown as Blend;
    const cold = mixUs(base, blend(1));
    expect([cold.hourly.code[12], cold.current.code, cold.unthawed]).toEqual([75, 73, undefined]);
    expect(cold.hourly.snowfall[12]).toBeGreaterThan(0);
    // The same where hours were cut or put before it after its snow was judged, or it was judged twice.
    const short = JSON.parse(JSON.stringify(base)) as Forecast;
    for (const list of Object.values(short.hourly)) list.splice(0, 5);
    const long = JSON.parse(JSON.stringify(base)) as Forecast;
    long.hourly.time.unshift(start - 2 * HOUR, start - HOUR);
    for (const [key, list] of Object.entries(long.hourly)) if (key !== "time") (list as (number | null)[]).unshift(3, 3);
    for (const [f, by] of [[short, -5], [long, 2], [withDayChances(base, null, now * 1000), 0]] as const) {
      const mixed = mixUs(f, blend(1));
      expect(mixed.hourly.time[12 + by]).toBe(cold.hourly.time[12]);
      expect(mixed.hourly.code.slice(9 + by, 18 + by)).toEqual(cold.hourly.code.slice(9, 18));
      expect(mixed.current.code).toBe(73);
    }
    // One kept by a program from before has no such list: then its rain stays.
    expect(mixUs({ ...base, unthawed: undefined }, blend(1)).hourly.code[12]).toBe(63);
    // Nobody keeps the list who doesn't mix.
    expect(withDayChances(forecast(6, 73, {}, { lat: 48.1, lon: 11.6 }), null, now * 1000).unthawed).toBeUndefined();
    const warm = mixUs(base, blend(3.5));
    expect([warm.hourly.code[12], warm.hourly.snowfall[12]]).toEqual([63, 0]);
  });

  it("leaves a weather service's word, an airport's, and the National Blend's", () => {
    for (const source of ["nws", "eccc", "google", "nbm", "own"] as const) expect(withoutWarmSnow(forecast(10.3, 73, { source }), true).hourly.code[11]).toBe(73);
    const airport = forecast(10.3);
    airport.current.falls = true;
    expect(withoutWarmSnow(airport, true).current.code).toBe(73);
    // The Blend's hours stay as they are in the mix; the best match's, which stand in for them where its 15 minutes have rain, don't.
    const base = withDayChances(forecast(4), null, now * 1000);
    const blend = (chance: number, code: number) => ({ ...forecast(4, code), hourly: { ...forecast(4, code).hourly, precipProb: n.map((i) => (i >= 9 && i <= 15 ? chance : 3)) }, ground: 31 }) as unknown as Blend;
    expect(mixUs(base, blend(87, 73)).hourly.code[15]).toBe(73);
    expect(mixUs(base, blend(87, 61)).hourly.code[12]).toBe(63);
  });
});
