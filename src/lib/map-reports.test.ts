import { describe, expect, it } from "vitest";
import { CATEGORY_IDS } from "./community";
import { haversineKm } from "./geo";
import { GLYPHS } from "./map-glyphs";
import { kmPerPx } from "./map-marks";
import { groupCount, groupReports, groupZoom, nextInGroup, standAside, type MapReport } from "./map-reports";
import { POST_GLYPH, REPORT_GLYPH } from "./report-glyphs";

const at = (id: string, lat: number, lon: number, glyph: MapReport["glyph"] = "hail", z = 1): MapReport => ({ id, lat, lon, glyph, z });

describe("report signs", () => {
  it("only an official tornado report claims a tornado", () => {
    expect(Object.entries(REPORT_GLYPH).filter(([, g]) => g === "tornado").map(([k]) => k)).toEqual(["tornado"]);
    expect(Object.values(POST_GLYPH)).not.toContain("tornado");
    expect(GLYPHS.funnel).not.toEqual(GLYPHS.tornado);
  });
  it("every kind and category has one, and the hazards differ", () => {
    for (const c of CATEGORY_IDS) expect(GLYPHS[POST_GLYPH[c]]?.length).toBeGreaterThan(0);
    expect(new Set(Object.values(POST_GLYPH)).size).toBe(CATEGORY_IDS.length);
    // Gusts and wind damage share one, as they share a colour.
    expect(new Set(Object.values(REPORT_GLYPH)).size).toBe(8);
  });
});

describe("groupReports", () => {
  // 0.01° is about 3 px at zoom 8, 23 px at zoom 11.
  const list = [at("a", 35.16, -97.73, "hail", 1), at("b", 35.165, -97.735, "hail", 5), at("c", 35.16, -97.73, "wind", 9), at("d", 35.6, -97.2, "hail", 2)];

  it("joins reports of one kind that would cover each other, the most important on top", () => {
    const groups = groupReports(list, 8);
    expect(groups.map((g) => [g.top.id, g.ids])).toEqual([["c", ["c"]], ["b", ["b", "a"]], ["d", ["d"]]].sort((x, y) => (x[0] === "c" ? -1 : y[0] === "c" ? 1 : 0)));
  });
  it("lets go of them when there's room", () => {
    expect(groupReports(list, 11).every((g) => g.ids.length === 1)).toBe(true);
  });
  it("loses nobody, whatever the order they come in", () => {
    const many = Array.from({ length: 400 }, (_, i) => at(`r${i}`, 35 + (i % 20) * 0.02, -97 - Math.floor(i / 20) * 0.02, i % 3 ? "hail" : "wind", i % 7));
    const ids = (l: MapReport[]) => groupReports(l, 7.5).map((g) => [g.top.id, [...g.ids].sort()]);
    expect(ids(many)).toEqual(ids([...many].reverse()));
    expect(groupReports(many, 7.5).flatMap((g) => g.ids).sort()).toEqual(many.map((r) => r.id).sort());
  });
  it("counts and steps through a group", () => {
    expect([1, 2, 9, 10].map(groupCount)).toEqual(["", "2", "9", "9+"]);
    expect(nextInGroup(["a", "b"], null)).toBe("a");
    expect(nextInGroup(["a", "b"], "a")).toBe("b");
    expect(nextInGroup(["a", "b"], "b")).toBe("a");
    expect(nextInGroup(["a"], "a")).toBe("a");
    expect(nextInGroup(["a", "b"], "elsewhere")).toBe("a");
    expect(groupZoom(8.42)).toBe(8);
    expect(groupZoom(8.5)).toBe(8.5);
  });
});

describe("standAside", () => {
  const funnel = { lat: 35.075, lon: -97.64 };
  const track: [typeof funnel, typeof funnel] = [{ lat: 35.075, lon: -97.648 }, { lat: 35.13, lon: -97.4 }];
  const px = (a: typeof funnel, b: typeof funnel, zoom: number) => haversineKm(a, b) / kmPerPx(35.1, zoom);

  it("steps out from under a storm's arrow, by no more than its own size", () => {
    const at = standAside(funnel, 8.5, { lines: [track] });
    expect(px(at, funnel, 8.5)).toBeGreaterThan(12);
    expect(px(at, funnel, 8.5)).toBeLessThan(31);
  });
  it("off an official report's tile, even one at the same spot", () => {
    const at = standAside(funnel, 8.5, { points: [funnel] });
    expect(px(at, funnel, 8.5)).toBeCloseTo(25, 0);
  });
  it("stays put with nothing in the way", () => {
    expect(standAside(funnel, 8.5, {})).toBe(funnel);
    expect(standAside(funnel, 8.5, { points: [{ lat: 35.5, lon: -97 }], lines: [[{ lat: 35.4, lon: -98 }, { lat: 35.4, lon: -97 }]] })).toBe(funnel);
    // Zoomed in there's room for both.
    expect(standAside({ lat: 35.05, lon: -97.64 }, 11, { lines: [track] })).toEqual({ lat: 35.05, lon: -97.64 });
  });
});
