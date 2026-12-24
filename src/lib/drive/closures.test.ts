import { describe, expect, it } from "vitest";
import { closedOn, CLOSURES, NOT_PLACED } from "./closures";

const on = (name: string, day: string) => closedOn(CLOSURES.find((c) => c.name === name)!, Date.parse(`${day}T12:00Z`));

describe("roads closed in winter", () => {
  it("count as closed three weeks longer than was ever found, at both ends", () => {
    // Trail Ridge Road: October 17 to June 26.
    expect(["2026-09-25", "2026-09-26", "2026-12-24", "2027-07-17", "2027-07-18"].map((d) => on("Trail Ridge Road", d))).toEqual([false, true, true, true, false]);
    expect(on("Smugglers' Notch", "2026-07-15")).toBe(false);
    expect(on("Smugglers' Notch", "2028-02-29")).toBe(true);
  });
  it("all have proper dates, a place in the 48 states and a source", () => {
    for (const c of [...CLOSURES, ...NOT_PLACED]) expect([c.shut, c.open].every((d) => /^(0[1-9]|1[0-2])-[0-3]\d$/.test(d)), c.name).toBe(true);
    for (const c of CLOSURES) {
      expect(c.at.length, c.name).toBeGreaterThan(0);
      for (const [lat, lon] of c.at) expect(lat > 24 && lat < 50 && lon > -125 && lon < -66, c.name).toBe(true);
      expect(c.source, c.name).toMatch(/^https:\/\//);
      // Every one is closed at New Year, and open some day in August.
      expect(closedOn(c, Date.UTC(2027, 0, 1)), c.name).toBe(true);
      expect(Array.from({ length: 31 }, (_, d) => closedOn(c, Date.UTC(2026, 7, d + 1))).includes(false), c.name).toBe(true);
    }
  });
});
