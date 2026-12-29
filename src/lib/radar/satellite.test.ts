import { describe, expect, it } from "vitest";
import {
  MAX_SLOTS,
  nearestSlot,
  pickSatellite,
  satelliteLabel,
  satelliteLayerName,
  satelliteSlot,
  satelliteTileUrl,
  satelliteTimes,
} from "./satellite";
import { satelliteSees, satelliteSeesAny } from "./satellite-sight";
import { askNext, firstTile, newestAt, picturesFor, seen, slotsToAsk } from "./satellite-there";

const at = (iso: string) => Date.parse(iso);
/** Every 10 minutes from one time to another. */
const every10 = (from: string, to: string) => Array.from({ length: (at(to) - at(from)) / 600_000 + 1 }, (_, i) => at(from) + i * 600_000);
const DAY = every10("2026-10-07T00:00:00Z", "2026-10-07T23:50:00Z");
const slotsFor = (times: readonly number[]) => picturesFor(times, DAY, MAX_SLOTS);

describe("the pictures there are", () => {
  it("lets a new one wait two minutes after its first tile: the others come after it", () => {
    const slot = at("2026-12-28T23:00:00Z");
    const min = 60_000;
    const first = seen(slot, true, slot + 24 * min);
    expect(first).toMatchObject({ there: false, since: slot + 24 * min });
    expect(askNext(first, 0)).toBeGreaterThan(2 * min);
    expect(seen(slot, true, slot + 25 * min, first).there).toBe(false);
    const then = seen(slot, true, slot + 26 * min, first);
    expect(then.there).toBe(true);
    expect(askNext(then, 0)).toBe(false);
    // Gone again in between: it starts anew. One from an hour ago is whole.
    expect(seen(slot, false, slot + 25 * min, first).since).toBeNull();
    expect(seen(slot, true, slot + 60 * min).there).toBe(true);
    expect(askNext(undefined, 1)).toBeLessThan(askNext(seen(slot, false, slot), 0) as number);
    // With NASA down, later each time.
    expect([1, 2, 3, 4, 9].map((n) => askNext(undefined, n))).toEqual([30_000, 60_000, 120_000, 300_000, 300_000]);
  });

  it("shows the last one before a hole, and none where there is none", () => {
    const have = [at("2026-12-28T20:20:00Z"), at("2026-12-28T20:30:00Z"), at("2026-12-28T20:50:00Z")];
    expect(newestAt(have, at("2026-12-28T20:40:00Z"))).toBe(have[1]);
    expect(newestAt(have, at("2026-12-28T20:10:00Z"))).toBeNull();
    // 21:20 would be the picture of 21:00, which isn't there yet.
    expect(picturesFor([at("2026-12-28T21:00:00Z"), at("2026-12-28T21:20:00Z")], have, 8)).toEqual([have[1], have[2]]);
    expect(picturesFor([at("2026-12-28T21:20:00Z")], [], 8)).toEqual([]);
  });

  it("asks about the loop's own, and some further back at both ends", () => {
    const end = at("2026-12-28T21:48:00Z");
    expect(slotsToAsk([end], 8)).toEqual(every10("2026-12-28T20:30:00Z", "2026-12-28T21:20:00Z"));
    const loop = Array.from({ length: 30 }, (_, i) => end - i * 240_000);
    expect(slotsToAsk(loop, 8)).toEqual(every10("2026-12-28T19:20:00Z", "2026-12-28T21:20:00Z"));
    expect(slotsToAsk([], 8)).toEqual([]);
    expect(firstTile("GOES-West_ABI_Band13_Clean_Infrared", end - 480_000)).toBe("https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-West_ABI_Band13_Clean_Infrared/default/2026-12-28T21:40:00Z/GoogleMapsCompatible_Level6/0/0/0.png");
  });

  it("shows what it sees of a view whose middle it doesn't", () => {
    // The whole world with Africa in the middle has the US in it; Europe alone has nothing.
    expect(satelliteSeesAny("east", { west: -130, east: 170, south: -60, north: 75 })).toBe(true);
    expect(satelliteSeesAny("east", { west: 10, east: 30, south: 45, north: 55 })).toBe(false);
    // Past the date line longitudes go on counting.
    expect(satelliteSeesAny("west", { west: 170, east: 200, south: 45, north: 60 })).toBe(true);
  });

  it("knows where neither satellite sees", () => {
    // Guam and Saipan lie near the edge of what GOES-West sees: 78 degrees from the point under it.
    for (const [lon, lat] of [[-99, 19], [-77, -12], [-150, 61], [144.8, 13.4], [145.7, 15.2]] as const) expect(satelliteSees(pickSatellite(lon), lon, lat), `${lon}`).toBe(true);
    for (const [lon, lat] of [[13, 52], [77, 28], [-156, 85]] as const) expect(satelliteSees(pickSatellite(lon), lon, lat), `${lon}`).toBe(false);
  });
});

describe("satelliteSlot", () => {
  it("floors (t − latency) to a 10-minute boundary", () => {
    expect(satelliteSlot(at("2026-10-07T14:43:59Z"))).toBe(at("2026-10-07T14:20:00Z"));
    expect(satelliteSlot(at("2026-10-07T14:40:00Z"))).toBe(at("2026-10-07T14:20:00Z"));
    expect(satelliteSlot(at("2026-10-07T14:39:59Z"))).toBe(at("2026-10-07T14:10:00Z"));
    // Crosses midnight UTC.
    expect(satelliteSlot(at("2026-10-08T00:05:00Z"))).toBe(at("2026-10-07T23:40:00Z"));
  });

  it("honours a custom latency", () => {
    expect(satelliteSlot(at("2026-10-07T14:43:00Z"), 0)).toBe(at("2026-10-07T14:40:00Z"));
    expect(satelliteSlot(at("2026-10-07T14:43:00Z"), 30)).toBe(at("2026-10-07T14:10:00Z"));
  });
});

describe("picturesFor", () => {
  it("dedupes a 12-frame, 5-minute loop to 6 images, oldest first", () => {
    const end = at("2026-10-07T14:57:00Z"); // scans at :02, :07 … :57
    const times = Array.from({ length: 12 }, (_, i) => end - (11 - i) * 300_000);
    const slots = slotsFor(times);
    expect(slots).toHaveLength(6);
    expect(slots[0]).toBe(at("2026-10-07T13:40:00Z"));
    expect(slots.at(-1)).toBe(at("2026-10-07T14:30:00Z"));
    expect([...slots].sort((a, b) => a - b)).toEqual(slots);
  });

  it("keeps only the newest slots, ignores junk and order", () => {
    const end = at("2026-10-07T18:00:00Z");
    const times = Array.from({ length: 20 }, (_, i) => end - i * 600_000); // newest first
    const slots = slotsFor([...times, NaN]);
    expect(slots).toHaveLength(MAX_SLOTS);
    expect(slots.at(-1)).toBe(satelliteSlot(end));
    expect(slotsFor([])).toEqual([]);
  });
});

describe("satelliteTimes", () => {
  // 12 scans every 5 minutes, an hour of future radar, then 6 hours of HRRR every 15 minutes.
  const last = at("2026-10-07T14:57:00Z");
  const observed = Array.from({ length: 12 }, (_, i) => ({ time: last - (11 - i) * 300_000 }));
  const nowcast = Array.from({ length: 6 }, (_, i) => ({ time: last + (i + 1) * 600_000, forecast: true, nowcast: true }));
  const hrrr = Array.from({ length: 24 }, (_, i) => ({ time: last + 3_600_000 + (i + 1) * 900_000, forecast: true }));
  const frames = [...observed, ...nowcast, ...hrrr];

  it("keeps the real images when forecast frames are in the loop", () => {
    const { times, current } = satelliteTimes(frames, 11, 0);
    expect(times).toEqual(observed.map((f) => f.time));
    const slots = slotsFor([...times, current]);
    expect(slots).toEqual(slotsFor(observed.map((f) => f.time)));
    expect(slots.every((s: number) => s <= satelliteSlot(last))).toBe(true);
    expect(current).toBe(last);
  });

  it("holds the newest scan's image while the future plays", () => {
    expect(satelliteTimes(frames, 14, 0).current).toBe(last);
    expect(satelliteTimes(frames, frames.length - 1, 0).current).toBe(last);
    expect(satelliteTimes(frames, 3, 0).current).toBe(observed[3]!.time);
  });

  it("falls back without frames", () => {
    expect(satelliteTimes([], 0, 123)).toEqual({ times: [], current: 123 });
  });
});

describe("nearestSlot", () => {
  it("snaps to the closest held slot, older on a tie", () => {
    const s = [0, 600_000, 1_200_000];
    expect(nearestSlot(s, 600_000)).toBe(600_000);
    expect(nearestSlot(s, -5_000_000)).toBe(0);
    expect(nearestSlot(s, 9_000_000)).toBe(1_200_000);
    expect(nearestSlot([0, 1_200_000], 600_000)).toBe(0);
    expect(nearestSlot([], 0)).toBeNull();
  });
});

describe("satellite URLs", () => {
  it("names the GIBS layers", () => {
    expect(satelliteLayerName("infrared", "east")).toBe("GOES-East_ABI_Band13_Clean_Infrared");
    expect(satelliteLayerName("infrared", "west")).toBe("GOES-West_ABI_Band13_Clean_Infrared");
    expect(satelliteLayerName("visible", "east")).toBe("GOES-East_ABI_Band2_Red_Visible_1km");
    expect(satelliteLayerName("visible", "west")).toBe("GOES-West_ABI_Band2_Red_Visible_1km");
  });

  it("builds the address of a time's tiles, of the levels its layer has", () => {
    const time = at("2026-10-07T14:20:00Z");
    expect(satelliteTileUrl("infrared", "west", time)).toBe(
      "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-West_ABI_Band13_Clean_Infrared/default/2026-10-07T14:20:00Z/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png",
    );
    expect(satelliteTileUrl("visible", "east", time)).toContain("GOES-East_ABI_Band2_Red_Visible_1km/default/2026-10-07T14:20:00Z/GoogleMapsCompatible_Level7/");
  });
});

describe("pickSatellite", () => {
  it("chooses East or West from the view centre", () => {
    expect(pickSatellite(-97.5)).toBe("east"); // Oklahoma
    expect(pickSatellite(-80)).toBe("east"); // Florida
    expect(pickSatellite(-114)).toBe("east");
    expect(pickSatellite(-116)).toBe("west");
    expect(pickSatellite(-122.4)).toBe("west"); // San Francisco
    expect(pickSatellite(-157.8)).toBe("west"); // Honolulu
    expect(pickSatellite(144.8)).toBe("west"); // Guam, across the date line
    expect(pickSatellite(-122.4 + 360)).toBe("west"); // unwrapped longitude
    expect(pickSatellite(NaN)).toBe("east");
  });

  it("holds the current choice near the line", () => {
    expect(pickSatellite(-116, "east")).toBe("east");
    expect(pickSatellite(-118, "east")).toBe("west");
    expect(pickSatellite(-114, "west")).toBe("west");
    expect(pickSatellite(-112, "west")).toBe("east");
    expect(pickSatellite(NaN, "west")).toBe("west");
  });
});

describe("satelliteLabel", () => {
  it("names the satellite, band and image time", () => {
    const t = at("2026-10-07T19:20:00Z");
    const label = satelliteLabel("infrared", t, "America/Chicago", "east");
    expect(label.startsWith("GOES-East infrared, ")).toBe(true);
    expect(label).toMatch(/2:20/);
    expect(satelliteLabel("visible", t, "UTC", "west")).toMatch(/^GOES-West visible, .*7:20/);
    expect(satelliteLabel("visible", t, "UTC")).toMatch(/^GOES visible, /);
  });
});
