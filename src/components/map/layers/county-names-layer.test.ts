import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { expect, it } from "vitest";
import { SLOTS } from "@/lib/map/dress";
import { countyLayers, litLayers, overWarnings } from "./county-names-layer";

const source = { type: "geojson" as const, data: { type: "FeatureCollection" as const, features: [] } };

it("are valid MapLibre style", () => {
  const layers = [...countyLayers(["x"]), ...litLayers(["x"])];
  expect(validateStyleMin({ version: 8, glyphs: "https://example.com/{fontstack}/{range}.pbf", sources: Object.fromEntries(layers.map((l) => [l.id, source])), layers }).map((e) => e.message)).toEqual([]);
});

it("puts the warned counties' names over the warnings' color, never above a town's name or a warning's label", () => {
  expect(overWarnings([SLOTS.radar, "warn-line", SLOTS.warnings, "town-names", SLOTS.tracks])).toBe("town-names");
  expect(overWarnings(["warn-line", "warn-spotter-casing", "warn-spotter-label", SLOTS.warnings, "town-names"])).toBe("warn-spotter-casing");
  expect(overWarnings([SLOTS.warnings, SLOTS.tracks])).toBe(SLOTS.tracks);
  expect(overWarnings([])).toBe(SLOTS.tracks);
});
