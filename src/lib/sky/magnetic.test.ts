import { describe, expect, it } from "vitest";
import { magneticDeclination } from "./magnetic";

const VALUES: [number, number, number, number][] = [
  [2025.0, -50, -103, 27.96],
  [2025.0, 0, 21, 1.29],
  [2025.5, -36, -137, 20.28],
  [2025.5, -52, -75, 14.91],
  [2025.5, -66, 17, -33.14],
  [2026.5, 0, 80, -3.1],
  [2026.5, 33, -145, 11.96],
  [2026.5, -33, -114, 18.12],
  [2026.5, 29, 66, 2.24],
  [2027.0, -63, 178, 57.87],
  [2027.5, 62, 53, 19.39],
  [2027.5, -13, -59, -17.49],
  [2027.5, 66, -178, 0.37],
  [2028.0, -22, -21, -23.24],
  [2028.5, 34, 0, 1.57],
  [2029.0, 46, -22, -5.65],
  [2029.5, 9, -172, 9.24],
];

describe("magnetic declination", () => {
  it("is as NOAA's own test values for the model say", () => {
    // WMM2025_TestValues.txt: those at most 20 km up, where height changes next to nothing.
    const at = (y: number) => new Date(Date.UTC(Math.floor(y), 0, 1) + (y % 1) * 365.25 * 86_400_000);
    for (const [year, lat, lon, want] of VALUES) expect(magneticDeclination(lat, lon, at(year)), `${lat} ${lon}`).toBeCloseTo(want, 0);
  });

  it("is about 15 degrees, one way in Seattle and the other in Maine", () => {
    const d = new Date("2026-05-17T00:00:00Z");
    expect(magneticDeclination(47.6, -122.3, d)).toBeGreaterThan(14.5);
    expect(magneticDeclination(44.8, -68.8, d)).toBeLessThan(-14.5);
  });
});
