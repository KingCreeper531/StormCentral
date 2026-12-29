import { expect, it } from "vitest";
import type { CityPage } from "./canada-city";
import { fallsBy, parseStation } from "./canada-station";

const now = Date.parse("2026-12-28T09:14:00Z");
const deerLake = { lat: 49.18, lon: -57.42 };
/** As the page of Deer Lake was on that morning, when Daily said "Dry all day". */
const page = (condition: string, timestamp = "2026-12-28T09:00:00Z"): CityPage => ({
  properties: { currentConditions: { condition: { en: condition }, timestamp: { en: timestamp }, station: { value: { en: "Deer Lake Airport" }, lat: { en: "49.21N" }, lon: { en: "57.39W" } } } },
});

it("a Canadian station's words are a weather code when something falls there", () => {
  const words = {
    "Light Snow": 71, Snow: 73, "Heavy Snow": 75, "Light Rain": 61, Rain: 63, Rainshower: 81, "Light Rainshower": 80, "Light Snowshower": 85, "Light Freezing Rain": 66, "Freezing Drizzle": 56,
    "Light Drizzle": 51, "Rain and Snow": 68, "Light Snow and Blowing Snow": 71, "Light Snow and Drifting Snow": 71, Thunderstorm: 95, "Thunderstorm with light rainshowers": 95, "Snow Grains": 77,
  };
  expect(Object.fromEntries(Object.keys(words).map((w) => [w, fallsBy(w)?.code]))).toEqual(words);
  expect(fallsBy("Ice Pellets")).toEqual({ code: null, what: "Ice pellets" });
  expect(fallsBy("Light Snow, Thunderstorm Nearby")?.code).toBe(71);
  for (const w of ["Mostly Cloudy", "Blowing Snow", "Drifting Snow", "Light Drifting Snow", "Mist", "Recent Snow", "Distant Precipitation", "Showers in Vicinity", "Cloudy, Showers Nearby", "Ice Crystals", "Sunny", ""]) expect([w, fallsBy(w)]).toEqual([w, null]);
});

it("has its own air with it, where the page has it", () => {
  const own = (value: unknown) => {
    const p = page("Light Snow") as { properties: { currentConditions: object } };
    return parseStation({ properties: { currentConditions: { ...p.properties.currentConditions, temperature: { value: { en: value } } } } } as CityPage, deerLake, now)?.tempC;
  };
  expect([own(0.4), own(-3), own(""), own(undefined)]).toEqual([0.4, -3, undefined, undefined]);
});

it("counts when it's near, and never from ahead", () => {
  expect(parseStation(page("Light Snow"), deerLake, now)).toEqual({ what: "Light snow", code: 71, name: "Deer Lake Airport", lat: 49.21, lon: -57.39, km: expect.closeTo(4, 0), at: Date.parse("2026-12-28T09:00:00Z") });
  expect(parseStation(page("Light Snow"), { lat: 49.5, lon: -57.4 }, now)).toBeNull();
  expect(parseStation(page("Light Snow", "2026-12-28T10:00:00Z"), deerLake, now)).toBeNull();
  expect(parseStation(page("Light Snow", ""), deerLake, now)).toBeNull();
  expect(parseStation(page("Cloudy"), deerLake, now)).toBeNull();
  expect(parseStation({ properties: {} }, deerLake, now)).toBeNull();
});
