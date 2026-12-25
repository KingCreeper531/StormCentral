import { createExpression, featureFilter, validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import { ownStyle } from "../own-map/style";
import { buildingFoot, buildings3dBefore, buildings3dFilter, buildings3dLayer, buildings3dPaint, buildingTop, GUESSED_HEIGHT } from "./buildings-3d";
import { dressStyle, SLOTS } from "./dress";
import { DEFAULT_MAP_STYLE, type BaseLayer } from "./style";

const value = (e: unknown, properties: Record<string, unknown>) => {
  const made = createExpression(e as never, "layers[0].paint.fill-extrusion-height");
  if (made.result !== "success") throw new Error(JSON.stringify(made.value));
  return made.value.evaluate({ zoom: 16 }, { type: "Polygon", properties } as never);
};
const drawn = (level: "full" | "less" | "least", properties: Record<string, unknown>, zoom = 15) => featureFilter(buildings3dFilter(level) as never, "layers[0].filter").filter({ zoom } as never, { type: 3, properties } as never);

describe("buildings in 3D", () => {
  it("are as high as the tile says, ours or CARTO's, and one floor where it doesn't", () => {
    expect(value(buildingTop, { h: 42 })).toBe(42);
    expect(value(buildingTop, { height: 30 })).toBe(30);
    expect(value(buildingFoot, { height: 30, min_height: 6 })).toBe(6);
    expect(value(buildingTop, { render_height: 12 })).toBe(12);
    expect(value(buildingTop, {})).toBe(GUESSED_HEIGHT);
    expect(value(buildingFoot, { h: 42, m: 30 })).toBe(30);
    expect(value(buildingFoot, {})).toBe(0);
  });
  it("never begin above their own top", () => {
    expect(value(buildingFoot, { m: 30 })).toBe(GUESSED_HEIGHT);
  });
  it("draw a building's parts instead of its outline", () => {
    expect(drawn("full", { h: 90, p: 1 })).toBe(false);
    expect(drawn("full", { h: 90, kind: "building_part" })).toBe(true);
    expect(drawn("full", {})).toBe(true);
  });
  it("are only the ones that stand out when a phone can't keep up", () => {
    expect(drawn("less", { h: 9 })).toBe(false);
    expect(drawn("less", {})).toBe(false);
    expect(drawn("less", { h: 10 })).toBe(true);
    expect(drawn("less", {}, 16)).toBe(true);
    expect(drawn("least", {}, 16)).toBe(false);
  });
  it("make a valid layer on the source our own basemap has its houses in", () => {
    const style = ownStyle({ look: "dark", lang: "en", origin: "https://example.com" });
    const base = style.layers as unknown as BaseLayer[];
    const layer = buildings3dLayer(base, { dark: true, satellite: false, terrain: false, level: "full" })!;
    expect(layer.source).toBe("houses");
    expect(validateStyleMin({ ...style, layers: [layer] } as never).map((e) => e.message)).toEqual([]);
    expect(buildings3dLayer(base.filter((l) => l["source-layer"] !== "buildings"), { dark: true, satellite: false, terrain: false, level: "full" })).toBeNull();
  });
  it("hide no warning: under it, and on 3D terrain, where they would cover it, over it and thinner", () => {
    const look = { ...DEFAULT_MAP_STYLE, buildings3d: true, terrain3d: true };
    const order = dressStyle(ownStyle({ look: "dark", lang: "en", origin: "https://example.com" }), { style: look, dark: true }).style.layers.map((l) => l.id);
    const at = (terrain: boolean) => order.indexOf(buildings3dBefore(order, terrain)!);
    expect(at(false)).toBeLessThan(order.indexOf(SLOTS.warnings));
    expect(at(true)).toBe(order.indexOf(SLOTS.warnings) + 1);
    // Names stay over them either way.
    expect(at(true)).toBeLessThan(order.indexOf("place_city"));
    const opacity = (terrain: boolean) => buildings3dPaint({ dark: true, satellite: false, terrain })["fill-extrusion-opacity"] as number;
    expect(opacity(true)).toBeLessThanOrEqual(0.35);
    expect(opacity(false)).toBeGreaterThan(opacity(true));
  });
  it("find the same place again once they are there", () => {
    expect(buildings3dBefore([SLOTS.warnings, "buildings-3d", "name"], true)).toBe("name");
  });
});
