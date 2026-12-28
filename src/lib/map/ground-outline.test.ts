import type { FeatureCollection } from "geojson";
import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "@/lib/api/types";
import { warningFeatures } from "@/components/map/layers/warnings-style";
import { allPieces, edgesOf, MOST, piecesOf } from "./ground-outline";

const box = (w: number, s: number, e: number, n: number) => ({ type: "Polygon" as const, coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
const alert = (over: Partial<WeatherAlert>) => ({ id: "a", event: "Tornado Warning", color: "#ff0000", tags: [], rank: 10, source: "nws", geometry: box(-83, 35, -82, 36), ...over }) as unknown as WeatherAlert;

describe("the warnings' edges over 3D terrain", () => {
  it("are those of official warnings, as the map's own layers have them, the most dangerous on top", () => {
    const edges = edgesOf(warningFeatures([alert({ id: "tor" }), alert({ id: "ffw", event: "Flash Flood Warning", color: "#8b0000", rank: 5 }), alert({ id: "zone", event: "Wind Advisory", area: true }), alert({ id: "spot", source: "spotter" })]));
    expect(edges.map((e) => e.id)).toEqual(["ffw", "tor"]);
    // Two lines for a tornado, one for others.
    expect(edges.map((e) => e.gap > 0)).toEqual([false, true]);
    expect(edges[1]!.width).toBeGreaterThan(edges[0]!.width);
    expect(edgesOf({ type: "FeatureCollection", features: [] } satisfies FeatureCollection)).toEqual([]);
  });
  it("lie over each other as on the flat map: orders, then storms' by number, then tornado warnings", () => {
    const edges = edgesOf(warningFeatures([alert({ id: "tor", rank: 1 }), alert({ id: "svr", event: "Severe Thunderstorm Warning", rank: 90 }), alert({ id: "ffw", event: "Flash Flood Warning", rank: 5 }), alert({ id: "leave", event: "Evacuation Immediate", rank: 99 })]));
    expect(edges.map((e) => [e.id, e.tier])).toEqual([["leave", 0], ["ffw", 1], ["svr", 1], ["tor", 2]]);
  });
  it("are there for orders for whole zones too, each border once, and the opened one's band goes around all of it", () => {
    const act = { id: "leave", act: 1, color: "#ff7f50", line: "#a04000", casing: "#000000" };
    const features = [{ look: "held", geometry: box(-83, 35, -82, 36) }, { look: "wash", geometry: box(-83, 35, -82, 36) }, { look: "edge", geometry: { type: "MultiLineString" as const, coordinates: [[[-83, 35], [-82, 35]]] } }].map(({ look, geometry }) => ({ type: "Feature" as const, geometry, properties: { ...act, look } }));
    expect(edgesOf({ type: "FeatureCollection", features }).map((e) => [e.drawn, e.whole, e.color])).toEqual([[false, true, "#a04000"], [true, false, "#a04000"]]);
    // An advisory's stays on the ground.
    expect(edgesOf({ type: "FeatureCollection", features: features.map((f) => ({ ...f, properties: { ...f.properties, act: undefined } })) })).toEqual([]);
    expect(edgesOf(warningFeatures([alert({ id: "leave", event: "Evacuation Immediate", area: true })])).map((e) => [e.drawn, e.whole])).toEqual([[true, true]]);
  });
  const view = { west: 0, south: 0, east: 1, north: 1 };
  it("come in short pieces that meet, and only where they're in view", () => {
    const pieces = piecesOf([[-5, 0.5], [5, 0.5]], view, 0.1);
    expect(pieces).toHaveLength(10);
    expect(pieces[0]!.slice(0, 2).map((v) => +v.toFixed(6))).toEqual([0, 0.5]);
    expect(pieces.at(-1)!.slice(2).map((v) => +v.toFixed(6))).toEqual([1, 0.5]);
    for (let i = 1; i < pieces.length; i++) expect(pieces[i]!.slice(0, 2)).toEqual(pieces[i - 1]!.slice(2));
    expect(piecesOf([[2, 2], [3, 3]], view, 0.1)).toEqual([]);
    expect(piecesOf([[-1, 2], [2, 2]], view, 0.1)).toEqual([]);
    // Across a corner of the picture without entering it.
    expect(piecesOf([[-1, 0.5], [0.4, -1]], view, 0.1)).toEqual([]);
  });
  it("are fewer and longer where there would be too many, and the most dangerous one stays", () => {
    const edge = (id: string, order: number) => ({ id, order, tier: 1, drawn: true, whole: true, rings: [Array.from({ length: 9_000 }, (_, i) => [i / 9_000, 0.5])], color: "#ff0000", casing: "#ffffff", width: 3, gap: 0 });
    const all = allPieces([edge("less", 1), edge("most", 2)], view, 0.01);
    expect(all.length).toBeLessThanOrEqual(MOST);
    // None ends halfway: all of both is there.
    expect(new Set(all.map((p) => p.edge.id))).toEqual(new Set(["less", "most"]));
    expect(all.at(-1)!.edge.id).toBe("most");
    expect(Math.max(...all.map((p) => p.piece[2]))).toBeCloseTo(1, 2);
  });
});
