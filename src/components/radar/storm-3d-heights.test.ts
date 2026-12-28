import { expect, it } from "vitest";
import { CRUISE_M, scaleTop, stepOf } from "./storm-3d-heights";

it("goes in round steps past the storm, and past the airliners beside a low one", () => {
  const ft = stepOf("ft");
  expect(Math.round(ft / 0.3048)).toBe(10_000);
  expect(Math.round(scaleTop(18_000, ft) / 0.3048)).toBe(60_000);
  expect(Math.round(scaleTop(5_000, ft) / 0.3048)).toBe(40_000);
  expect(scaleTop(18_000, stepOf("m"))).toBe(18_000);
  expect(scaleTop(5_000, stepOf("m"))).toBeGreaterThan(CRUISE_M);
});
