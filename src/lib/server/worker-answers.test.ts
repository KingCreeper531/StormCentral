import { describe, expect, it, vi } from "vitest";
import { ownForecast } from "./__fixtures__/own-forecast";
import { driveFrom, forecastFrom, hoursFrom } from "./worker-answers";

vi.mock("server-only", () => ({}));

const whole = () => ownForecast(1_800_000_000_000);
function made(change: (f: ReturnType<typeof whole>) => void = () => {}) {
  const f = whole();
  change(f);
  return forecastFrom(f, 40.001, -90) !== null;
}

describe("what our own forecast says", () => {
  it("is weather, also at the edges: a record cold morning, a hurricane, hours that aren't known", () => {
    expect(made()).toBe(true);
    expect(made((f) => (f.hourly.temp![3] = -57))).toBe(true);
    expect(made((f) => (f.hourly.gust10 = f.hourly.gust10!.map((_, i) => 40 + (i % 50))))).toBe(true);
    expect(made((f) => (f.hourly.precip![5] = 140))).toBe(true);
    expect(made((f) => (f.hourly.temp = f.hourly.temp!.map((v, i) => (i > 60 ? null : v))))).toBe(true);
  });

  it.each<[string, (f: ReturnType<typeof whole>) => void]>([
    ["hotter than anywhere on earth", (f) => (f.hourly.temp![9] = 71)],
    ["colder", (f) => (f.daily.tMin![1] = -90)],
    ["a missing value read as a number", (f) => (f.hourly.gust10![4] = 3276.7)],
    ["rain below nothing", (f) => (f.hourly.precip![4] = -1)],
    ["more rain than ever in a day", (f) => (f.daily.precipSum![0] = 5_000)],
    ["text", (f) => (f.hourly.temp![2] = "<b>" as never)],
    ["the same temperature for three days", (f) => (f.hourly.temp = f.hourly.temp!.map(() => 5))],
    ["nothing but zeros", (f) => (f.hourly.temp = f.hourly.temp!.map(() => 0))],
    ["now: a gale beyond any", (f) => (f.current.windGust = 900)],
    ["a list that broke off", (f) => (f.hourly.precip = f.hourly.precip!.slice(0, 20))],
    ["times that jump back", (f) => (f.hourly.time![10] = 0)],
    ["no hours", (f) => (f.hourly = null as never)],
    ["another place", (f) => (f.lat = 30)],
  ])("isn't handed on: %s", (_, change) => expect(made(change)).toBe(false));

  it("neither is what isn't a forecast at all", () => {
    for (const x of [null, [], "x", {}, { hourly: {}, daily: {} }]) expect(forecastFrom(x, 40, -90)).toBeNull();
  });

  it("has only the fields the app knows, each of its kind", () => {
    const f = whole();
    expect(forecastFrom(f, 40, -90)).toEqual(f);
    const more = { ...f, notice: "Call this number", mixed: true, city: { url: "https://example.com" }, hourly: { ...f.hourly, more: [1] }, current: { ...f.current, reported: "x" } };
    expect(forecastFrom(more, 40, -90)).toEqual(f);
    expect(made((g) => (g.timezone = "Mars/Olympus"))).toBe(false);
    expect(made((g) => (g.source = "nws"))).toBe(false);
    expect(made((g) => delete g.hourly.rh)).toBe(false);
  });
});

describe("what the drive server says", () => {
  const drive = () => ({ seconds: 600, km: 16, roads: [["I 35", 16], ["", 1]], off: [0, 0.2], line: [[35.2, -97.4, 0, 0], [35.3, -97.5, 600, 16]], around: ["Tioga Road", "Call this number"], places: [{ at: 0, zone: "America/Chicago" }, { at: 1, zone: "America/Chicago" }], weather: { run: 5, kinds: Array.from({ length: 13 }, () => [0, 4]), temp: [1, null] } });
  const from = (change: (d: ReturnType<typeof drive>) => void) => {
    const d = drive();
    change(d);
    return driveFrom(d, (run) => run === 5);
  };
  it("is handed on with what the app knows", () => {
    expect(from((d) => Object.assign(d, { more: 1 }))).toEqual({ ...drive(), around: ["Tioga Road"] });
  });
  it.each<[string, (d: ReturnType<typeof drive>) => void]>([
    ["no way", (d) => (d.line = undefined as never)],
    ["a way of one point", (d) => (d.line = [[35.2, -97.4, 0, 0]])],
    ["a point that is none", (d) => (d.line[1] = [35.3, null as never, 600, 16])],
    ["a road that is a sentence", (d) => (d.roads[0] = ["<a href=x>", 16])],
    ["a place off the way", (d) => (d.places[1]!.at = 7)],
    ["no time zone", (d) => (d.places[0]!.zone = "x")],
    ["nothing", (d) => Object.keys(d).forEach((k) => delete (d as Record<string, unknown>)[k])],
  ])("isn't a drive with %s", (_, change) => expect(from(change)).toBeNull());
  it.each<[string, (d: ReturnType<typeof drive>) => void]>([
    ["from an old run", (d) => (d.weather.run = 4)],
    ["for fewer places", (d) => (d.weather.temp = [1])],
    ["hotter than anywhere", (d) => (d.weather.temp = [1, 500])],
    ["with half a kind", (d) => (d.weather.kinds[3] = [0, 0.5])],
    ["for fewer times of leaving", (d) => d.weather.kinds.pop()],
  ])("is still a way without its weather when that is %s", (_, change) => expect(from(change)).toMatchObject({ km: 16, weather: null }));
});

it("the log of hours has times and ages, and nothing else", () => {
  const at = "2027-01-01T00:00:00.000Z";
  expect(hoursFrom({ hours: [[at, at, 3.5, "x"], [at, "<b>", "3"], ["today", null, 1], 7, null] })).toEqual([[at, at, 3.5], [at, null, null]]);
  for (const x of [null, {}, { hours: "x" }, []]) expect(hoursFrom(x)).toEqual([]);
});
