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
  const said = async (falls: string, km: number, source = "open-meteo") => {
    Object.assign(report, { falls, tempC: 0, elevM: 190 });
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    const client = new QueryClient();
    client.setQueryData(["aviation", "canada", WINDSOR.lat, WINDSOR.lon], { what: "Light rain", code: 61, name: "Windsor Airport", km, at: NOW - 14 * 60_000 });
    const base = forecast(source);
    const f = { ...base, current: { ...base.current, code: 63, temp: 2.8 }, hourly: { time: base.hourly.time, code: [63] } } as Forecast;
    return (await wordNear(client, WINDSOR, f)).onto(f, NOW).current.code;
  };
  // Detroit's airport is 9 km away.
  expect([await said("-SN", 8), await said("-SN", 8, "eccc"), await said("-SN", 12)]).toEqual([61, 61, 71]);
  expect(await said("-FZRA", 8)).not.toBe(71);
  Object.assign(report, { tempC: undefined, elevM: undefined }, was);
});
