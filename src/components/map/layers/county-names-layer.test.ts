import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { expect, it } from "vitest";
import { dressStyle, SLOTS } from "@/lib/map/dress";
import { DEFAULT_MAP_STYLE } from "@/lib/map/style";
import { countyLayers, litLayers } from "./county-names-layer";

const source = { type: "geojson" as const, data: { type: "FeatureCollection" as const, features: [] } };

it("are valid MapLibre style", () => {
  const layers = [...countyLayers(["x"]), ...litLayers(["x"])];
  expect(validateStyleMin({ version: 8, glyphs: "https://example.com/{fontstack}/{range}.pbf", sources: Object.fromEntries(layers.map((l) => [l.id, source])), layers }).map((e) => e.message)).toEqual([]);
});

it("lie over the warnings' color and under every other word, which gets its room first", () => {
  const style = { version: 8 as const, sources: {}, layers: [{ id: "land", type: "background" as const }, { id: "towns", type: "symbol" as const, source: "x" }] };
  const order = dressStyle(style as never, { style: DEFAULT_MAP_STYLE, dark: true, satellite: false } as never).style.layers.map((l) => l.id);
  const at = (id: string) => order.indexOf(id);
  expect([at(SLOTS.warnings), at(SLOTS.quiet), at(SLOTS.words), at("towns"), at(SLOTS.tracks)]).toEqual([at(SLOTS.warnings), at(SLOTS.warnings) + 1, at(SLOTS.warnings) + 2, at(SLOTS.warnings) + 3, at(SLOTS.warnings) + 4]);
});
