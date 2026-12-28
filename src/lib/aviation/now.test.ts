import { describe, expect, it } from "vitest";
import { reportsNear, townOf, type AirportNow } from "./now";

describe("what the nearest airports report", () => {
  const now = Date.parse("2026-12-24T15:00:00Z");
  const place = { lat: 46.8, lon: -92.1 };
  /** `north`: km north of the place. */
  const airport = (id: string, north: number, falls = "", minutes = 10): AirportNow => ({ id, town: null, lat: place.lat + north / 111.2, lon: place.lon, at: now - minutes * 60_000, falls });
  const near = (...airports: AirportNow[]) => reportsNear(airports, place, now);

  it("goes by the nearest that counts: 40 km, an hour, and nothing from ahead", () => {
    expect(near(airport("KAAA", 30), airport("KBBB", 12, "-SN")).nearest).toMatchObject({ airport: { id: "KBBB" }, deg: 0, minutes: 10, falls: { code: "-SN" } });
    expect(near(airport("KAAA", 30, "-SN"), airport("KBBB", 12)).nearest).toMatchObject({ airport: { id: "KBBB" }, falls: null });
    for (const minutes of [61, -11, -1440]) expect(near(airport("KAAA", 30), airport("KBBB", 12, "-SN", minutes)).nearest?.airport.id).toBe("KAAA");
    expect(near(airport("KBBB", 12, "-SN", -5)).nearest).toMatchObject({ minutes: 0 });
    expect(near(airport("KAAA", 41, "-FZRA"))).toEqual({ nearest: null, ice: null, falling: [] });
    expect(reportsNear(undefined, place, now)).toEqual({ nearest: null, ice: null, falling: [] });
  });

  it("asks the three nearest for freezing rain, and a little longer", () => {
    expect(near(airport("KAAA", 5, "SN -FZRA"))).toMatchObject({ nearest: { falls: { descriptor: "FZ", phenomena: ["RA"] } }, ice: { airport: { id: "KAAA" } } });
    const three = [airport("KAAA", 5, "-SN"), airport("KBBB", 12), airport("KCCC", 20, "-FZDZ")];
    expect(near(...three)).toMatchObject({ nearest: { airport: { id: "KAAA" } }, ice: { airport: { id: "KCCC" } } });
    expect(near(airport("KDDD", 15), ...three).ice).toBeNull();
    expect(near(airport("KAAA", 5, "-FZRA", 74))).toMatchObject({ nearest: null, ice: { airport: { id: "KAAA" } } });
    expect(near(airport("KAAA", 5, "-FZRA", 76)).ice).toBeNull();
  });

  it("names the town, not the airport, and no other town", () => {
    expect(["Oklahoma City/Will Rogers Wld, OK, US", "Duluth Intl, MN, US", "St Cloud Rgnl, MN, US", "", null].map(townOf)).toEqual(["Oklahoma City", "Duluth", "St Cloud", null, null]);
    expect(["Orange County, CA, US", "Lake County Muni, IL, US", "Boone Co, KY, US", "Smith Mem, KS, US", "Tinker AFB, OK, US"].map(townOf)).toEqual(["Orange County", "Lake County", "Boone County", null, "Tinker AFB"]);
  });
});
