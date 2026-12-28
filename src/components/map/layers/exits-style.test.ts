import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import { EXITS_SRC, exitLayers, exitsFrom, STRETCH_SRC, stretchLayers } from "./exits-style";

it("are valid MapLibre style", () => {
  const source = { type: "geojson" as const, data: { type: "FeatureCollection" as const, features: [] } };
  // Its color is set by the map's look.
  expect(validateStyleMin({ version: 8, glyphs: "https://example.com/{fontstack}/{range}.pbf", sources: { [EXITS_SRC]: source, [STRETCH_SRC]: source }, layers: [...stretchLayers(), ...exitLayers(["x"])] }).map((e) => e.message)).toEqual([]);
});

describe("from where the exits of the interstates show", () => {
  it("comes farther out for the sudden storms whose warnings name exits", () => {
    for (const event of ["Tornado Warning", "Severe Thunderstorm Warning", "Flash Flood Warning", "Snow Squall Warning", "Dust Storm Warning"]) expect(exitsFrom(event), event).toBe(10.5);
  });
  it("stays close in for a river's flood, a day of wind and without a warning", () => {
    for (const event of ["Flood Warning", "High Wind Warning", "Tornado Watch", undefined]) expect(exitsFrom(event), event).toBe(12);
  });
});
