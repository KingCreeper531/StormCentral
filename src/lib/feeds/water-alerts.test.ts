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
const names = (...all: WeatherAlert[]) => waterAlertsNear(all, MONTEREY).alerts.map((a) => a.id);

describe("what is out for the water beside a town", () => {
  it("is that of the nearest zone, and a worse warning of one behind it", () => {
    expect(names(alert("Small Craft Advisory", 0.9), alert("Gale Watch", 0.9), alert("Small Craft Advisory", 4.7), alert("Storm Watch", 4.7))).toEqual(["Storm Watch 4.7", "Small Craft Advisory 0.9", "Gale Watch 0.9"]);
    expect(names(alert("Gale Watch", 0.9), alert("Gale Watch", 4.7))).toEqual(["Gale Watch 0.9"]);
    const both = waterAlertsNear([alert("Small Craft Advisory", 0.9), alert("Gale Warning", 4.7), alert("Storm Warning", 6)], MONTEREY);
    expect([both.alerts.map((a) => a.id), both.farther]).toEqual([["Storm Warning 6", "Small Craft Advisory 0.9"], ["Storm Warning 6"]]);
    // Not one that is no worse than what is out right there.
    expect(names(alert("Storm Warning", 0.9), alert("Gale Warning", 4.7), alert("Tropical Storm Warning", 4.7))).toEqual(["Storm Warning 0.9"]);
    expect(names(alert("Gale Warning", 4.7))).toEqual(["Gale Warning 4.7"]);
    expect(names(alert("Gale Warning", 9), alert("Storm Warning", 300))).toEqual([]);
  });
  it("is what goes on behind it when the nearest one's is over, the one that lasts longest first", () => {
    const H = 3_600_000;
    const timed = (event: string, km: number, from: number, to: number, o: Partial<WeatherAlert> = {}) => ({ ...alert(event, km), onset: new Date(Date.now() + from * H).toISOString(), ends: new Date(Date.now() + to * H).toISOString(), ...o }) as WeatherAlert;
    // Crescent City, California, on December 28, 2026.
    const both = waterAlertsNear([timed("Gale Warning", 0.9, -5, 2), timed("Hazardous Seas Warning", 5, 2, 20)], MONTEREY);
    expect([both.alerts.map((a) => a.event), both.farther]).toEqual([["Hazardous Seas Warning", "Gale Warning"], ["Hazardous Seas Warning 5"]]);
    expect(names(timed("Storm Warning", 0.9, -5, 2), timed("Storm Warning", 5, -5, 7))).toEqual(["Storm Warning 5", "Storm Warning 0.9"]);
    // Nothing new in one that is over sooner, or begins and ends within.
    expect(names(timed("Storm Warning", 0.9, -5, 7), timed("Gale Warning", 5, 1, 6), timed("Storm Warning", 6, -5, 3))).toEqual(["Storm Warning 0.9"]);
    // An earlier start counts too.
    expect(names(timed("Gale Warning", 0.9, 5, 9), timed("Gale Warning", 5, -1, 9))).toHaveLength(2);
    // Canada's have no times: beside one as bad for a day it says nothing more, beside a shorter one it comes second (Point Roberts, Washington).
    expect(names(timed("Gale Warning", 0.9, -5, 7), { ...alert("Gale Warning", 5), source: "eccc", ends: null, expires: "" })).toEqual(["Gale Warning 0.9", "Gale Warning 5"]);
    expect(names(timed("Gale Warning", 0.9, -5, 30), { ...alert("Gale Warning", 5), source: "eccc", ends: null, expires: "" })).toEqual(["Gale Warning 0.9"]);
  });
  it("leaves the land's own to its list, and what says nothing of being out there", () => {
    expect(names(alert("Coastal Flood Advisory", 0), alert("High Wind Warning", 0), alert("Low Water Advisory", 0.9), alert("Marine Weather Statement", 0.9))).toEqual([]);
  });
  it("has a thunderstorm at sea too, whichever zone it's in", () => {
    expect(names(alert("Small Craft Advisory", 0.9), alert("Special Marine Warning", 6, 45))).toEqual(["Special Marine Warning 6", "Small Craft Advisory 0.9"]);
  });
  it("never loses the line when a small craft advisory becomes a tropical storm's or a hurricane's warning", () => {
    for (const event of ["Tropical Storm Warning", "Tropical Storm Watch", "Hurricane Warning", "Hurricane Watch", "Typhoon Warning", "Hurricane Force Wind Warning"]) expect(names(alert(event, 0.9)), event).toEqual([`${event} 0.9`]);
    expect(names(alert("Tropical Storm Warning", 0.9), alert("Small Craft Advisory", 6))).toEqual(["Tropical Storm Warning 0.9"]);
    // Inland a county line is near, and no water.
    const norman = { lat: 35.22, lon: -97.44 };
    const box = { type: "Polygon", coordinates: [[[-97.4, 35], [-97, 35], [-97, 35.5], [-97.4, 35.5], [-97.4, 35]]] } as WeatherAlert["geometry"];
    expect(waterAlertsNear([{ ...alert("Tropical Storm Warning", 1), geometry: box }], norman).alerts).toEqual([]);
  });
  it("has fog and smoke over the water, not the land's next door", () => {
    expect(names({ ...alert("Dense Fog Advisory", 0.9), atSea: true }, { ...alert("Dense Smoke Advisory", 0.9), atSea: true })).toHaveLength(2);
    expect(names(alert("Dense Fog Advisory", 0.9))).toEqual([]);
  });
  it("sends no outlines", () => {
    expect(waterAlertsNear([alert("Small Craft Advisory", 0.9)], MONTEREY).alerts[0]!.geometry).toBeNull();
  });
  it("answers nothing at all while nobody can say", async () => {
    const ask = (now: object) => ((held.now = now), waterAlertsFeed.load(new URLSearchParams({ lat: "36.6", lon: "-121.894" })));
    const alerts = [alert("Small Craft Advisory", 0.9)];
    expect((await ask({ alerts, missing: [] })).alerts).toHaveLength(1);
    for (const now of [{ alerts: [], missing: null }, { alerts, missing: [], asOf: Date.now() - 11 * 60_000 }]) await expect(ask(now), JSON.stringify(now).slice(0, 40)).rejects.toThrow();
  });
  it("says that one may be missing while its outline is, where it can be the place's", async () => {
    const ask = async (unseen: object[], at = MONTEREY) => ((held.now = { alerts: [alert("Small Craft Advisory", 0.9)], missing: ["x"], unseen }), (await waterAlertsFeed.load(new URLSearchParams({ lat: `${at.lat}`, lon: `${at.lon}` }))).partial);
    const gale = { event: "Gale Warning", office: "MTR" };
    expect(await ask([gale])).toBe(true);
    expect(await ask([{ event: "Dense Fog Advisory", office: "MTR", atSea: true }])).toBe(true);
    expect(await ask([{ ...gale, office: "" }])).toBe(true);
    // Another coast's, the land's, or an office's without waters.
    for (const other of [{ ...gale, office: "BOX" }, { event: "Heat Advisory", office: "MTR" }, { event: "Tropical Storm Warning", office: "RAH" }]) expect(await ask([other]), other.office).toBeUndefined();
    expect(await ask([gale], { lat: 35.22, lon: -97.44 })).toBeUndefined();
    // Over the date line, and in the offices' longer names.
    expect(await ask([{ ...gale, office: "AFC" }], { lat: 52.84, lon: 173.18 })).toBe(true);
    expect(await ask([{ ...gale, office: "TJSJ" }], { lat: 18.47, lon: -66.11 })).toBe(true);
    expect(await ask([{ ...gale, office: "NSTU" }], { lat: -14.28, lon: -170.7 })).toBe(true);
  });
});
