import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ownZone, writtenElsewhere, zoneOfAlerts } from "./place-zone";
import { zoneByPlace } from "./zone-by-place";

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

  it("is told by where a place lies where the weather service names one that nobody there lives by", () => {
    expect(ownZone("America/Los_Angeles", { lat: 40.739, lon: -114.073 })).toBe("America/Denver");
    expect(ownZone("America/Phoenix", { lat: 35.68, lon: -109.05 })).toBe("America/Denver");
    expect(ownZone("America/Phoenix", { lat: 36.135, lon: -111.24 })).toBe("America/Denver");
    expect(ownZone("America/Chicago", { lat: 32.471, lon: -85.001 })).toBe("America/New_York");
    // One that shows the same keeps its name, which has the place's own past; and across the border nothing is put right.
    expect(ownZone("America/Indiana/Indianapolis", { lat: 39.77, lon: -86.16 })).toBe("America/Indiana/Indianapolis");
    expect(ownZone("America/Phoenix", { lat: 33.45, lon: -112.07 })).toBe("America/Phoenix");
    expect(ownZone("America/Moncton", { lat: 45.96, lon: -66.64 })).toBe("America/Moncton");
    expect(ownZone("America/Hermosillo", { lat: 29.07, lon: -110.96 })).toBe("America/Hermosillo");
    expect(ownZone(undefined, { lat: 35.22, lon: -97.44 })).toBeUndefined();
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
    expect(keptZone(OTTAWA)).toBe("America/Toronto");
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

describe("the zone by where a place lies", () => {
  it("is known for most of the US at once", () => {
    const is = (lat: number, lon: number) => zoneByPlace({ lat, lon });
    expect(is(35.22, -97.44)).toBe("America/Chicago");
    expect(is(40.71, -74.01)).toBe("America/New_York");
    expect(is(25.76, -80.19)).toBe("America/New_York");
    expect(is(39.74, -104.99)).toBe("America/Denver");
    expect(is(41.88, -87.63)).toBe("America/Chicago");
    expect(is(36.16, -86.78)).toBe("America/Chicago");
    expect(is(39.77, -86.16)).toBe("America/New_York");
    expect(is(43.62, -116.2)).toBe("America/Denver");
    expect(is(36.17, -115.14)).toBe("America/Los_Angeles");
    expect(is(40.76, -111.89)).toBe("America/Denver");
    expect(is(35.08, -106.65)).toBe("America/Denver");
    expect(is(33.45, -112.07)).toBe("America/Phoenix");
    expect(is(47.61, -122.33)).toBe("America/Los_Angeles");
    expect(is(21.31, -157.86)).toBe("Pacific/Honolulu");
    expect(is(61.22, -149.9)).toBe("America/Anchorage");
    expect(is(18.4, -66.1)).toBe("America/Puerto_Rico");
  });
  it("isn't guessed near a zone's border, among the Hopi, or in another country", () => {
    for (const [lat, lon] of [[41.6, -87.34], [37.98, -86.76], [44.37, -100.35], [35.84, -110.4], [45.93, -116.12], [34.77, -114.48], [43.65, -79.38], [32.52, -117.04], [28.63, -106.07], [51.05, -114.07], [58.3, -134.42], [51.5, -0.12]] as const) expect(zoneByPlace({ lat, lon }), `${lat}`).toBeUndefined();
  });
});

describe("the zones the forecast named before", () => {
  it("are kept for the places somebody goes back and forth between, the oldest going first", async () => {
    const stored = new Map<string, string>([["stormcentral:place-zone", JSON.stringify({ lat: 41.88, lon: -87.63, zone: "America/Chicago" })]]);
    vi.stubGlobal("localStorage", { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v) });
    vi.resetModules();
    const { keepZone, keptZone } = await import("./place-zone");
    // As versions before kept it: one alone.
    expect(keptZone({ lat: 41.88, lon: -87.63 })).toBe("America/Chicago");
    keepZone({ lat: 51.5, lon: -0.12 }, "Europe/London");
    expect(keptZone({ lat: 41.89, lon: -87.62 })).toBe("America/Chicago");
    expect(keptZone({ lat: 51.51, lon: -0.12 })).toBe("Europe/London");
    for (let i = 0; i < 11; i++) keepZone({ lat: i, lon: 10 }, "Africa/Lagos");
    expect(keptZone({ lat: 41.88, lon: -87.63 })).toBeUndefined();
    expect(keptZone({ lat: 51.5, lon: -0.12 })).toBe("Europe/London");
    vi.unstubAllGlobals();
  });
});
