import { describe, expect, it } from "vitest";
import type { RiverSite } from "./api/types";
import type { WaterTempsResponse } from "./science/water-gauges";
import { waterHere } from "./water-here";

const NOW = Date.UTC(2026, 11, 24, 12);
const place = { name: "Norman, OK", lat: 35.22, lon: -97.44 };
const usgs = (id: string, km: number, tempC: number | null, hours = 1, change24h: number | null = 0) =>
  ({
    id, name: id, lat: place.lat + km / 111.2, lon: place.lon, distanceKm: km, gageHeight: null,
    waterTemp: tempC == null ? null : { latest: tempC, latestTime: new Date(NOW - hours * 3_600_000).toISOString() },
    discharge: { change24h },
  }) as unknown as RiverSite;
const listed = (km: number, tempC: number) => ({ id: "L", name: "listed", kind: "river" as const, km, tempC, at: NOW - 3_600_000 });
const NONE: WaterTempsResponse = { gauges: [], leftOut: [] };
const from = (sites: RiverSite[], temps: WaterTempsResponse | undefined = NONE, picked?: string) =>
  waterHere({ place, temps, sites, picks: picked ? [{ id: picked, lat: place.lat, lon: place.lon }] : [], now: NOW });

describe("what the gauges say of the water at a place", () => {
  const [near, far] = [usgs("near", 5, 9), usgs("far", 30, 7)];
  it("is by the picked gauge, then by the list of those that work, then by USGS's own", () => {
    expect(from([near, far], { gauges: [listed(20, 8)] }, "far").water).toMatchObject({ name: "far", km: null });
    expect(from([near, far], { gauges: [listed(20, 8)] }).water).toMatchObject({ name: "listed", km: 20 });
    expect(from([near, far]).water).toMatchObject({ name: "near", km: 5, tempC: 9 });
    expect(from([]).water).toBeNull();
  });
  it("never comes from a gauge that the list leaves out, picked or not, nor while nobody can tell which those are", () => {
    // The weather service has the same gauge a few hundred meters off.
    const temps: WaterTempsResponse = { gauges: [], leftOut: [[near.lat + 0.004, near.lon]] };
    expect(from([near, far], temps).water?.name).toBe("far");
    expect(from([near, far], temps, "near").water?.name).toBe("far");
    expect(from([near], temps).water).toBeNull();
    expect(waterHere({ place, temps: undefined, sites: [near], picks: [], now: NOW }).water).toBeNull();
  });
  it("isn't more than 6 hours old", () => {
    expect(from([usgs("old", 5, 9, 7), far]).water?.name).toBe("far");
    expect(from([usgs("old", 5, 9, 7)], NONE, "old").water).toBeNull();
  });
  it("has the flow of the gauge the page shows", () => {
    const [a, b] = [usgs("a", 5, null, 1, 0.4), usgs("b", 9, null, 1, -0.02)];
    expect(from([a, b])).toMatchObject({ site: a, flowChange24h: 0.4 });
    expect(from([a, b], NONE, "b")).toMatchObject({ site: b, flowChange24h: -0.02 });
    expect(from([])).toMatchObject({ site: null, flowChange24h: null });
  });
});
