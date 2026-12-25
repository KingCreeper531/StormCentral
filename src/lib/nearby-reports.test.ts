import { describe, expect, it } from "vitest";
import type { PostDto } from "./community";
import type { StormReport } from "./feeds/storm-reports";
import { boxAround, holdsBox, nearbyReports, postTitle, reportsNear } from "./nearby-reports";
import { remarkText, withoutConfirmed, worthShowing } from "./nearby-reports-list";

const NOW = Date.UTC(2026, 9, 14, 0, 35);
const MIN = 60_000;
const PLACE = { lat: 35.22, lon: -97.44 };
const lsr = (id: string, minutesAgo: number, lat = 35.2, lon = -97.6) => ({ id, time: new Date(NOW - minutesAgo * MIN).toISOString(), lat, lon, kind: "hail" }) as StormReport;
const post = (id: string, minutesAgo: number, lat = 35.15, lon = -97.45) => ({ id, createdAt: NOW - minutesAgo * MIN, lat, lon }) as PostDto;

describe("nearbyReports", () => {
  const o = { radiusKm: 100, now: NOW, hours: 6 };
  it("mixes official reports and posts, newest first", () => {
    expect(nearbyReports([lsr("a", 14), lsr("b", 6)], [post("p", 4), post("q", 12)], PLACE, o).map((r) => `${r.kind}:${r.id}`)).toEqual(["post:p", "lsr:b", "post:q", "lsr:a"]);
  });
  it("leaves out what's old or far away", () => {
    expect(nearbyReports([lsr("old", 400), lsr("far", 5, 41, -88), lsr("ok", 5)], [post("old", 361), post("far", 1, 30, -97)], PLACE, o).map((r) => r.id)).toEqual(["ok"]);
  });
  it("puts the nearer one first when two came at the same time", () => {
    expect(nearbyReports([lsr("far", 5, 35.6, -97.6), lsr("near", 5)], [], PLACE, o).map((r) => r.id)).toEqual(["near", "far"]);
  });
});

describe("boxAround", () => {
  it("holds the whole circle", () => {
    const b = boxAround(PLACE, 100);
    expect(b.north).toBeGreaterThanOrEqual(PLACE.lat + 100 / 111);
    expect(b.west).toBeLessThanOrEqual(PLACE.lon - 100 / (111.3 * Math.cos((35.22 * Math.PI) / 180)));
  });
  it("fits in a view only when no side sticks out", () => {
    const b = boxAround(PLACE, 100);
    expect(holdsBox(b, b)).toBe(true);
    expect(holdsBox({ west: -104, south: 32, east: -90, north: 38 }, b)).toBe(true);
    for (const side of ["west", "south"] as const) expect(holdsBox({ ...b, [side]: b[side] + 0.1 }, b)).toBe(false);
    for (const side of ["east", "north"] as const) expect(holdsBox({ ...b, [side]: b[side] - 0.1 }, b)).toBe(false);
  });
  it("stays on the globe", () => {
    expect(boxAround({ lat: 89, lon: 179 }, 500)).toMatchObject({ north: 90, east: 180 });
  });
});

describe("postTitle", () => {
  it("is the first sentence without its stop", () => {
    expect(postTitle("Rotating wall cloud, sirens. Moving NE slowly.")).toBe("Rotating wall cloud, sirens");
    expect(postTitle("Golf ball size hail!")).toBe("Golf ball size hail");
    expect(postTitle("Hail 1.75 in here\nstill falling")).toBe("Hail 1.75 in here");
    expect(postTitle("  ")).toBe("");
  });
  it("cuts a long one at a word", () => {
    const s = postTitle("There is a very large and quite clearly rotating wall cloud just to the south west of the town right now");
    expect(s.endsWith("…")).toBe(true);
    expect(s.length).toBeLessThanOrEqual(65);
    expect(s).not.toMatch(/\s…$/);
  });
});

describe("Daily's few reports", () => {
  const list = (reports: Parameters<typeof nearbyReports>[0], posts: Parameters<typeof nearbyReports>[1] = []) => nearbyReports(reports, posts, PLACE, { radiusKm: 300, now: NOW, hours: 24 });

  it("take a close one over a newer one far away, and list them newest first", () => {
    const all = list([lsr("far", 5, 37.4), lsr("near", 60), lsr("old", 1200)]);
    expect(worthShowing(all, 1, NOW).map((r) => r.id)).toEqual(["near"]);
    expect(worthShowing(all, 2, NOW).map((r) => r.id)).toEqual(["far", "near"]);
  });

  it("keep a place for a spotter among many official ones", () => {
    const all = list([lsr("a", 5), lsr("b", 6), lsr("c", 7), lsr("d", 8)], [post("p", 600)]);
    expect(worthShowing(all, 3, NOW).map((r) => r.id)).toEqual(["a", "b", "p"]);
  });

  it("say the same measurement at the same place once", () => {
    const gust = (id: string, min: number) => ({ ...lsr(id, min), typeText: "TSTM WND GST", magnitude: 40, place: "6 NE New Orleans" });
    expect(worthShowing(list([gust("a", 5), gust("b", 9), lsr("c", 60)]), 3, NOW).map((r) => r.id)).toEqual(["a", "c"]);
  });

  it("don't show an official report beside the post it confirmed", () => {
    const seen = { ...post("p", 5), nws: { id: "a" } } as ReturnType<typeof post>;
    expect(withoutConfirmed([lsr("a", 5), lsr("b", 6)], [seen]).map((r) => r.id)).toEqual(["b"]);
  });

  it("name the nearest one only when there are none around, and not one from across the continent", () => {
    const far = lsr("far", 5, 41, -88);
    expect(reportsNear([far, lsr("ok", 5)], PLACE, 160)).toEqual({ reports: [lsr("ok", 5)] });
    expect(reportsNear([lsr("farther", 1, 45, -88), far], PLACE, 160)).toEqual({ reports: [], nearest: far });
    expect(reportsNear([lsr("alaska", 5, 61, -150)], PLACE, 160)).toEqual({ reports: [] });
  });

  it("leave out what a remark has for computers", () => {
    expect(remarkText("&&")).toBeNull();
    expect(remarkText("Observation Site ID: KNEW Data Provider: Synoptic (ASOS/AWOS)")).toBeNull();
    expect(remarkText("Video of pea-nickel  sized hail. &&")).toBe("Video of pea-nickel sized hail.");
  });
});
