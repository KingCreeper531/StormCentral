import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import type { Forecast } from "@/lib/api/forecast-shape";
import { reportsNear, type AirportNow } from "@/lib/aviation/now";
import { translator } from "@/lib/i18n/core";
import type { Reading } from "@/lib/radar/reading";
import { fallsHere, readingWords } from "@/lib/radar/reading-words";
import { withNowWord } from "@/lib/weather/now-word";
import { quietHeading, rainHeading } from "@/lib/weather/sentences";
import { UNIT_PRESETS } from "@/lib/weather/units";
import { wordNear } from "./word-near";
import { lowestBeam, radarNear, withRadar } from "./radar-near";

const asked = vi.hoisted(() => ({ urls: [] as string[], jobs: [] as object[], airports: [] as unknown[], reading: null as unknown, scans: [] as string[] }));
vi.mock("@/lib/api/http", async (real) => ({
  ...(await real<object>()),
  getJson: (url: string) => {
    asked.urls.push(url);
    if (/aviation\/now/.test(url)) return Promise.resolve({ airports: asked.airports });
    if (/radar\/scans/.test(url)) return Promise.resolve({ scans: asked.scans });
    return Promise.resolve({ times: [new Date(NOW - 16 * MIN).toISOString(), new Date(NOW - 5 * MIN).toISOString()] });
  },
}));
vi.mock("@/lib/radar/nowcast-client", () => ({ nowcastSupported: () => true, runReading: (job: object) => (asked.jobs.push(job), Promise.resolve(asked.reading)) }));
vi.mock("@/lib/radar/noaa", async (real) => ({ ...(await real<object>()), noaaTilesUsable: () => Promise.resolve(true) }));
vi.mock("@/lib/feeds/true-time", async (real) => ({ ...(await real<object>()), trueNow: () => NOW }));

const MIN = 60_000;
/** The case it began with: Baltimore, December 29, 2026. The forecast was dry, the radar had 0.3 mm an hour over the city, and it rained. */
const NOW = Date.parse("2026-12-29T00:33:00Z");
const HERE = { lat: 39.29, lon: -76.61 };
const n = Array.from({ length: 48 }, (_, i) => i);
const start = Date.parse("2026-12-28T05:00:00Z") / 1000;
const forecast = ({ temp = 8, mm = 0, code = 3, chance = 1, hour = code }: { temp?: number; mm?: number; code?: number; chance?: number; hour?: number } = {}) =>
  ({
    ...HERE, elevation: 10, timezone: "America/New_York", utcOffsetSeconds: -18_000, fetchedAt: NOW - MIN, source: "open-meteo",
    current: { time: NOW / 1000 - 180, code, temp, feelsLike: temp, cloud: 100, isDay: 0 },
    minutely15: { time: n.slice(0, 12).map((i) => Date.parse("2026-12-29T00:45:00Z") / 1000 + i * 900), precip: n.slice(0, 12).map(() => mm) },
    hourly: { time: n.map((i) => start + (i + 1) * 3600), temp: n.map(() => temp), feelsLike: n.map(() => temp), dewPoint: n.map(() => temp), precip: n.map(() => mm * 4), precipProb: n.map(() => chance), snowfall: n.map(() => 0), code: n.map(() => hour), isDay: n.map(() => 0) },
    daily: { time: [start, start + 86_400], tMin: [5, 5], tMax: [9, 9], code: [3, 3], precipProbMax: [3, 3], precipSum: [0, 0], windMax: [], gustMax: [] },
  }) as unknown as Forecast;
const airport = (falls: string, minutes = 20): AirportNow => ({ id: "KBWI", town: "Baltimore", lat: 39.18, lon: -76.67, at: NOW - minutes * MIN, falls, elevM: 45 });
const NONE: Reading = { here: null, broad: false, ends: null, coming: null, heavier: false, heavierIn: null, strongIn: null, strongMay: false, nearest: null, beside: null, faint: false, over: null, moving: false };
const RAIN: Reading = { ...NONE, here: 1, broad: true };
const CLEAR: Reading = { ...NONE, clear: true };
const put = (f: Forecast, reading: Reading, { airports, sees = true, now = NOW, at = NOW - 5 * MIN }: { airports?: AirportNow[]; sees?: boolean; now?: number; at?: number } = {}) => withRadar(withNowWord(f, now), f, now, { reading, at, sees, airports, place: HERE });
const heading = (f: Forecast, lang: "en" | "es" = "en") => quietHeading(f, { t: translator(lang), units: UNIT_PRESETS.imperial, now: NOW });

describe("where the forecast is dry", () => {
  it("Baltimore: it says now what the radar has over the city, in Radar's words", () => {
    const f = put(forecast(), RAIN, { airports: [airport("-RA")] });
    expect(f.current).toMatchObject({ code: 61, falls: true });
    expect(heading(f)).toMatch(/^Light rain here now\./);
    expect(heading(f, "es")).toMatch(/^Lluvia ligera aquí ahora\./);
    // The forecast has none, so nobody knows when it ends, and nothing promises dry hours.
    expect(heading(f)).not.toMatch(/over by|dry/i);
    expect(rainHeading(f, { t: translator("en"), units: UNIT_PRESETS.imperial, now: NOW, noDry: true })).toEqual({ title: "Light rain", starts: null, over: null, overSentence: null });
  });

  it("only probably beside an airport that has just reported nothing, at 2 °C and below, and in the heat", () => {
    for (const [f, reading, airports, words] of [
      [forecast(), RAIN, [airport("")], "Light rain is probably falling here."],
      [forecast(), { ...RAIN, here: 2 }, [airport("")], "Moderate rain is probably falling here."],
      [forecast({ temp: 2 }), RAIN, [airport("-RA")], "Light rain is probably falling here."],
      [forecast({ temp: 1 }), RAIN, undefined, "Light rain or snow is probably falling here."],
      [forecast({ temp: -3 }), RAIN, undefined, "Light snow is probably falling here."],
      [forecast({ temp: -3 }), { ...RAIN, here: 3 }, undefined, "Snow is probably falling here."],
      [forecast({ temp: 31 }), { ...RAIN, here: 2 }, undefined, "Moderate rain is probably falling here."],
    ] as const) {
      const said = put(f, reading, { airports: airports && [...airports] });
      expect(said.current.falls ?? false, words).toBe(false);
      expect(heading(said)?.startsWith(words), `${words} / ${heading(said)}`).toBe(true);
    }
  });

  it("the word alone, under a storm that leads, is Radar's too", () => {
    const alone = (f: Forecast) => f.current.reported?.alone?.({ t: translator("en"), now: NOW });
    // Boston, December 29, 2026: "47° Overcast" stood beside Radar's "Light rain is probably falling here."
    const boston = put(forecast({ hour: 61 }), { ...NONE, over: 15 }, { airports: [airport("-RA")] });
    expect([alone(boston), heading(boston)]).toEqual(["Probably light rain", expect.stringMatching(/^Light rain is probably falling here\./)]);
    expect(put(forecast(), RAIN).current.code).toBe(61);
  });

  /** The whole page's word: the airports', the radar's, and last the airport's heat. */
  const whole = async (f: Forecast, near: AirportNow[], reading: Reading) => {
    asked.airports = near;
    const mixed = { ...f, mixed: true } as Forecast;
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    const { onto } = await wordNear(new QueryClient(), HERE, mixed).finally(() => vi.useRealTimers());
    return onto(mixed, NOW, (named) => withRadar(named, mixed, NOW, { reading, at: NOW - 5 * MIN, sees: true, airports: near, place: HERE }));
  };
  const aloneOf = (f: Forecast) => f.current.reported?.alone?.({ t: translator("en"), now: NOW });

  it("the airport's heat is held to the radar's word, also to a probable one", async () => {
    const at = (falls: string, tempC: number, minutes = 20): AirportNow => ({ ...airport(falls, minutes), lat: 39.25, tempC });
    // 37 °F, an airport 3 miles off with 30 °F: "30° / Light rain here now." without a word of ice.
    const now = await whole(forecast({ temp: 2.8 }), [at("-RA", -1)], RAIN);
    expect([now.current.code, now.current.falls]).toEqual([61, true]);
    expect(now.current.temp).toBeGreaterThan(0.56);
    // What the airport has stands beside it.
    expect(now.current.heat!({ t: translator("en"), units: UNIT_PRESETS.imperial })).toMatch(/^30° at Baltimore airport/);
    // 31 °F, the airport 41: "41° / Probably rain or snow".
    const cold = await whole(forecast({ temp: -0.6 }), [at("RA", 5)], RAIN);
    expect(aloneOf(cold)).toMatch(/^Probably .*snow/);
    expect(cold.current.temp).toBeLessThanOrEqual(3);
    // The airports' own "Probably light rain" holds it as well.
    const own = await whole(forecast({ temp: 2.8 }), [at("-RA", -1, 9)], NONE);
    expect(aloneOf(own)).toBe("Probably light rain");
    expect(own.current.temp).toBeGreaterThan(0.56);
  });

  it("freezing rain or thunder of this very hour is what stands alone, never a milder word", async () => {
    for (const [hour, word] of [[66, "Maybe freezing rain"], [95, "Maybe thunderstorm"]] as const)
      for (const [near, reading] of [[[{ ...airport("-RA", 9), lat: 39.25 }], NONE], [[], RAIN], [[], { ...RAIN, broad: false }]] as const) expect(aloneOf(await whole(forecast({ temp: 2.2, hour }), [...near], reading)), `${hour}`).toBe(word);
  });

  it("with snow in the forecast's hour it isn't plain rain", () => {
    const f = put(forecast({ temp: 2.8, hour: 71 }), RAIN);
    expect(heading(f)).toMatch(/^Light rain or snow is probably falling here\./);
    expect(f.current.falls).toBeFalsy();
  });

  it("without a connection a picture counts for 6 minutes, as on Radar", () => {
    vi.stubGlobal("navigator", { onLine: false });
    expect(put(forecast(), RAIN, { at: NOW - 5 * MIN }).current.falls).toBe(true);
    expect(put(forecast(), RAIN, { at: NOW - 7 * MIN })).toEqual(withNowWord(forecast(), NOW));
    vi.unstubAllGlobals();
  });

  it("nothing of a maybe, of an old picture, or without the 15 minutes", () => {
    const f = forecast();
    const as = withNowWord(f, NOW);
    expect(put(f, { ...NONE, over: 10 })).toEqual(as);
    expect(put(f, NONE)).toEqual(as);
    expect(put(f, RAIN, { at: NOW - 21 * MIN })).toEqual(as);
    const bare = { ...f, minutely15: null } as Forecast;
    expect(put(bare, RAIN)).toEqual(withNowWord(bare, NOW));
  });

  it("leaves thunder and freezing rain their own words", () => {
    for (const falls of ["TSRA", "FZRA"]) expect(put(forecast(), RAIN, { airports: [airport(falls)] }).current.falls, falls).toBeUndefined();
    expect(put(forecast({ code: 95 }), RAIN).current.code).toBe(95);
  });

  it("a thunderstorm or freezing rain the forecast has for this very hour stays in the heading beside what the radar has now", () => {
    for (const [code, temp, word] of [[95, 20, /thunderstorm/i], [66, 3, /freezing rain/i]] as const) {
      const f = forecast({ temp });
      const i = f.hourly.time.findIndex((x) => x * 1000 > NOW);
      f.hourly.code[i] = code;
      f.hourly.precip[i] = 2;
      f.hourly.precipProb[i] = 85;
      expect(heading(withNowWord(f, NOW))).toMatch(word);
      expect(heading(put(f, RAIN))).toMatch(word);
      expect(heading(put(f, RAIN))).toMatch(/^Light rain here now\./);
      expect(put(f, RAIN).hourly.code[i]).toBe(code);
    }
  });

  it("isn't surer for the forecast's word alone, which has nothing in these 15 minutes", () => {
    expect(put(forecast({ code: 61 }), { ...RAIN, broad: false }).current.reported?.instead).toBeUndefined();
  });

  it("never says more than Radar does", () => {
    const t = translator("en");
    for (const [temp, code] of [-5, 1, 5, 15, 26, 32].flatMap((x) => [[x, 3], [x, 61]] as const))
      for (const airports of [undefined, [airport("")], [airport("-RA")], [airport("-SN")]])
        for (const reading of [NONE, RAIN, { ...RAIN, broad: false }, { ...RAIN, here: 2 as const }, { ...RAIN, here: 3 as const }, { ...NONE, over: 5 as const }, { ...NONE, over: 15 as const }]) {
          const around = { temp, code, elevM: 10, airports: reportsNear(airports, HERE, NOW) };
          const radar = readingWords(reading, { ...around, ageMin: 5, km: (k) => `${k} km`, clock: () => "", t }).text;
          const here = fallsHere(reading, around);
          if (here?.sure === "here") expect(radar).toContain(here.text(t));
          else if (here) expect(radar).toMatch(/here now|probably falling here/);
        }
  });
});

describe("where it rains by the forecast and the radar has nothing", () => {
  const wet = (o = {}) => forecast({ mm: 0.3, code: 61, chance: 90, ...o });
  it("says that rain is possible now", () => {
    const f = put(wet(), CLEAR);
    expect(f.current).toMatchObject({ code: 3, falls: false, reported: { instead: 61 } });
    expect(heading(f)).toMatch(/^Rain possible now\. Radar shows none here\./);
    expect(heading(f, "es")).toMatch(/^Lluvia posible ahora\. El radar no la muestra aquí\./);
  });

  it("not with snow, ice or thunder, a high beam, a spot of echo, or an airport that has some", () => {
    for (const f of [wet({ temp: 2 }), wet({ temp: -3, code: 71 }), wet({ code: 66 }), wet({ code: 95 }), wet({ hour: 95 })]) expect(put(f, CLEAR)).toEqual(withNowWord(f, NOW));
    const as = withNowWord(wet(), NOW);
    expect(put(wet(), CLEAR, { sees: false })).toEqual(as);
    expect(put(wet(), NONE)).toEqual(as);
    expect(put(wet(), CLEAR, { airports: [airport("-RA")] })).toEqual(as);
  });
});

it("knows how high the lowest beam passes, by the height of radar and place", () => {
  // Sterling is 80 km from Baltimore.
  expect(lowestBeam(HERE, 10)!.km).toBeLessThan(1.5);
  // Medford's radar stands on a mountain, 1,900 m above the town.
  expect(lowestBeam({ lat: 42.33, lon: -122.87 }, 420)!.km).toBeGreaterThan(1.8);
});

describe("what is asked for", () => {
  beforeEach(() => Object.assign(asked, { urls: [], jobs: [], airports: [], reading: RAIN, scans: [] }));
  const ask = async (f: Forecast, map: boolean, place = HERE) => (await radarNear(new QueryClient(), place, f, map)).onto(withNowWord(f, NOW), f, NOW);

  it("one picture, and with the map off none on a dry day", async () => {
    expect((await ask(forecast(), true)).current.falls).toBe(true);
    expect(asked.jobs).toEqual([{ ...HERE, newer: expect.objectContaining({ template: expect.stringMatching(/time=2026-12-29T00(:|%3A)28/) as string }) as object }]);
    asked.jobs = [];
    asked.urls = [];
    expect((await ask(forecast(), false)).current.falls).toBeUndefined();
    expect([asked.jobs, asked.urls.filter((u) => !/aviation/.test(u))]).toEqual([[], []]);
  });

  it("with the map off where it can matter: rain at an airport, by the forecast now or within the hour, or a chance of it", async () => {
    asked.airports = [airport("-RA")];
    await ask(forecast(), false);
    asked.airports = [];
    for (const f of [forecast({ mm: 0.3, code: 61 }), forecast({ chance: 60 })]) await ask(f, false);
    expect(asked.jobs).toHaveLength(3);
  });

  it("whether the radar is on, before rain is called only possible", async () => {
    asked.reading = CLEAR;
    const f = forecast({ mm: 0.3, code: 61 });
    asked.scans = [new Date(NOW - 40 * MIN).toISOString()];
    expect((await ask(f, true)).current.falls).toBe(true);
    asked.scans = [new Date(NOW - 6 * MIN).toISOString()];
    expect((await ask(f, true)).current.falls).toBe(false);
  });

  it("nothing outside the lower 48, where nobody counted", async () => {
    for (const place of [{ lat: 21.3, lon: -157.86 }, { lat: 52.52, lon: 13.4 }]) await ask(forecast(), true, place);
    await radarNear(new QueryClient(), { lat: 43.65, lon: -79.38 }, { ...forecast(), timezone: "America/Toronto" } as Forecast, true);
    expect([asked.jobs, asked.urls]).toEqual([[], []]);
  });
});
