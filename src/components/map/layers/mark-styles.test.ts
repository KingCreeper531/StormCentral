import { featureFilter, validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import type { FeatureCollection } from "geojson";
import type { LayerSpecification, StyleSpecification } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import { BUILT_IN_MARKS, wordColors } from "@/lib/map-mark-colors";
import { postDots, reportSquares, reportTileLayers } from "./report-style";
import { sitePaint, siteLayers, SITES_SRC } from "./sites-style";
import { STORM_MARKS_SRC, stormMarkLayers, stormMarkPaint } from "./storm-marks-style";
import { PATH_SRC, stormPathLayers, stormPathPaint } from "./storm-path-style";
import { TVS_LAYER, TVS_SRC, tvsMarkLayers, tvsWordLayer } from "./tvs-style";
import { WARNINGS_SRC, warningLayers } from "./warnings-style";

const FONT = ["Noto Sans Regular"];
const empty: FeatureCollection = { type: "FeatureCollection", features: [] };
const problems = (source: string, layers: LayerSpecification[]) => {
  const style: StyleSpecification = { version: 8, glyphs: "https://example.com/{fontstack}/{range}.pbf", sources: { [source]: { type: "geojson", data: empty } }, layers };
  return validateStyleMin(style).map((e) => e.message);
};
const words = wordColors("light", BUILT_IN_MARKS);

describe("map mark layers", () => {
  // An invalid layer is silently left off the map.
  it.each<[string, string, LayerSpecification[]]>([
    ["storm arrows", STORM_MARKS_SRC, stormMarkLayers(BUILT_IN_MARKS)],
    ["warnings", WARNINGS_SRC, warningLayers(FONT)],
    ["official reports", "lsr", [reportSquares("lsr-dot", "lsr"), ...reportTileLayers("lsr", "lsr", "square", FONT)]],
    ["spotter posts", "posts", [...postDots("posts", 360), ...reportTileLayers("report", "posts", "round", FONT)]],
    ["radar sites", SITES_SRC, siteLayers(FONT)],
    ["storm paths", PATH_SRC, stormPathLayers(FONT)],
    ["rotation triangles", TVS_SRC, [tvsWordLayer(), ...tvsMarkLayers()]],
  ])("%s are valid MapLibre style", (_, source, layers) => {
    expect(problems(source, layers)).toEqual([]);
  });

  it("theme colours only go to layers that are there", () => {
    const has = (layers: LayerSpecification[], paint: [string, string, string][]) => paint.every(([id, property]) => layers.some((l) => l.id === id && (l.type === "circle" ? property.startsWith("circle") : l.type === "line" ? property.startsWith("line") : property.startsWith("text"))));
    expect(has(stormMarkLayers(BUILT_IN_MARKS), stormMarkPaint(BUILT_IN_MARKS))).toBe(true);
    expect(has(siteLayers(FONT), sitePaint("dark", BUILT_IN_MARKS))).toBe(true);
    expect(has(stormPathLayers(FONT), stormPathPaint(words, "#ffffff"))).toBe(true);
  });

  it("no outline is dashed but an estimate's and the spotters'", () => {
    const dashed = (layers: LayerSpecification[]) => layers.filter((l) => l.type === "line" && l.paint?.["line-dasharray"]).map((l) => l.id);
    expect(dashed(warningLayers(FONT))).toEqual(["warn-spotter"]);
    expect(dashed(stormMarkLayers(BUILT_IN_MARKS))).toEqual(["storm-mark-dashes"]);
    expect(dashed(stormPathLayers(FONT))).toEqual(["path-cone-edge", "path-line"]);
  });

  it("rotation triangles are never left out: at every zoom, whatever else is there", () => {
    const mark = tvsMarkLayers().find((l) => l.id === TVS_LAYER)!;
    expect(mark).not.toHaveProperty("minzoom");
    expect(mark).not.toHaveProperty("maxzoom");
    expect(mark).not.toHaveProperty("filter");
    expect(mark.layout).toMatchObject({ "icon-allow-overlap": true });
    // Its word is what gives way.
    expect(tvsWordLayer().layout).not.toHaveProperty("text-allow-overlap");
  });

  it("finds the selected report in a tile of several", () => {
    const on = (id: string, ids: string[]) => {
      const filter = ["all", ["==", ["get", "kind"], "tile"], ["in", JSON.stringify(id), ["get", "ids"]]];
      return featureFilter(filter as never, "filter").filter({ zoom: 8 } as never, { type: 1, properties: { kind: "tile", ids: JSON.stringify(ids) } } as never);
    };
    expect(on("a1", ["b", "a1"])).toBe(true);
    // Part of another id isn't it.
    expect(on("a1", ["b", "a12"])).toBe(false);
  });
});

it("leaves the map's city names their room until a region fills the map", () => {
  // The stations' names lie above the map's own and are placed first: from zoom 5 on they kept Nashville and Memphis off it.
  expect(siteLayers(FONT).find((l) => l.id === "site-label")?.minzoom).toBe(7);
});
