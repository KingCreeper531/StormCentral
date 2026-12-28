import { expect, it } from "vitest";
import { lightPosition, mapSun } from "./sun";

const CHICAGO = [41.88, -87.63] as const;
const at = (iso: string, [lat, lon]: readonly [number, number] = CHICAGO) => mapSun(new Date(iso), lat, lon);

it("comes from the real sun's side by day, and from the southwest at night", () => {
  // Noon there is about 17:50 UTC.
  const noon = at("2026-06-21T17:53:00Z");
  expect(noon.azimuth).toBeCloseTo(180, -1);
  expect(noon.altitude).toBeCloseTo(71.5, 0);
  expect(at("2026-06-21T13:00:00Z").azimuth).toBeLessThan(100);
  expect(at("2026-06-21T23:00:00Z").azimuth).toBeGreaterThan(260);
  expect(at("2026-06-21T06:00:00Z")).toMatchObject({ day: 0 });
  expect(at("2026-06-21T06:00:00Z").azimuth).toBeCloseTo(215);
  expect(lightPosition(at("2026-06-21T06:00:00Z"))).toEqual([1.2, expect.closeTo(215), expect.closeTo(40)]);
});

it("is never from below or along the ground, never without a direction, and never jumps", () => {
  for (const place of [CHICAGO, [71.3, -156.8], [-33.9, 151.2], [0, 0]] as const)
    for (const day of ["2026-03-20", "2026-06-21", "2026-12-21"]) {
      let last: readonly number[] | null = null;
      for (let min = 0; min < 1440; min += 2) {
        const { toward, altitude } = mapSun(new Date(Date.parse(day) + min * 60_000), place[0], place[1]);
        expect(Math.hypot(...toward)).toBeCloseTo(1);
        expect(altitude).toBeGreaterThan(24.9);
        if (last) expect(Math.hypot(...toward.map((v, i) => v - last![i]!)), `${place} ${day} ${min}`).toBeLessThan(0.2);
        last = toward;
      }
    }
});
