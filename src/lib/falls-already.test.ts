import { expect, it } from "vitest";
import type { AirportNow } from "./aviation/now";
import { destination } from "./geo";
import { fallsAlready } from "./only-rain";

const NOW = Date.parse("2026-12-29T02:30:00Z");
const HERE = { lat: 44.48, lon: -73.21 };
const airport = (falls: string, { km = 5, min = 10, ...o }: { km?: number; min?: number; elevM?: number } = {}): AirportNow => ({ id: "KBTV", town: "Burlington", ...destination(HERE, 90, km), at: NOW - min * 60_000, falls, ...o });
const wet = (...airports: AirportNow[]) => fallsAlready(airports, HERE, 60, NOW);

it("rain or snow falls at a place already by the nearest airport's report", () => {
  for (const falls of ["-RA", "SN", "+RASN", "FZDZ", "-RA BR", "TSRA", "PL", "UP"]) expect(wet(airport(falls)), falls).toBe(true);
  // Thunder alone doesn't wet anybody, and hail is more than that.
  for (const falls of ["", "TS", "GS", "-RAGS", "TSGRRA", "GR -RA"]) expect(wet(airport(falls)), falls).toBe(false);
  // The nearest speaks, in whatever order they come.
  expect(wet(airport("-RA", { km: 12 }), airport("", { km: 4 }))).toBe(false);
  expect(wet(airport("", { km: 12 }), airport("-RA", { km: 4 }))).toBe(true);
});

it("isn't known without a report that is near, new and from about its height", () => {
  expect(fallsAlready(undefined, HERE, 60, NOW)).toBeUndefined();
  expect(wet()).toBeUndefined();
  expect(wet(airport("-RA", { km: 21 }))).toBeUndefined();
  expect(wet(airport("-RA", { min: 76 }))).toBeUndefined();
  expect(wet(airport("-SN", { elevM: 1200 }))).toBeUndefined();
  // Until the next one is here, a report of the last hour counts.
  expect(wet(airport("-RA", { min: 74 }))).toBe(true);
  // Whose height nobody knows isn't left out.
  expect(fallsAlready([airport("-SN", { elevM: 1200 })], HERE, undefined, NOW)).toBe(true);
});
