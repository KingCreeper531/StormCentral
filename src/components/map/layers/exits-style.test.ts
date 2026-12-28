import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { expect, it } from "vitest";
import { EXITS_SRC, exitLayers, STRETCH_SRC, stretchLayers } from "./exits-style";

it("are valid MapLibre style", () => {
  const source = { type: "geojson" as const, data: { type: "FeatureCollection" as const, features: [] } };
  // Its color is set by the map's look.
  expect(validateStyleMin({ version: 8, glyphs: "https://example.com/{fontstack}/{range}.pbf", sources: { [EXITS_SRC]: source, [STRETCH_SRC]: source }, layers: [...stretchLayers(), ...exitLayers(["x"])] }).map((e) => e.message)).toEqual([]);
});
