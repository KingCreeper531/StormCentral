import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "./api/types";
import type { StormCell } from "./feeds/storm-cells";
import { destination } from "./geo";
import { translator } from "./i18n/core";
import { openingState, type Speaking } from "./opening";
import { stormWarned, TOLD_DBZ } from "./rotation-rule";
import { incomingStorms, passingStorms } from "./storm-eta";
import { UNIT_PRESETS } from "./weather/units";

const NOW = Date.parse("2026-12-24T20:06:00Z");
const PROVIDENCE = { name: "Providence, RI", lat: 41.824, lon: -71.413 };
/** What led the whole page there on 24 December 2026: 34 dBZ, 2,300 ft high, "moving" at 107 mph, above a Flood Warning and a High Wind Warning. */
const SPECK = { id: "BOX-X1", radar: "BOX", stormId: "X1", time: "2026-12-24T20:00:00Z", ...destination(PROVIDENCE, 225, 23), tvs: null, meso: 6, maxHailIn: 0, severeHailProb: 0, hailProb: 0, vil: 1, maxDbz: 34, topKft: 2.3, motion: { fromDeg: 225, speedKt: 93 } } as StormCell;
const NONE = () => false;
const box = (at: { lat: number; lon: number }, d: number) => ({ type: "Polygon" as const, coordinates: [[[-d, -d], [d, -d], [d, d], [-d, d], [-d, -d]].map(([x, y]) => [at.lon + x!, at.lat + y!])] });
const alert = (event: string, geometry: WeatherAlert["geometry"], more: Partial<WeatherAlert> = {}) =>
  ({ id: event, event, headline: null, severity: "Severe", urgency: "Expected", certainty: "Likely", sent: "2026-12-24T18:00:00Z", effective: "2026-12-24T18:00:00Z", onset: "2026-12-24T18:00:00Z", expires: "2026-12-25T02:00:00Z", ends: "2026-12-25T02:00:00Z", areaDesc: "", sender: "NWS", description: "", instruction: null, hazards: {}, tags: [], color: "#0f0", rank: 60, motion: null, geometry, source: "nws", ...more }) as WeatherAlert;
const say: Speaking = { t: translator("en"), units: { ...UNIT_PRESETS.imperial }, now: NOW, timeZone: "America/New_York" };
const page = (cells: StormCell[], local: WeatherAlert[], warned: (at: { lat: number; lon: number }) => boolean = NONE) =>
  openingState({ place: PROVIDENCE, local, unknown: false, checkedAt: NOW, storms: incomingStorms(cells, PROVIDENCE, NOW, warned), passing: passingStorms(cells, PROVIDENCE, NOW, warned) }, say);

describe("a rotation too weak to be told", () => {
  it("doesn't lead Providence's page, and isn't a storm on its way at all", () => {
    expect(incomingStorms([SPECK], PROVIDENCE, NOW, () => true)[0]!.level).toBe(3);
    expect(incomingStorms([SPECK], PROVIDENCE, NOW, NONE)).toEqual([]);
    const o = page([SPECK], []);
    expect(o.kind).toBe("quiet");
    expect(o.storm).toBeNull();
  });
  it("isn't told with a tornado signature either, passing or arriving", () => {
    expect(incomingStorms([{ ...SPECK, tvs: "TVS" }], PROVIDENCE, NOW, NONE)).toEqual([]);
    const abeam = { ...SPECK, tvs: "TVS" as const, ...destination(destination(PROVIDENCE, 135, 13), 225, 40) };
    expect(passingStorms([abeam], PROVIDENCE, NOW, () => true)).toHaveLength(1);
    expect(passingStorms([abeam], PROVIDENCE, NOW, NONE)).toEqual([]);
  });
  it("is told from 45 dBZ on, or when its echo isn't known", () => {
    for (const maxDbz of [TOLD_DBZ, 52, null]) expect(incomingStorms([{ ...SPECK, maxDbz }], PROVIDENCE, NOW, NONE)[0]).toMatchObject({ level: 3, meso: 6 });
    expect(incomingStorms([{ ...SPECK, maxDbz: TOLD_DBZ - 1 }], PROVIDENCE, NOW, NONE)).toEqual([]);
  });
  it("is told inside an official warning for a storm, where the storm is now", () => {
    // Six minutes on it has moved some 17 km from where the radar saw it.
    const now = destination(SPECK, 45, (93 * 1.852 * 6) / 60);
    const at = (event: string, where: { lat: number; lon: number }, more?: Partial<WeatherAlert>) => incomingStorms([SPECK], PROVIDENCE, NOW, stormWarned([alert(event, box(where, 0.05), more)], NOW)).length;
    expect(at("Tornado Warning", now)).toBe(1);
    expect(at("Severe Thunderstorm Warning", now)).toBe(1);
    expect(at("Tornado Warning", SPECK)).toBe(0);
    expect(at("Flood Warning", now)).toBe(0);
    expect(at("Tornado Watch", now)).toBe(0);
    expect(at("Spotter Tornado Warning", now, { source: "spotter" })).toBe(0);
    expect(at("Tornado Warning", now, { ends: "2026-12-24T20:01:00Z" })).toBe(0);
  });
  it("keeps the hail of a storm whose rotation isn't told", () => {
    const [s] = incomingStorms([{ ...SPECK, tvs: "TVS", maxDbz: 44, maxHailIn: 1.25, severeHailProb: 60 }], PROVIDENCE, NOW, NONE);
    expect(s).toMatchObject({ level: 2, tvs: null, meso: null, maxHailIn: 1.25 });
  });
});

describe("our estimate and an official warning for the place", () => {
  const STRONG = { ...SPECK, maxDbz: 58, topKft: 42 };
  it("leads only where no warning of any kind covers the place", () => {
    expect(page([STRONG], []).kind).toBe("storm");
    for (const event of ["Flood Warning", "High Wind Warning", "Winter Storm Warning"]) {
      const o = page([STRONG], [alert(event, box(PROVIDENCE, 0.5))]);
      expect(o.kind).not.toBe("storm");
      expect(o.rows[0]!.alert.event).toBe(event);
      // It's still known, for the list under it, and the page isn't called calm.
      expect(o.storm!.title).toContain("Rotating storm");
      expect(o.calm).toBe(false);
    }
  });
  it("stays above a watch or an advisory", () => {
    for (const event of ["Flood Watch", "Wind Advisory"]) expect(page([STRONG], [alert(event, box(PROVIDENCE, 0.5))]).kind).toBe("storm");
  });
});
