import { expect, it } from "vitest";
import { lightOver } from "./sun";

const OKC = { lat: 35.47, lon: -97.52 };
const degrees = ([e, n, u]: readonly number[]) => ({ from: ((Math.atan2(e!, n!) * 180) / Math.PI + 360) % 360, high: (Math.asin(u!) * 180) / Math.PI });

it("comes from the sun by day, never too flat or too steep, and from the southwest at night", () => {
  // 6:19 PM on May 31: the sun is in the west, about 27 degrees up.
  const evening = degrees(lightOver(OKC, Date.parse("2013-05-31T23:19:11Z")));
  expect(evening.from).toBeGreaterThan(275);
  expect(evening.from).toBeLessThan(285);
  expect(evening.high).toBeGreaterThan(22);
  expect(evening.high).toBeLessThan(32);
  expect(degrees(lightOver(OKC, Date.parse("2013-05-31T18:30:00Z"))).high).toBeCloseTo(55, 5);
  expect(degrees(lightOver(OKC, Date.parse("2026-12-28T13:45:00Z"))).high).toBeCloseTo(22, 5);
  const night = degrees(lightOver(OKC, Date.parse("2026-12-28T06:58:00Z")));
  expect(night.from).toBeCloseTo(225, 5);
  expect(Math.hypot(...lightOver(OKC, 0))).toBeCloseTo(1, 9);
});
