import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ownZone, writtenElsewhere, zoneOfAlerts } from "./place-zone";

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

  it("is the western Aleutians' own there, whose warnings are written by Anchorage's clock", () => {
    const adak = { lat: 51.88, lon: -176.66 };
    expect(zone("2026-12-22T21:45:00-09:00", adak)).toBe("America/Adak");
    expect(zone("2026-07-22T21:45:00-08:00", { lat: 52.9, lon: 172.9 })).toBe("America/Adak");
    // Dutch Harbor goes by Anchorage's.
    expect(zone("2026-12-22T21:45:00-09:00", { lat: 53.89, lon: -166.54 })).toBe("America/Anchorage");
    expect(writtenElsewhere([{ sent: "2026-12-22T21:45:00-09:00" }], "America/Adak")).toBe(false);
    expect(ownZone("America/Anchorage", adak)).toBe("America/Adak");
    expect(ownZone("America/Chicago", NORMAN)).toBe("America/Chicago");
  });

  it("is Puerto Rico's own in San Juan's harbor, where the weather service says New York's", () => {
    expect(ownZone("America/New_York", { lat: 18.47, lon: -66.11 })).toBe("America/Puerto_Rico");
    expect(ownZone("America/St_Thomas", { lat: 18.34, lon: -64.93 })).toBe("America/St_Thomas");
    expect(ownZone("America/New_York", { lat: 25.76, lon: -80.19 })).toBe("America/New_York");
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

describe("the zone the forecast named the last time", () => {
  const OTTAWA = { lat: 45.42, lon: -75.7 };
  const disk = new Map<string, string>();
  /** The app, opened anew. */
  const opened = () => {
    vi.resetModules();
    return import("./place-zone");
  };
  beforeEach(() => {
    disk.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v) });
  });
  afterEach(() => void vi.unstubAllGlobals());

  it("is known when the app opens again, there and a little way off, not at another place", async () => {
    const first = await opened();
    expect(first.keptZone(OTTAWA)).toBeUndefined();
    first.keepZone(OTTAWA, "America/Toronto");
    const { keptZone } = await opened();
    expect(keptZone(OTTAWA)).toBe("America/Toronto");
    expect(keptZone({ lat: 45.43, lon: -75.71 })).toBe("America/Toronto");
    expect(keptZone(NORMAN)).toBeUndefined();
  });

  it("follows the place, and what the forecast says of it", async () => {
    const { keepZone, keptZone } = await opened();
    keepZone(OTTAWA, "America/Toronto");
    keepZone(NORMAN, "America/Chicago");
    expect(keptZone(OTTAWA)).toBeUndefined();
    keepZone(NORMAN, "America/Denver");
    expect(keptZone(NORMAN)).toBe("America/Denver");
  });

  it("does without storage, and with something else in it", async () => {
    for (const saved of ["{", "3", '{"zone":7}', '{"zone":"America/Chicago"}']) {
      disk.set("stormcentral:place-zone", saved);
      expect((await opened()).keptZone(NORMAN)).toBeUndefined();
    }
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
    const { keepZone, keptZone } = await opened();
    expect(() => keepZone(NORMAN, "America/Chicago")).not.toThrow();
    expect(keptZone(NORMAN)).toBe("America/Chicago");
  });
});
