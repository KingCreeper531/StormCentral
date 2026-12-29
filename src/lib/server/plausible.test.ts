import { describe, expect, it, vi } from "vitest";
import { plausibleDrive, plausibleForecast } from "./plausible";

vi.mock("server-only", () => ({}));

const HOURS = 72;
function made(change: (f: ReturnType<typeof whole>) => void = () => {}) {
  const f = whole();
  change(f);
  return plausibleForecast(f, 40, -90);
}
const whole = () => ({
  lat: 40.001,
  lon: -90,
  current: { time: 1, temp: 4, windGust: 12, isDay: 1 } as Record<string, number | null>,
  hourly: { time: Array.from({ length: HOURS }, (_, i) => 3600 * i), temp: Array.from({ length: HOURS }, (_, i): number | null => 5 + 4 * Math.sin(i / 4)), precip: Array.from({ length: HOURS }, (): number | null => 0), gust10: Array.from({ length: HOURS }, (): number | null => 7), visibility: Array.from({ length: HOURS }, () => 16_000) },
  daily: { time: [0, 86_400, 172_800], tMax: [9, 9, 9] as (number | null)[], tMin: [1, 1, 1], precipSum: [0, 0, null] as (number | null)[] },
});

describe("what our own forecast says", () => {
  it("is weather, also at the edges: a record cold morning, a hurricane, hours that aren't known", () => {
    expect(made()).toBe(true);
    expect(made((f) => (f.hourly.temp[3] = -57))).toBe(true);
    expect(made((f) => (f.hourly.gust10 = f.hourly.gust10.map((_, i) => 40 + (i % 50))))).toBe(true);
    expect(made((f) => (f.hourly.precip[5] = 140))).toBe(true);
    expect(made((f) => (f.hourly.temp = f.hourly.temp.map((v, i) => (i > 60 ? null : v))))).toBe(true);
  });

  it.each<[string, (f: ReturnType<typeof whole>) => void]>([
    ["hotter than anywhere on earth", (f) => (f.hourly.temp[9] = 71)],
    ["colder", (f) => (f.daily.tMin[1] = -90)],
    ["a missing value read as a number", (f) => (f.hourly.gust10[4] = 3276.7)],
    ["rain below nothing", (f) => (f.hourly.precip[4] = -1)],
    ["more rain than ever in a day", (f) => (f.daily.precipSum[0] = 5_000)],
    ["text", (f) => (f.hourly.temp[2] = "<b>" as never)],
    ["the same temperature for three days", (f) => (f.hourly.temp = f.hourly.temp.map(() => 5))],
    ["nothing but zeros", (f) => (f.hourly.temp = f.hourly.temp.map(() => 0))],
    ["now: a gale beyond any", (f) => (f.current.windGust = 900)],
    ["a list that broke off", (f) => (f.hourly.precip = f.hourly.precip.slice(0, 20))],
    ["times that jump back", (f) => (f.hourly.time[10] = 0)],
    ["no hours", (f) => (f.hourly = null as never)],
    ["another place", (f) => (f.lat = 30)],
  ])("isn't handed on: %s", (_, change) => expect(made(change)).toBe(false));

  it("neither is what isn't a forecast at all", () => {
    for (const x of [null, [], "x", {}, { hourly: {}, daily: {} }]) expect(plausibleForecast(x, 40, -90)).toBe(false);
  });
});

describe("the weather on a drive", () => {
  it("fits the places, and is possible", () => {
    expect(plausibleDrive({ kinds: [[0, 4], [-1, 0]], temp: [-3, null] }, 2)).toBe(true);
    for (const w of [{ kinds: [[0]], temp: [1, 1] }, { kinds: [[0, 0]], temp: [1] }, { kinds: [[0, 0]], temp: [1, 500] }, { kinds: [[0, 0.5]], temp: [1, 1] }, { kinds: null, temp: [1, 1] }]) expect(plausibleDrive(w, 2), JSON.stringify(w)).toBe(false);
  });
});
