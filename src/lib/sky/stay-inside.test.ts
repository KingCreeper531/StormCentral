import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "../api/types";
import type { StormCell } from "../feeds/storm-cells";
import { destination } from "../geo";
import { stayInside } from "./stay-inside";

const NOW = Date.parse("2026-05-17T22:45:00Z");
const place = { lat: 40.4, lon: -100.6 };
const alert = (event: string) => ({ id: event, event, tags: [], severity: "Severe", source: "nws", ends: null, expires: new Date(NOW + 1_800_000).toISOString(), geometry: null, rank: 100 }) as unknown as WeatherAlert;
const cell = (miles: number, more: Partial<StormCell> = {}) => ({ id: "GLD-N1", time: new Date(NOW - 6 * 60_000).toISOString(), ...destination(place, 220, miles * 1.609), maxDbz: 60, tvs: null, meso: null, maxHailIn: null, severeHailProb: null, motion: null, ...more }) as StormCell;
const ask = (list: WeatherAlert[], cells: StormCell[]) => stayInside({ alerts: { list, at: NOW }, storms: { cells, at: NOW }, place, now: NOW });

describe("when the camera must not start", () => {
  it("stays shut under a warning that calls people inside", () => {
    expect(ask([alert("Tornado Warning")], [])).toBe("cover");
    expect(ask([alert("Extreme Wind Warning")], [])).toBe("cover");
    expect(ask([alert("Severe Thunderstorm Warning")], [])).toBe("warning");
    expect(ask([alert("Flash Flood Warning")], [])).toBe("warning");
    expect(ask([alert("Tornado Watch")], [cell(30)])).toBeNull();
  });

  it("stays shut with a storm within 10 miles, or soon", () => {
    expect(ask([], [cell(9)])).toBe("near");
    expect(ask([], [cell(12)])).toBeNull();
    // 12 miles off and coming at 35 knots.
    expect(ask([], [cell(12, { motion: { fromDeg: 220, speedKt: 35 } })])).toBe("near");
    // It was near at its scan, and is said to have gone: that isn't enough.
    expect(ask([], [cell(9, { motion: { fromDeg: 40, speedKt: 60 } })])).toBe("near");
  });

  it("stays shut when it can't know", () => {
    expect(stayInside({ alerts: null, storms: { cells: [], at: NOW }, place, now: NOW })).toBe("unknown");
    expect(stayInside({ alerts: { list: [], at: NOW }, storms: null, place, now: NOW })).toBe("unknown");
    expect(stayInside({ alerts: { list: [], at: NOW - 6 * 60_000 }, storms: { cells: [], at: NOW }, place, now: NOW })).toBe("unknown");
    // What is known to be dangerous counts, however little else is known.
    expect(stayInside({ alerts: { list: [alert("Tornado Warning")], at: NOW - 6 * 60_000 }, storms: null, place, now: NOW })).toBe("cover");
  });
});
