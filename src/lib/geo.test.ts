import { describe, expect, it } from "vitest";
import { destination, distanceToGeometryKm, interpolate, type PolygonalGeometry } from "./geo";
import { measuredFrom } from "./measured-from";

/** About 91 km wide and 111 km tall. */
const box: PolygonalGeometry = { type: "Polygon", coordinates: [[[-98, 35], [-97, 35], [-97, 36], [-98, 36], [-98, 35]]] };

describe("distanceToGeometryKm", () => {
  it("measures to the nearest edge, not the nearest corner", () => {
    // Just east of the middle of a 111 km side.
    const p = destination({ lat: 35.5, lon: -97 }, 90, 2);
    expect(distanceToGeometryKm(box, p)).toBeCloseTo(2, 1);
    // Off a corner, the corner is the nearest point.
    expect(distanceToGeometryKm(box, destination({ lat: 36, lon: -97 }, 45, 10))).toBeCloseTo(10, 1);
    expect(distanceToGeometryKm(box, { lat: 35.5, lon: -97.5 })).toBe(0);
  });

  it("works for rings that aren't closed, and across the date line", () => {
    const open: PolygonalGeometry = { type: "Polygon", coordinates: [[[-98, 35], [-97, 35], [-97, 36], [-98, 36]]] };
    expect(distanceToGeometryKm(open, destination({ lat: 35.5, lon: -98 }, 270, 3))).toBeCloseTo(3, 1);
    const aleutians: PolygonalGeometry = { type: "Polygon", coordinates: [[[178, 51], [179.9, 51], [179.9, 52], [178, 52], [178, 51]]] };
    expect(distanceToGeometryKm(aleutians, { lat: 51.5, lon: -179.9 })).toBeLessThan(20);
  });
});

it("interpolates the short way round", () => {
  expect(interpolate({ lat: 0, lon: 179 }, { lat: 0, lon: -179 }, 0.75).lon).toBeCloseTo(-179.5);
  expect(interpolate({ lat: 10, lon: -100 }, { lat: 20, lon: -90 }, 0.5)).toEqual({ lat: 15, lon: -95 });
});

it("measures shared answers from the person's own place, nearest first", () => {
  const me = { lat: 34.12, lon: -118.12 };
  const near = { ...destination(me, 270, 3), distanceKm: 19, id: "near" };
  const far = { ...destination(me, 90, 15), distanceKm: 8, id: "far" };
  const out = measuredFrom([far, near], me);
  expect(out.map((x) => x.id)).toEqual(["near", "far"]);
  expect(out[0]!.distanceKm).toBeCloseTo(3, 2);
});
