import { describe, expect, it } from "vitest";
import type { Forecast } from "@/lib/api/open-meteo";
import { creditText } from "./forecast-credit";

const at = (f: Partial<Forecast>) => creditText({ lat: 35.2, lon: -97.4, us: true, ...f } as Forecast);

describe("the credit under the forecast", () => {
  it("names Open-Meteo and its licence, the National Blend where it's in, and what was changed", () => {
    expect(at({ blended: true })).toMatch(/with NOAA's National Blend; combined and adjusted/); // Canada
    expect(at({ mixed: true })).toMatch(/^\{openMeteo\}, \{licence\}, with NOAA's National Blend; combined and adjusted/);
    expect(at({ source: "gfs" })).toMatch(/National Blend; adjusted by/);
    expect(at({ source: "ecmwf" })).toBe("{openMeteo}, {licence}");
    expect(at({ us: false, lat: 48.9, lon: 2.4 })).toBe("{openMeteo}, {licence}");
  });
  it("says that it fills the gaps in Google's forecast", () => {
    expect(at({ source: "google" })).toBe("Google's forecast, with gaps filled from {name}, {licence}");
  });
  it("names Environment Canada and its license, as that asks", () => {
    expect(at({ source: "eccc", us: false, lat: 43.7, lon: -79.4 })).toBe("Data source: {canada} ({license})");
  });
  it("isn't there for the National Weather Service's own", () => {
    expect(at({ source: "nws" })).toBeNull();
  });
});
