import { describe, expect, it } from "vitest";
import type { StormMotion, WeatherAlert } from "../api/types";
import type { StormCell } from "../feeds/storm-cells";
import { airEstimate, arrowOver } from "./estimate";

const NOW = Date.parse("2019-05-17T22:40:00Z");
const lead: Pick<WeatherAlert, "event" | "geometry" | "ends" | "expires"> = {
  event: "Tornado Warning",
  ends: "2019-05-17T23:00:00Z",
  expires: "2019-05-17T23:00:00Z",
  geometry: { type: "Polygon", coordinates: [[[-100.87, 40.01], [-100.99, 40.08], [-100.76, 40.33], [-100.54, 40.2], [-100.87, 40.01]]] },
};
const CULBERTSON = { name: "Culbertson", lat: 40.2292, lon: -100.8382 };
const towns = [
  { ...CULBERTSON, size: 2 },
  { name: "McCook", lat: 40.2006, lon: -100.6256, size: 1 },
  { name: "Cambridge", lat: 40.282, lon: -100.1661, size: 1 },
];
const cell = { id: "GLD-A1", radar: "GLD", stormId: "A1", lat: 40.12, lon: -100.94, time: "2019-05-17T22:38:00Z", hailProb: 100, severeHailProb: 90, maxHailIn: 2, meso: 8, tvs: null, vil: 60, maxDbz: 65, topKft: 45, motion: { fromDeg: 215, speedKt: 45 } } as StormCell;
const motion: StormMotion = { time: "2019-05-17T22:37:00Z", headingDeg: 46, speedKt: 25, positions: [[-100.85, 40.09]] };

describe("our estimate for the leading storm", () => {
  it("goes from the tracked storm to the place on air", () => {
    const e = airEstimate({ lead, motion, cells: [cell], place: CULBERTSON, towns, now: NOW })!;
    expect(e.name).toBe("Culbertson");
    expect(e.at - NOW).toBeGreaterThan(5 * 60_000);
    expect(e.at - NOW).toBeLessThan(15 * 60_000);
    // From where the radar last saw it, as that's where the rain on screen is.
    expect(e.from).toEqual({ lat: cell.lat, lon: cell.lon });
  });
  it("goes to the place on air also where the map's dot of the same town is reached a little sooner or later", () => {
    const area = { type: "Polygon" as const, coordinates: [[[-97.85, 35.05], [-97.0, 35.0], [-97.0, 35.45], [-97.85, 35.45], [-97.85, 35.05]]] };
    const east: StormMotion = { time: new Date(NOW).toISOString(), headingDeg: 90, speedKt: 30, positions: [[-97.8, 35.24]] };
    const place = { name: "Norman", lat: 35.2226, lon: -97.4395 };
    const tracked = { ...cell, lat: 35.24, lon: -97.8, time: new Date(NOW).toISOString(), motion: { fromDeg: 270, speedKt: 30 } } as StormCell;
    for (const lon of [-97.445, -97.434])
      for (const cells of [[], [tracked]]) {
        const map = [{ name: "Moore", lat: 35.339, lon: -97.487, size: 1 }, { name: "Norman", lat: 35.2226, lon, size: 1 }];
        expect(airEstimate({ lead: { ...lead, geometry: area, ends: "2019-05-17T23:40:00Z" }, motion: east, cells, place, towns: map, now: NOW }), `${lon} ${cells.length}`).toMatchObject({ name: "Norman", to: { lon: place.lon } });
      }
  });
  it("names a town in the warning when the storm isn't heading for the place", () => {
    const place = { name: "Denver", lat: 39.74, lon: -104.99 };
    expect(airEstimate({ lead, motion, cells: [cell], place, towns, now: NOW })?.name).toBe("Culbertson");
    expect(airEstimate({ lead, motion, cells: [], place: null, towns: [towns[2]!], now: NOW })).toBeNull();
  });
  it("uses the warning's own motion when the radar tracks no storm there", () => {
    const far = { ...cell, lat: 38, lon: -98 };
    const e = airEstimate({ lead: { ...lead, ends: "2019-05-17T23:30:00Z" }, motion, cells: [far], place: null, towns, now: NOW })!;
    expect(["Culbertson", "McCook"]).toContain(e.name);
    expect(e.from.lat).toBeGreaterThan(40.09);
  });
  it("draws no arrow to a town beside the storm's way, but to the next one on it", () => {
    // Heading east from here; one town 2 km ahead and 7 km to the side, another straight ahead.
    const east: StormMotion = { time: new Date(NOW).toISOString(), headingDeg: 90, speedKt: 30, positions: [[-100.8, 40.15]] };
    const beside = { name: "Beside", lat: 40.215, lon: -100.77, size: 1 };
    const onward = { name: "Onward", lat: 40.16, lon: -100.7, size: 2 };
    const at = (towns: (typeof beside)[], cells: StormCell[] = []) => airEstimate({ lead, motion: east, cells, place: null, towns, now: NOW })?.name;
    expect(at([beside, onward])).toBe("Onward");
    expect(at([beside])).toBeUndefined();
    // The same from the radar's own track, where the warning's line has nothing either.
    const tracked = { ...cell, lat: 40.15, lon: -100.8, motion: { fromDeg: 270, speedKt: 30 } } as StormCell;
    expect(at([beside], [tracked])).toBeUndefined();
    expect(at([beside, onward], [tracked])).toBe("Onward");
  });
  it("says any minute in the warned area, and for a place outside it only when it's near", () => {
    const east: StormMotion = { time: new Date(NOW).toISOString(), headingDeg: 90, speedKt: 30, positions: [[-100.8, 40.15]] };
    const long = { ...lead, ends: "2019-05-17T23:40:00Z" };
    const soon = (lon: number) => airEstimate({ lead: long, motion: east, cells: [], place: { name: "Here", lat: 40.15, lon }, towns: [], now: NOW })?.soon;
    expect(soon(-100.7)).toBe(true);
    // Beyond the outline: 23 and 46 minutes ahead.
    expect(soon(-100.55)).toBe(true);
    expect(soon(-100.3)).toBe(false);
  });
  it("says any minute in the warned area for a storm the radar tracks too, and its time beyond it", () => {
    const tracked = { ...cell, lat: 40.15, lon: -100.8, time: new Date(NOW).toISOString(), motion: { fromDeg: 270, speedKt: 30 } } as StormCell;
    const long = { ...lead, ends: "2019-05-17T23:40:00Z" };
    const e = (lon: number) => airEstimate({ lead: long, motion: null, cells: [tracked], place: { name: "Here", lat: 40.15, lon }, towns: [], now: NOW });
    expect(e(-100.7)).toMatchObject({ cell: "GLD-A1", soon: true });
    expect(e(-100.5)).toMatchObject({ cell: "GLD-A1", soon: false });
  });
  it("has no place over an hour that's still to come", () => {
    expect([arrowOver({}), arrowOver(undefined), arrowOver({ forecast: true })]).toEqual([true, true, false]);
  });
  it("says nothing without a storm to follow, after the warning's end, or for a flood", () => {
    expect(airEstimate({ lead, motion: null, cells: [], place: CULBERTSON, towns, now: NOW })).toBeNull();
    expect(airEstimate({ lead: { ...lead, ends: "2019-05-17T22:43:00Z" }, motion, cells: [cell], place: CULBERTSON, towns, now: NOW })).toBeNull();
    expect(airEstimate({ lead: { ...lead, event: "Flash Flood Warning" }, motion, cells: [cell], place: CULBERTSON, towns, now: NOW })).toBeNull();
  });
});
