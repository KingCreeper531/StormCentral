import { describe, expect, it } from "vitest";
import type { Forecast } from "@/lib/api/open-meteo";
import { creditText } from "./forecast-credit";

const at = (f: Partial<Forecast>) => creditText({ lat: 35.2, lon: -97.4, us: true, ...f } as Forecast);

describe("the credit under the forecast", () => {
  it("names Open-Meteo and its licence, the National Blend where it's in, and what was changed", () => {
    expect(at({ mixed: true })).toMatch(/^\{openMeteo\}, \{licence\}, with NOAA's National Blend; combined and adjusted/);
    expect(at({ source: "gfs" })).toMatch(/National Blend; adjusted by/);
    expect(at({ source: "ecmwf" })).toBe("{openMeteo}, {licence}");
    expect(at({ us: false, lat: 48.9, lon: 2.4 })).toBe("{openMeteo}, {licence}");
  });
  it("names the models that are mixed in in Europe", () => {
    expect(at({ mixed: "europe", us: false })).toMatch(/ECMWF's IFS and AIFS and the German Weather Service's ICON; temperatures combined and adjusted/);
  });
  it("says that it fills the gaps in Google's forecast", () => {
    expect(at({ source: "google" })).toBe("Google's forecast, with gaps filled from {name}, {licence}");
  });
  it("isn't there for the National Weather Service's own", () => {
    expect(at({ source: "nws" })).toBeNull();
  });
});
