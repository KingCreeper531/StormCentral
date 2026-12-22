import { describe, expect, it } from "vitest";
import { bearingDeg, haversineKm } from "./geo";
import { kmPerPx, MAX_PLACE_NAME, MIN_ARROW_PX, nameRule, nameSpot, placeLabel, stormArrow, type StormMark } from "./map-marks";

const NOW = Date.UTC(2023, 3, 20, 0, 35);
const NORMAN = { lat: 35.2226, lon: -97.4395 };
const core: StormMark = {
  id: "core", kind: "hail", scan: { lat: 35.205, lon: -97.626 }, now: { lat: 35.218, lon: -97.562 }, headingDeg: 76, speedKt: 26,
  at: NOW + 13 * 60_000, time: "7:48 PM", lines: ["Heaviest rain and hail,", "7 mi west now"], short: "Rain, hail",
};
const rotation: StormMark = { ...core, id: "rot", kind: "rotation", scan: { lat: 35.075, lon: -97.648 }, now: { lat: 35.088, lon: -97.584 }, at: NOW + 20 * 60_000 };
const px = kmPerPx(35.2, 8.42);

describe("stormArrow", () => {
  it("starts at the scan, passes through where the storm is now and points the way it moves", () => {
    const a = stormArrow(rotation, NOW, { kmPerPx: px, place: NORMAN, stopPx: 19 });
    expect(a.tail).toEqual(rotation.scan);
    expect(a.dot).toEqual(rotation.now);
    expect(bearingDeg(a.dot, a.head)).toBeCloseTo(76, 0);
  });

  it("ends where the storm will be at its time", () => {
    const a = stormArrow(rotation, NOW, { kmPerPx: px, place: NORMAN, stopPx: 19 });
    // 26 kt for 20 minutes.
    expect(haversineKm(a.dot, a.head)).toBeCloseTo((26 * 1.852 * 20) / 60, 1);
  });

  it("stops short of the place's marker", () => {
    const a = stormArrow(core, NOW, { kmPerPx: px, place: NORMAN, stopPx: 19 });
    expect(haversineKm(a.head, NORMAN) / px).toBeGreaterThan(18.5);
    expect(haversineKm(a.head, NORMAN) / px).toBeLessThan(24);
  });

  it("never gets too short to read as an arrow", () => {
    const here = stormArrow({ ...core, now: NORMAN, at: NOW }, NOW, { kmPerPx: px, place: NORMAN, stopPx: 19 });
    expect(haversineKm(here.dot, here.head) / px).toBeCloseTo(MIN_ARROW_PX, 0);
    const far = kmPerPx(35.2, 5);
    const zoomedOut = stormArrow(core, NOW, { kmPerPx: far, place: NORMAN, stopPx: 19 });
    expect(haversineKm(zoomedOut.dot, zoomedOut.head) / far).toBeCloseTo(MIN_ARROW_PX, 0);
  });

  it("goes at most an hour ahead, and half an hour with no time to aim at", () => {
    const km = (m: StormMark) => {
      const a = stormArrow(m, NOW, { kmPerPx: px });
      return haversineKm(a.dot, a.head);
    };
    expect(km({ ...core, at: NOW + 180 * 60_000 })).toBeCloseTo(26 * 1.852, 1);
    expect(km({ ...core, at: null })).toBeCloseTo((26 * 1.852) / 2, 1);
  });

  it("starts at the dot when the scan isn't known", () => {
    expect(stormArrow({ ...core, scan: null }, NOW, { kmPerPx: px }).tail).toEqual(core.now);
  });
});

describe("placeLabel", () => {
  it("is the town alone, cut when it's very long", () => {
    expect(placeLabel("Norman, OK")).toBe("Norman");
    expect(placeLabel("Wayne Township, Kosciusko County, IN")).toBe("Wayne Township");
    expect(placeLabel("Llanfairpwllgwyngyllgogerychwyrndrobwll, GB")).toHaveLength(MAX_PLACE_NAME);
    expect(placeLabel(undefined)).toBe("");
  });
});

describe("nameRule", () => {
  it("is right, unless the storm comes from the east", () => {
    expect(nameRule(NORMAN, [core, rotation]).side).toBe("right");
    expect(nameRule(NORMAN, []).side).toBe("right");
    expect(nameRule(NORMAN, [{ now: { lat: 35.22, lon: -97.2 } }]).side).toBe("left");
    expect(nameRule(NORMAN, [{ now: { lat: 35.6, lon: -97.4 } }]).side).toBe("right");
  });

  it("never takes the side the storm comes from", () => {
    expect(nameRule(NORMAN, [core]).flip).toBe(false);
    expect(nameRule(NORMAN, [{ now: { lat: 35.22, lon: -97.2 } }]).flip).toBe(false);
    expect(nameRule(NORMAN, [{ now: { lat: 35.6, lon: -97.4 } }]).flip).toBe(true);
    expect(nameRule(NORMAN, []).flip).toBe(true);
  });
});

describe("nameSpot", () => {
  // Daily's map on a phone, with the storm coming in from the west: the marker stands on the right.
  const map = { w: 390, h: 180 };
  const at = { x: 296, y: 73 };
  const west = nameRule(NORMAN, [core]);
  const r = 9.25;

  it("stands beside the marker where there's room", () => {
    expect(nameSpot({ at, map, size: { w: 58, h: 20 }, r }, west)).toEqual({ x: 14.25, y: -10 });
  });

  it("puts a long name over the marker, not on the storm's arrow", () => {
    const size = { w: 108, h: 20 };
    const p = nameSpot({ at, map, size, r }, west);
    // The arrow comes in from the left and ends at the marker's height.
    expect(p.y + size.h).toBeLessThanOrEqual(-r);
    expect(at.x + p.x + size.w).toBeLessThanOrEqual(map.w - 8);
    expect(p.x).toBeLessThanOrEqual(0);
    expect(p.x + size.w).toBeGreaterThanOrEqual(0);
  });

  it("goes under it when the map ends above, and for a storm from the north-west", () => {
    const size = { w: 108, h: 20 };
    expect(nameSpot({ at: { x: 296, y: 20 }, map, size, r }, west).y).toBeGreaterThan(r);
    const northWest = nameRule(NORMAN, [{ now: { lat: 35.27, lon: -97.56 } }]);
    expect(nameSpot({ at, map, size, r }, northWest).y).toBeGreaterThan(r);
    expect(nameSpot({ at: { x: 296, y: 165 }, map, size, r }, northWest).y).toBeLessThan(-r);
  });

  it("does the same on the left for a storm from the east", () => {
    const size = { w: 108, h: 20 };
    const east = nameRule(NORMAN, [{ now: { lat: 35.21, lon: -97.2 } }]);
    const p = nameSpot({ at: { x: 60, y: 73 }, map, size, r }, east);
    expect(p.y + size.h).toBeLessThanOrEqual(-r);
    expect(60 + p.x).toBeGreaterThanOrEqual(8);
  });

  it("takes the other side when no storm comes from there", () => {
    expect(nameSpot({ at, map, size: { w: 108, h: 20 }, r }, nameRule(NORMAN, []))).toEqual({ x: -122.25, y: -10 });
  });

  it("stays with its marker when that is panned off the map", () => {
    const p = nameSpot({ at: { x: 460, y: 73 }, map, size: { w: 108, h: 20 }, r }, west);
    expect(460 + p.x + 108).toBeGreaterThan(460);
  });
});
