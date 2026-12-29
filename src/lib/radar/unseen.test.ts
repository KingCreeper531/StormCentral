import { expect, it } from "vitest";
import "./intl-far";
import { noRadarSees } from "./unseen";

it("knows the places no radar of ours sees", () => {
  expect(noRadarSees({ lat: 37.98, lon: 23.73 }, true)).toBe(true); // Athens
  expect(noRadarSees({ lat: 51.5072, lon: -0.1276 }, true)).toBe(false); // London
  expect(noRadarSees({ lat: 36.8508, lon: -76.2859 }, false)).toBe(false); // Norfolk
  const berlin = { lat: 52.52, lon: 13.405 };
  expect([noRadarSees(berlin, true), noRadarSees(berlin, false)]).toEqual([false, true]);
});
