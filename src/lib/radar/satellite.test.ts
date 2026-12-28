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
import { isPicture, newestAt, picturesFor, satelliteSees, satelliteSeesAny, slotsToAsk, stampUrl } from "./satellite-there";

const at = (iso: string) => Date.parse(iso);
/** Every 10 minutes from one time to another. */
const every10 = (from: string, to: string) => Array.from({ length: (at(to) - at(from)) / 600_000 + 1 }, (_, i) => at(from) + i * 600_000);
const DAY = every10("2026-10-07T00:00:00Z", "2026-10-07T23:50:00Z");
const slotsFor = (times: readonly number[]) => picturesFor(times, DAY, MAX_SLOTS);

describe("the pictures there are", () => {
  it("tells an empty answer, or one that is no picture, from a dark one", () => {
    expect([83, 100].some((n) => isPicture("image/png", n))).toBe(false);
    expect([106, 298, 2450].every((n) => isPicture("image/png", n))).toBe(true);
    expect(isPicture("text/xml", 900)).toBe(false);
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
    expect(stampUrl("GOES-West_ABI_Band13_Clean_Infrared", end - 480_000)).toMatch(/WIDTH=32&.*BBOX=-20037508,.*TIME=2026-12-28T21:40:00Z$/);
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

  it("builds a WMS GetMap template MapLibre can fill in", () => {
    const url = satelliteTileUrl("infrared", "west", at("2026-10-07T14:20:00Z"));
    expect(url.startsWith("https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi?")).toBe(true);
    // The placeholder must survive verbatim (not percent-encoded).
    expect(url).toContain("BBOX={bbox-epsg-3857}");
    expect(url).toContain("TIME=2026-10-07T14:20:00Z");
    const q = new URLSearchParams(url.split("?")[1]);
    expect(q.get("SERVICE")).toBe("WMS");
    expect(q.get("REQUEST")).toBe("GetMap");
    expect(q.get("VERSION")).toBe("1.3.0");
    expect(q.get("LAYERS")).toBe("GOES-West_ABI_Band13_Clean_Infrared");
    expect(q.get("STYLES")).toBe("");
    expect(q.get("FORMAT")).toBe("image/png");
    expect(q.get("TRANSPARENT")).toBe("TRUE");
    expect(q.get("CRS")).toBe("EPSG:3857");
    expect(q.get("WIDTH")).toBe("256");
    expect(q.get("HEIGHT")).toBe("256");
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
