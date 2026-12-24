import { describe, expect, it } from "vitest";
import { zoneOfAlerts } from "./place-zone";

const NORMAN = { lat: 35.22, lon: -97.44 };
const zone = (sent: string, place = NORMAN, source?: "nws" | "eccc") => zoneOfAlerts([{ sent, source }], place);

describe("the zone in an alert's own times", () => {
  it("is the US zone whose clock reads like that, summer and winter", () => {
    expect(zone("2026-12-22T21:45:00-06:00")).toBe("America/Chicago");
    expect(zone("2026-07-22T21:45:00-05:00")).toBe("America/Chicago");
    expect(zone("2026-07-22T21:45:00-06:00", { lat: 39.7, lon: -105 })).toBe("America/Denver");
    expect(zone("2026-12-22T00:05:00-05:00", { lat: 40.7, lon: -74 })).toBe("America/New_York");
    expect(zone("2026-12-22T21:45:00-10:00", { lat: 21.3, lon: -157.9 })).toBe("Pacific/Honolulu");
    expect(zone("2026-12-22T21:45:00+10:00", { lat: 13.5, lon: 144.8 })).toBe("Pacific/Guam");
  });

  it("goes by the place where two of them read the same", () => {
    const summer = "2026-07-22T21:45:00-07:00";
    expect(zone(summer, { lat: 33.45, lon: -112.07 })).toBe("America/Phoenix");
    expect(zone(summer, { lat: 36.17, lon: -115.14 })).toBe("America/Los_Angeles");
    expect(zone(summer, { lat: 36.04, lon: -114.98 })).toBe("America/Los_Angeles");
    // The Navajo Nation is in Arizona and changes its clocks.
    expect(zone("2026-07-22T21:45:00-06:00", { lat: 35.68, lon: -109.05 })).toBe("America/Denver");
    expect(zone("2026-07-22T21:45:00-04:00", { lat: 18.4, lon: -66.1 })).toBe("America/Puerto_Rico");
    expect(zone("2026-07-22T21:45:00-04:00", { lat: 25.8, lon: -80.2 })).toBe("America/New_York");
  });

  it("isn't told in the hour when a zone that has gone back reads like the next one, which hasn't yet", () => {
    const denver = { lat: 39.7, lon: -105 };
    const seattle = { lat: 47.6, lon: -122.3 };
    const anchorage = { lat: 61.2, lon: -149.9 };
    for (const [place, offset] of [[NORMAN, 5], [denver, 6], [seattle, 7], [anchorage, 8]] as const) {
      // Summer time still at the place, and winter time already at the zone to the east.
      expect(zone(`2026-11-01T01:30:00-0${offset}:00`, place)).toBeUndefined();
    }
    // The next one that says does tell.
    expect(zoneOfAlerts([{ sent: "2026-11-01T01:30:00-05:00" }, { sent: "2026-11-01T00:40:00-05:00" }], NORMAN)).toBe("America/Chicago");
    // Arizona doesn't change its clocks, so nothing is in doubt there.
    expect(zone("2026-11-01T01:30:00-07:00", { lat: 33.45, lon: -112.07 })).toBe("America/Phoenix");
  });

  it("isn't told by times in UTC, another country's or none at all", () => {
    expect(zone("2026-12-22T21:45:00Z")).toBeUndefined();
    expect(zone("2026-12-22T21:45:00.000Z")).toBeUndefined();
    expect(zone("2026-12-22T21:45:00-06:00", NORMAN, "eccc")).toBeUndefined();
    expect(zone("")).toBeUndefined();
    expect(zoneOfAlerts([], NORMAN)).toBeUndefined();
    // The first that says.
    expect(zoneOfAlerts([{ sent: "2026-12-22T21:45:00Z" }, { sent: "2026-12-22T21:45:00-06:00" }], NORMAN)).toBe("America/Chicago");
  });
});
