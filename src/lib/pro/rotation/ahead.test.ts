import { expect, it } from "vitest";
import counted from "../../../../trial-3d/rotation/measure/counted.json";
import settings from "../../../../trial-3d/rotation/settings.json";
import { areaAhead, FAR_KM, inside, RADII, radiusAt, type Radii } from "./ahead";

const radii: Radii = { leads: [0, 5, 10, 15, 20], near: [2, 4, 6, 9, 12], far: [4, 6, 9, 13, 17] };

it("takes the measured radius, and a straight line between two", () => {
  expect(radiusAt(radii, 10, 5)).toBe(4);
  expect(radiusAt(radii, 10, 12.5)).toBe(7.5);
  expect(radiusAt(radii, FAR_KM, 15)).toBe(13);
});
it("goes on growing past what was measured, and is never under the error of the place itself", () => {
  expect(radiusAt(radii, 10, 25)).toBe(15);
  expect(radiusAt(radii, 10, 0)).toBe(2);
});
it("holds the whole circle at the end and all of the way there", () => {
  const ring = areaAhead({ x: 10, y: 0, ageMin: 0, motion: { east: 1, north: 0 } }, 15, radii);
  for (let a = 0; a < 360; a += 5) expect(inside([25 + 8.99 * Math.cos(a), 8.99 * Math.sin(a)], ring)).toBe(true);
  for (let x = 10; x <= 25; x++) expect(inside([x, 0], ring)).toBe(true);
  expect(inside([10, 0], ring) && inside([8.1, 0], ring)).toBe(true);
  expect(inside([34.5, 0], ring)).toBe(false);
});
it("is wider the older the scan is", () => {
  const wide = (age: number) => { const r = areaAhead({ x: 10, y: 0, ageMin: age, motion: { east: 1, north: 0 } }, 10, radii); return Math.max(...r.map((p) => p[1])); };
  expect(wide(5)).toBeGreaterThan(wide(0) + 2);
});
it("is never narrower than what either part of the measurement gave", () => {
  const part = counted["radii of this part, km"];
  expect(RADII.leads).toEqual(settings.leads);
  RADII.leads.forEach((_, i) => {
    expect(RADII.near[i]).toBe(Math.max(settings.radiiKm.near[i]!, part.near[i]!));
    expect(RADII.far[i]).toBe(Math.max(settings.radiiKm.far[i]!, part.far[i]!));
  });
});
