import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { expect, it } from "vitest";
import { townLayers, WARNED_TOWNS_SRC } from "./warned-names-style";

it("is valid MapLibre style, and a large city's name may stand further off than a village's", () => {
  const layers = townLayers(["x"]);
  const data = { type: "FeatureCollection" as const, features: [] };
  expect(validateStyleMin({ version: 8, glyphs: "https://example.com/{fontstack}/{range}.pbf", sources: { [WARNED_TOWNS_SRC]: { type: "geojson", data } }, layers }).map((e) => e.message)).toEqual([]);
  const layout = layers.find((l) => l.id === "warned-town-names")!.layout as Record<string, [string, unknown, ["literal", unknown[]], number, ["literal", unknown[]]]>;
  const [, , village, , city] = layout["text-variable-anchor-offset"]!;
  const furthest = ([, places]: ["literal", unknown[]]) => Math.max(...places.filter(Array.isArray).map(([x, y]) => Math.hypot(x, y)));
  expect(furthest(village)).toBeCloseTo(0.55);
  expect(furthest(city)).toBeCloseTo(2);
  // The near places come first.
  expect(city[1].slice(0, village[1].length)).toEqual(village[1]);
});
