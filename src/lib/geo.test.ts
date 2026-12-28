import { describe, expect, it } from "vitest";
import { destination, distanceToGeometryKm, interpolate, type PolygonalGeometry, outlineHolds } from "./geo";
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

it("counts a place on a warning's line in, whichever way rounding falls: three real ones the weather service was asked about", () => {
  const line = (...[a, b, c]: [number, number][]) => ({ type: "Polygon" as const, coordinates: [[a!, b!, c!, a!]] });
  // Each on the line from the first corner to the second; the third is to one side of it, then to the other.
  for (const [p, a, b] of [
    [{ lat: 18.106, lon: -66.062 }, [-66.09, 18.11], [-66.02, 18.1]],
    [{ lat: 31.903, lon: -82.071 }, [-82.12, 32.05], [-82.07, 31.9]],
    [{ lat: 39.945, lon: -74.737 }, [-74.68, 39.93], [-74.87, 39.98]],
  ] as [{ lat: number; lon: number }, [number, number], [number, number]][])
    for (const side of [0.3, -0.3]) expect(outlineHolds(line(a, b, [a[0], a[1] + side]), p), `${p.lat} ${side}`).toBe(true);
  // Twenty metres off it is off it.
  expect(outlineHolds(line([-82, 32], [-81, 32], [-81.5, 33]), { lat: 31.9998, lon: -81.5 })).toBe(false);
  expect(outlineHolds(null, { lat: 1, lon: 1 })).toBe(false);
});
