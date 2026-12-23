import { describe, expect, it } from "vitest";
import type { StormMotion, WeatherAlert } from "../api/types";
import type { StormCell } from "../feeds/storm-cells";
import { airEstimate } from "./estimate";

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
  it("says nothing without a storm to follow, after the warning's end, or for a flood", () => {
    expect(airEstimate({ lead, motion: null, cells: [], place: CULBERTSON, towns, now: NOW })).toBeNull();
    expect(airEstimate({ lead: { ...lead, ends: "2019-05-17T22:43:00Z" }, motion, cells: [cell], place: CULBERTSON, towns, now: NOW })).toBeNull();
    expect(airEstimate({ lead: { ...lead, event: "Flash Flood Warning" }, motion, cells: [cell], place: CULBERTSON, towns, now: NOW })).toBeNull();
  });
});
