import { describe, expect, it } from "vitest";
import { bearingDeg, haversineKm } from "./geo";
import { kmPerPx, MAX_PLACE_NAME, MIN_ARROW_PX, nameSide, placeLabel, stormArrow, type StormMark } from "./map-marks";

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

describe("nameSide", () => {
  it("is right, unless the storm comes from the east", () => {
    expect(nameSide(NORMAN, [core, rotation])).toBe("right");
    expect(nameSide(NORMAN, [])).toBe("right");
    expect(nameSide(NORMAN, [{ now: { lat: 35.22, lon: -97.2 } }])).toBe("left");
    expect(nameSide(NORMAN, [{ now: { lat: 35.6, lon: -97.4 } }])).toBe("right");
  });
});
