import { expect, it } from "vitest";
import { noRadarSees } from "./unseen";

it("knows the places no radar of ours sees", () => {
  expect(noRadarSees({ lat: 51.5072, lon: -0.1276 }, true)).toBe(true); // London
  expect(noRadarSees({ lat: 60.17, lon: 24.94 }, true)).toBe(true); // Helsinki
  expect(noRadarSees({ lat: 36.8508, lon: -76.2859 }, false)).toBe(false); // Norfolk
  const berlin = { lat: 52.52, lon: 13.405 };
  expect([noRadarSees(berlin, true), noRadarSees(berlin, false)]).toEqual([false, true]);
});
