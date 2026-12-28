import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import { HAZARD_COLORS } from "@/lib/alerts";
import type { WeatherAlert } from "@/lib/api/types";
import { warningFeatures, warningLayers, WARNINGS_SRC } from "./warnings-style";

const alert = (id: string, a: Partial<WeatherAlert>) => ({ id, event: id, color: "#ff0000", tags: [], rank: 0, geometry: { type: "Polygon", coordinates: [] }, ...a }) as unknown as WeatherAlert;

describe("the warnings on the map", () => {
  it("lie by danger, not by when they came: later ones are added behind the others (lib/map/feature-steps)", () => {
    const { features } = warningFeatures([
      alert("Tornado Warning", { rank: 90, tags: ["TORNADO EMERGENCY"] }),
      alert("Wind Advisory", { rank: 20, area: true }),
      alert("Severe Thunderstorm Warning", { rank: 60 }),
      alert("Tornado Watch", { rank: 95, area: true }),
    ]);
    const order = features.map((f) => f.properties!.order as number);
    expect(features.map((f) => f.properties!.id)).toEqual(["Wind Advisory", "Tornado Watch", "Severe Thunderstorm Warning", "Tornado Warning"]);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(4);
    for (const l of warningLayers([])) if (l.type !== "symbol") expect((l.layout as Record<string, unknown>)[`${l.type}-sort-key`], l.id).toEqual(["get", "order"]);
  });

  it("have a tornado that is there on top of a flash flood emergency, as every list does", () => {
    const { features } = warningFeatures([alert("Tornado Warning", { rank: 130, tags: ["OBSERVED"] }), alert("Flash Flood Warning", { rank: 150, tags: ["FLASH FLOOD EMERGENCY"] })]);
    expect(features.map((f) => f.properties!.id)).toEqual(["Flash Flood Warning", "Tornado Warning"]);
    expect(features[1]!.properties!.order).toBeGreaterThan(features[0]!.properties!.order as number);
  });

  it("step back from afar by name, and never a warning", () => {
    const quiet = (event: string, more = {}) => warningFeatures([alert(event, { area: true, ...more })]).features[0]!.properties!.quiet === 1;
    const [warnings, rest] = [Object.keys(HAZARD_COLORS).filter((e) => /Warning|Emergency|Evacuation/.test(e)), ["Tornado Watch", "Severe Thunderstorm Watch", "Hurricane Watch", "Typhoon Watch", "Tropical Storm Watch", "Storm Surge Watch", "Tsunami Watch", "Tsunami Advisory", "911 Telephone Outage"]];
    expect(warnings.length).toBeGreaterThan(40);
    expect([...warnings, ...rest].filter((e) => quiet(e))).toEqual([]);
    expect(["Winter Weather Advisory", "Wind Advisory", "Special Weather Statement", "Flood Watch", "Winter Storm Watch", "Small Craft Advisory", "Gale Watch", "Marine Weather Statement"].filter((e) => !quiet(e))).toEqual([]);
    // A name nobody here knows is one to act on, and a storm's own outline stays bold.
    expect(quiet("Dam Break Emergency")).toBe(false);
    expect([[], ["FLASH FLOOD EMERGENCY"], ["TORNADO EMERGENCY"], ["PDS"]].map((tags) => quiet("Severe Weather Statement", { tags }))).toEqual([true, false, false, false]);
    expect(quiet("Special Weather Statement", { area: false })).toBe(false);
  });

  it("make a style MapLibre takes: they're added unchecked", () => {
    const style = { version: 8 as const, glyphs: "https://x/{fontstack}/{range}.pbf", sources: { [WARNINGS_SRC]: { type: "geojson" as const, promoteId: "id", data: { type: "FeatureCollection" as const, features: [] } } }, layers: warningLayers(["Open Sans Regular"]) };
    expect(validateStyleMin(style as Parameters<typeof validateStyleMin>[0])).toEqual([]);
  });
});
