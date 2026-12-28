import { expect, it } from "vitest";
import { sees } from "./eyes";
import { sightOf } from "./sight";

it("doesn't count what's taken out of Canada's picture as seen: NOAA's picture leads there, and may be missing", () => {
  const [canada, both] = [sightOf([sees({ abroad: "eccc" })]), sightOf([sees({ abroad: "eccc" }), sees({ area: "conus" })])];
  // Fort McMurray is past NOAA's edge at 55° north, 80 km further south isn't.
  expect(canada({ lat: 56.73, lon: -111.38 })).toBeGreaterThan(0);
  expect(canada({ lat: 54.6, lon: -110.2 })).toBeLessThan(0);
  expect(canada({ lat: 53, lon: -113.5 })).toBeLessThan(0);
  expect(both({ lat: 53, lon: -113.5 })).toBeGreaterThan(0);
  // Newfoundland lies east of that picture.
  expect(canada({ lat: 47.56, lon: -52.71 })).toBeGreaterThan(0);
  // West of it NOAA's box goes on, but only Canada's radar sees something there, and not the Gulf beyond.
  const noaa = sightOf([sees({ area: "conus" })]);
  expect(noaa({ lat: 49, lon: -60.6 })).toBeLessThan(0);
  expect(canada({ lat: 49, lon: -60.6 })).toBeGreaterThan(0);
  expect(canada({ lat: 49, lon: -62.5 })).toBeLessThan(0);
  // And south of Spirit River's radar, but not over Edmonton, whose radar is in NOAA's picture.
  expect(canada({ lat: 54.7, lon: -118.5 })).toBeGreaterThan(0);
  expect(canada({ lat: 53.5, lon: -113.5 })).toBeLessThan(0);
});
