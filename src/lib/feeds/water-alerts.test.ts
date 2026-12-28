// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { WeatherAlert } from "../api/types";
import { waterAlertsFeed, waterAlertsNear } from "./water-alerts";

const held = vi.hoisted(() => ({ now: {} as object }));
vi.mock("./hazards", () => ({ loadNws: async () => held.now }));

const MONTEREY = { lat: 36.6, lon: -121.894 };
/** A zone whose near edge is `km` north of the town. */
const zone = (km: number) => {
  const [s, n] = [MONTEREY.lat + km / 111.2, MONTEREY.lat + km / 111.2 + 0.3];
  return { type: "Polygon", coordinates: [[[-122.3, s], [-121.5, s], [-121.5, n], [-122.3, n], [-122.3, s]]] } as WeatherAlert["geometry"];
};
const alert = (event: string, km: number, rank = 6) => ({ id: `${event} ${km}`, event, rank, geometry: zone(km) }) as WeatherAlert;
const names = (...all: WeatherAlert[]) => waterAlertsNear(all, MONTEREY).map((a) => a.id);

describe("what is out for the water beside a town", () => {
  it("is that of the nearest zone, all of it, and nothing a farther one has", () => {
    expect(names(alert("Small Craft Advisory", 0.9), alert("Gale Watch", 0.9), alert("Gale Warning", 4.7))).toEqual(["Small Craft Advisory 0.9", "Gale Watch 0.9"]);
    expect(names(alert("Gale Warning", 4.7))).toEqual(["Gale Warning 4.7"]);
    expect(names(alert("Gale Warning", 9), alert("Storm Warning", 300))).toEqual([]);
  });
  it("leaves the land's own to its list, and what says nothing of being out there", () => {
    expect(names(alert("Coastal Flood Advisory", 0), alert("High Wind Warning", 0), alert("Low Water Advisory", 0.9), alert("Marine Weather Statement", 0.9))).toEqual([]);
  });
  it("has a thunderstorm at sea too, whichever zone it's in", () => {
    expect(names(alert("Small Craft Advisory", 0.9), alert("Special Marine Warning", 6, 45))).toEqual(["Special Marine Warning 6", "Small Craft Advisory 0.9"]);
  });
  it("sends no outlines", () => {
    expect(waterAlertsNear([alert("Small Craft Advisory", 0.9)], MONTEREY)[0]!.geometry).toBeNull();
  });
  it("answers nothing at all while nobody can say", async () => {
    const ask = (now: object) => ((held.now = now), waterAlertsFeed.load(new URLSearchParams({ lat: "36.6", lon: "-121.894" })));
    const alerts = [alert("Small Craft Advisory", 0.9)];
    expect((await ask({ alerts, missing: [] })).alerts).toHaveLength(1);
    for (const now of [{ alerts: [], missing: null }, { alerts: [], missing: ["a", "b"] }, { alerts, missing: ["a"] }, { alerts, missing: [], asOf: Date.now() - 11 * 60_000 }]) await expect(ask(now), JSON.stringify(now).slice(0, 40)).rejects.toThrow();
  });
});
