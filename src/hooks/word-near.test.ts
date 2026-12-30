import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import type { Forecast } from "@/lib/api/forecast-shape";
import "@/lib/i18n/all";
import { translator } from "@/lib/i18n/core";
import { quietHeading } from "@/lib/weather/sentences";
import { UNIT_PRESETS } from "@/lib/weather/units";
import { wordNear } from "./word-near";

const NOW = Date.parse("2026-12-24T15:14:00Z");
const WINDSOR = { lat: 42.3, lon: -83.04 };
const airports = [{ id: "KDET", town: "Detroit", lat: 42.38, lon: -83.01, at: NOW - 12 * 60_000, falls: "" }];
vi.mock("./use-airports-now", () => ({ airportsNow: () => ({ queryKey: ["airports"], queryFn: () => Promise.resolve({ airports }) }) }));
afterEach(() => void vi.useRealTimers());

const forecast = (source: string) => ({ source, timezone: "America/Toronto", elevation: 190, current: { time: NOW / 1000 - 300, code: 71, temp: -1, falls: true }, hourly: { time: [NOW / 1000 + 2760], code: [71] } }) as unknown as Forecast;
/** The word for now in Windsor, Ontario, with this at its own station and Detroit's airport across the river dry. */
async function word(km: number | null, source = "open-meteo") {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  const client = new QueryClient();
  client.setQueryData(["aviation", "canada", WINDSOR.lat, WINDSOR.lon], km == null ? null : { what: "Light snow", code: 71, name: "Windsor Airport", km, at: NOW - 14 * 60_000 });
  const f = forecast(source);
  return (await wordNear(client, WINDSOR, f)).onto(f, NOW).current;
}

it("believes a Canadian station that reports snow, not the dry airport across the border", async () => {
  expect((await word(5)).code).toBe(71);
  expect((await word(null)).reported?.instead).toBe(71);
  expect((await word(38)).reported?.instead).toBe(71);
});

it("never talks away the word of Environment Canada's own forecast, which is a station's", async () => {
  expect((await word(null, "eccc")).reported?.instead).toBeUndefined();
});

it("takes the nearer of a Canadian station's rain and an American airport's snow, unless that is ice", async () => {
  const [report, was] = [airports[0]!, { ...airports[0]! }];
  const said = async (falls: string, km: number, source = "open-meteo", { theirs = 61, minutes = 14, temp = 2.8, tempC }: { theirs?: number; minutes?: number; temp?: number; tempC?: number } = {}, air = 0) => {
    Object.assign(report, { falls, tempC: air, elevM: 190 });
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    const client = new QueryClient();
    client.setQueryData(["aviation", "canada", WINDSOR.lat, WINDSOR.lon], { what: "Light rain", code: theirs, name: "Windsor Airport", lat: 42.28, lon: -82.96, km, at: NOW - minutes * 60_000, tempC });
    const base = forecast(source);
    const f = { ...base, current: { ...base.current, code: 63, temp }, hourly: { time: base.hourly.time, code: [63] } } as Forecast;
    return (await wordNear(client, WINDSOR, f)).onto(f, NOW).current.code;
  };
  // Detroit's airport is 9 km away.
  expect([await said("-SN", 8), await said("-SN", 8, "eccc"), await said("-SN", 12)]).toEqual([61, 61, 71]);
  expect(await said("-FZRA", 8)).not.toBe(71);
  // By distance too where Environment Canada's own forecast stands in: heavy rain so near isn't lost to light rain further off.
  expect([await said("+RA", 12, "eccc"), await said("+RA", 8, "eccc"), await said("+RA", 12)]).toEqual([65, 61, 65]);
  // The station's freezing rain comes first from further off too, but not an old report of it, nor where it's too warm for it.
  const ice = { theirs: 66, temp: 1.5 };
  expect([await said("+RA", 12, "eccc", ice), await said("+RA", 12, "open-meteo", ice), await said("+RA", 12, "eccc", { ...ice, minutes: 76 }), await said("+RA", 12, "eccc", { theirs: 66 })]).toEqual([66, 66, 65, 65]);
  expect([await said("+RA", 12, "open-meteo", { ...ice, minutes: 75 }), await said("-SN", 8, "open-meteo", { minutes: 61 })]).toEqual([66, 71]);
  // In its last quarter of an hour it gives way to the nearer airport's fresher rain, unless it freezes there; and the other way round.
  const old = async (falls: string, km: number, over: object, tempC: number) => {
    const at = report.at;
    if (falls === "-FZRA") Object.assign(report, { at: NOW - 70 * 60_000 });
    const code = await said(falls, km, "open-meteo", over, tempC);
    Object.assign(report, { at });
    return code;
  };
  expect([await old("+RA", 12, { ...ice, minutes: 70 }, 2), await old("+RA", 12, { ...ice, minutes: 55 }, 2), await old("+RA", 12, { ...ice, minutes: 70 }, 0)]).toEqual([65, 66, 66]);
  expect([await old("-FZRA", 5, { theirs: 61, tempC: 2, temp: 1.5 }, -0.5), await old("-FZRA", 5, { theirs: 61, tempC: 0, temp: 1.5 }, -0.5), await old("-FZRA", 12, { theirs: 61, tempC: 2, temp: 1.5 }, -0.5)]).toEqual([61, 66, 66]);
  // By its own air it counts however warm the forecast, also with a dry airport nearby and beside a dry forecast (Ottawa's kind of day).
  const own = { theirs: 66, tempC: -0.5 };
  for (const temp of [2.1, 3, 5]) expect([await said("", 5, "open-meteo", { ...own, temp }), await said("-RA", 12, "open-meteo", { ...own, temp }), await said("", 5, "eccc", { ...own, temp })], `${temp}`).toEqual([66, 66, 66]);
  expect(await said("", 5, "open-meteo", { ...own, temp: 3, tempC: 1 })).not.toBe(66);
  // The station's own snow under a forecast too warm for it: open, by its own air, whatever a dry airport nearby says, and never without that.
  const snow = (tempC?: number, km = 8, temp = 3.3) => said("", km, "open-meteo", { theirs: 71, tempC, temp });
  expect([await snow(0), await snow(3), await snow(3.1), await snow(), await snow(0, 25, 4.1), await snow(0, 8, 1)]).toEqual([69, 69, 3, 3, 3, 71]);
  Object.assign(report, { tempC: undefined, elevM: undefined }, was);
});

it("names a Canadian station's freezing rain beside a dry forecast too warm for it", async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  const client = new QueryClient();
  client.setQueryData(["aviation", "canada", WINDSOR.lat, WINDSOR.lon], { what: "Freezing rain", code: 66, name: "Windsor Airport", lat: 42.28, lon: -82.96, km: 5, at: NOW - 10 * 60_000, tempC: -0.5 });
  const base = forecast("open-meteo");
  const f = { ...base, current: { ...base.current, code: 3, temp: 2.5, falls: false }, hourly: { time: base.hourly.time, code: [3] } } as Forecast;
  expect((await wordNear(client, WINDSOR, f)).onto(f, NOW).current.reported?.what).toBe("Freezing rain");
});

it("tells of a station's freezing rain with its place where it's too far off to be here, beside the rain that falls here", async () => {
  const said = async (km: number, temp: number, lang: "en" | "es" = "en") => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    const client = new QueryClient();
    client.setQueryData(["aviation", "canada", WINDSOR.lat, WINDSOR.lon], { what: "Freezing rain", code: 66, name: "Windsor Airport", lat: 42.28, lon: -82.96, km, at: NOW - 14 * 60_000, tempC: -0.5 });
    const time = Array.from({ length: 30 }, (_, i) => NOW / 1000 + 2760 + (i - 2) * 3600);
    const all = (v: number) => time.map(() => v);
    const f = { ...forecast("open-meteo"), fetchedAt: NOW, current: { time: NOW / 1000 - 300, code: 61, temp }, hourly: { time, code: all(61), temp: all(temp), precip: all(0.5), precipProb: all(45), snowfall: all(0) }, minutely15: { time: Array.from({ length: 12 }, (_, i) => NOW / 1000 + 60 + i * 900), precip: Array.from({ length: 12 }, () => 0.2) }, daily: { time: [0, 1, 2].map((d) => Date.parse("2026-12-24T05:00:00Z") / 1000 + d * 86_400), sunrise: [], sunset: [] } } as unknown as Forecast;
    const g = (await wordNear(client, WINDSOR, f)).onto(f, NOW);
    return [g.current.code, quietHeading(g, { t: translator(lang), units: UNIT_PRESETS.imperial, now: NOW })?.replace(/\s/g, " ")];
  };
  // 16 miles is 26 km.
  expect(await said(26, 1.7)).toEqual([61, expect.stringMatching(/^Freezing rain at Windsor airport, 16 mi away, 14 min ago\. Light rain now/)]);
  expect((await said(26, 1.7, "es"))[1]).toMatch(/^Lluvia helada en el aeropuerto de Windsor, .* Lluvia ligera ahora/);
  // Also where it's warmer here, and before a dry airport nearer by across the border.
  for (const temp of [2.2, 4, 7]) expect((await said(26, temp))[1], `${temp}`).toMatch(/^Freezing rain at Windsor airport, 16 mi away, 14 min ago\. Light rain now/);
  expect((await said(26, 2.2))[1]).not.toContain("Nothing was falling");
  // Where it freezes here too, and from near by, it's the place's own.
  expect([(await said(26, 0.5))[0], (await said(15, 1.7))[0]]).toEqual([66, 66]);
});

it("moves the big number of the National Weather Service's forecast halfway to a dry airport, not where the radar has rain", async () => {
  const [report, was] = [airports[0]!, { ...airports[0]! }];
  Object.assign(report, { falls: "", tempC: 4, elevM: 190 });
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  const base = forecast("nws");
  const f = { ...base, timezone: "America/Detroit", current: { time: NOW / 1000 - 300, code: 3, temp: 8, feelsLike: 6 }, hourly: { time: base.hourly.time, code: [3], temp: [8] }, daily: { time: [NOW / 1000 - 40_000], tMin: [5], tMax: [9] } } as unknown as Forecast;
  const near = await wordNear(new QueryClient(), { lat: 42.33, lon: -83.05 }, f);
  expect(near.onto(f, NOW).current).toMatchObject({ temp: 6, feelsLike: 4 });
  expect(near.onto(f, NOW, (g) => ({ ...g, current: { ...g.current, falls: true, code: 61 } })).current.temp).toBe(8);
  expect(near.onto({ ...f, source: undefined, mixed: true } as Forecast, NOW).current.temp).toBe(8);
  Object.assign(report, { tempC: undefined, elevM: undefined }, was);
});
