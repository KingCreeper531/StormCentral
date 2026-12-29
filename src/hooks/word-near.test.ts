import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import type { Forecast } from "@/lib/api/forecast-shape";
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
  const said = async (falls: string, km: number, source = "open-meteo", { theirs = 61, minutes = 14, temp = 2.8, tempC }: { theirs?: number; minutes?: number; temp?: number; tempC?: number } = {}) => {
    Object.assign(report, { falls, tempC: 0, elevM: 190 });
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
