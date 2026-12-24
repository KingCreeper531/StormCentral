import { describe, expect, it } from "vitest";
import { nearestReport, townOf, type AirportNow } from "./now";

describe("what the nearest airport reports", () => {
  const now = Date.parse("2026-12-24T15:00:00Z");
  const place = { lat: 46.8, lon: -92.1 };
  /** `north`: km north of the place. */
  const airport = (id: string, north: number, falls = "", minutes = 10): AirportNow => ({ id, town: null, lat: place.lat + north / 111.2, lon: place.lon, at: now - minutes * 60_000, falls });

  it("goes by the nearest that counts: 40 km, and 75 minutes", () => {
    expect(nearestReport([airport("KAAA", 30), airport("KBBB", 12, "-SN")], place, now)).toMatchObject({ airport: { id: "KBBB" }, deg: 0, falls: { code: "-SN" } });
    expect(nearestReport([airport("KAAA", 30, "-SN"), airport("KBBB", 12)], place, now)).toMatchObject({ airport: { id: "KBBB" }, falls: null });
    expect(nearestReport([airport("KAAA", 30), airport("KBBB", 12, "-SN", 76)], place, now)?.airport.id).toBe("KAAA");
    expect(nearestReport([airport("KAAA", 41, "-SN")], place, now)).toBeNull();
    expect(nearestReport(undefined, place, now)).toBeNull();
  });

  it("tells ice before snow", () => {
    expect(nearestReport([airport("KAAA", 5, "SN -FZRA")], place, now)?.falls).toMatchObject({ descriptor: "FZ", phenomena: ["RA"] });
  });

  it("names the town, not the airport", () => {
    expect(["Oklahoma City/Will Rogers Wld, OK, US", "Duluth Intl, MN, US", "Falls Intl, MN, US", "St Cloud Rgnl, MN, US", "", null].map(townOf)).toEqual(["Oklahoma City", "Duluth", "Falls", "St Cloud", null, null]);
  });
});
