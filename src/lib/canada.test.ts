import { looksCanadian } from "./alerting/canada-check";
import { loadOutline } from "./us-outline";
import { describe, expect, it } from "vitest";
import { isCanadianZone, warnedByCanada } from "./canada";

describe("isCanadianZone", () => {
  it("knows Canada's zones from its neighbours'", () => {
    for (const z of ["America/Edmonton", "America/St_Johns", "America/Toronto", "America/Whitehorse"]) expect(isCanadianZone(z)).toBe(true);
    for (const z of ["America/New_York", "America/Mexico_City", "America/Anchorage", "Europe/Berlin", "", null, undefined]) expect(isCanadianZone(z)).toBe(false);
    // Every one is a zone browsers know.
    for (const z of ["America/Swift_Current", "America/Rankin_Inlet", "America/Creston"]) expect(() => new Intl.DateTimeFormat("en", { timeZone: z })).not.toThrow();
  });
});

describe("warnedByCanada", () => {
  it("goes by the zone, and by where the place is until that's known", () => {
    expect(warnedByCanada({ lat: 53.55, lon: -113.49 }, "America/Edmonton")).toBe(true);
    expect(warnedByCanada({ lat: 47.56, lon: -52.71 }, null)).toBe(true);
    expect(warnedByCanada({ lat: 43.65, lon: -79.38 }, undefined)).toBe(true);
    // Monterrey, Berlin, Nuuk, Saint-Pierre.
    for (const [lat, lon] of [[25.7, -100.3], [52.5, 13.4], [64.2, -51.7], [46.78, -56.18]] as const) expect(warnedByCanada({ lat, lon }, null)).toBe(false);
    expect(warnedByCanada({ lat: 46.78, lon: -56.18 }, "America/Miquelon")).toBe(false);
  });
});

it("a border town is Canada's only when the outline of the US says so", async () => {
  const at = (lat: number, lon: number) => looksCanadian({ lat, lon });
  // Before the outline is here nobody knows, and nothing is offered.
  expect(at(42.3, -83.02)).toBe(false);
  await loadOutline();
  expect(at(42.3, -83.02)).toBe(true); // Windsor
  expect(at(42.33, -83.05)).toBe(false); // Detroit
  expect(at(48.985, -123.07)).toBe(false); // Point Roberts
  expect(at(49.02, -123.07)).toBe(true); // Tsawwassen
  expect(at(55.91, -130.02)).toBe(false); // Hyder
});
