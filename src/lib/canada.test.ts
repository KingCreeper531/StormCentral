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
