import { describe, expect, it } from "vitest";
import { FORECAST_SOURCE_IDS, goneSource, isForecastSourceId, modelToday } from "./forecast-source-ids";
import { FORECAST_SOURCES, mayServe, sourcesFor } from "./forecast-sources";

describe("forecast sources", () => {
  it("has a name and a sentence for every id", () => {
    expect(FORECAST_SOURCES.map((s) => s.id).sort()).toEqual([...FORECAST_SOURCE_IDS].sort());
    for (const s of FORECAST_SOURCES) expect(s.note).toMatch(/\.$/);
  });

  it("shows first what's good at a place", () => {
    expect(sourcesFor(39.74, -104.98, true)).toEqual(["auto", "own", "ecmwf", "icon", "nbm", "gfs"]); // Denver
    expect(sourcesFor(43.65, -79.38, false)).toEqual(["auto", "ecmwf", "icon", "gem", "gfs"]); // Toronto
    expect(sourcesFor(48.86, 2.35, false)).toEqual(["auto", "ecmwf", "icon", "meteofrance"]); // Paris
    expect(sourcesFor(51.51, -0.13, false)).toContain("ukmo"); // London
    expect(sourcesFor(53.35, -6.26, false)).toContain("ukmo"); // Dublin
    expect(sourcesFor(61.22, -149.9, false)).toEqual(["auto", "ecmwf", "icon", "gfs"]); // Anchorage
    expect(sourcesFor(21.31, -157.86, false)).toContain("gfs"); // Honolulu
    expect(sourcesFor(13.47, 144.79, false)).toContain("gfs"); // Guam
    expect(sourcesFor(58.3, -134.42, false)).toEqual(["auto", "ecmwf", "icon", "gfs"]); // Juneau
    expect(sourcesFor(54.31, -130.32, false)).toContain("gem"); // Prince Rupert
    expect(sourcesFor(35.68, 139.69, false)).toEqual(["auto", "ecmwf", "icon"]); // Tokyo
    // The outline isn't here yet: as in the US, where most people are.
    expect(sourcesFor(42.3, -83, null)).toContain("nbm");
  });

  it("leaves out what has nothing there", () => {
    const nbm = FORECAST_SOURCES.find((s) => s.id === "nbm")!;
    const own = FORECAST_SOURCES.find((s) => s.id === "own")!;
    expect(mayServe(nbm, 48.86, 2.35, false)).toBe(false);
    expect(mayServe(nbm, 43.65, -79.38, false)).toBe(true); // the Blend reaches over southern Canada
    expect(mayServe(own, 43.65, -79.38, false)).toBe(false);
    expect(mayServe(FORECAST_SOURCES.find((s) => s.id === "gem")!, 35, 139, false)).toBe(true);
  });

  it("knows the ones that left the list", () => {
    expect(isForecastSourceId("jma")).toBe(false);
    expect(goneSource("jma")).toBe("JMA");
    expect(goneSource("noaa_ai")).toBe("NOAA AI");
    expect(goneSource("ecmwf")).toBeNull();
    expect(goneSource("toString")).toBeNull();
    expect(goneSource(undefined)).toBeNull();
    // What an older app stored for the widget and the background check.
    expect(modelToday("ncep_aigfs025")).toBe("");
    expect(modelToday("jma_seamless")).toBe("");
    expect(modelToday("ecmwf_ifs025")).toBe("ecmwf_ifs");
    expect(modelToday("icon_seamless")).toBe("icon_seamless");
    expect(modelToday("")).toBe("");
    // Nothing the list offers is taken for an old one.
    for (const s of FORECAST_SOURCES) if (s.model) expect(modelToday(s.model)).toBe(s.model);
  });
});
