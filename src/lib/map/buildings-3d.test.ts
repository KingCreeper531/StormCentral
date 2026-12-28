import { createExpression, featureFilter, validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import { ownStyle } from "../own-map/style";
import { buildingFoot, buildings3dBefore, buildings3dFilter, buildings3dLayer, buildings3dPaint, buildingTop, GUESSED_HEIGHT, liesOnStreet } from "./buildings-3d";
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
    expect(drawn("least", { h: 10 }, 14)).toBe(true);
  });
  it("leave the small roofs of a photo to be seen", () => {
    const { filter } = featureFilter(buildings3dFilter("full", true) as never, "layers[0].filter");
    expect([4, 10].map((h) => filter({ zoom: 17 } as never, { type: 3, properties: { h } } as never))).toEqual([false, true]);
  });
  it("make a valid layer on the source our own basemap has its houses in", () => {
    const style = ownStyle({ look: "dark", lang: "en", origin: "https://example.com" });
    const base = style.layers as unknown as BaseLayer[];
    const layer = buildings3dLayer(base, { dark: true, satellite: false, terrain: false, weather: false, level: "full" })!;
    expect(layer.source).toBe("houses");
    expect(validateStyleMin({ ...style, layers: [layer] } as never).map((e) => e.message)).toEqual([]);
    expect(buildings3dLayer(base.filter((l) => l["source-layer"] !== "buildings"), { dark: true, satellite: false, terrain: false, weather: false, level: "full" })).toBeNull();
  });
  const layersWith = (...more: { id: string; type: string; before: string }[]) => {
    const look = { ...DEFAULT_MAP_STYLE, buildings3d: true, terrain3d: true };
    const layers = dressStyle(ownStyle({ look: "dark", lang: "en", origin: "https://example.com" }), { style: look, dark: true }).style.layers.map(({ id, type }) => ({ id, type: type as string }));
    for (const { before, ...l } of more) layers.splice(layers.findIndex((x) => x.id === before), 0, l);
    return layers;
  };
  it("lie on flat ground under everything that is weather, and over all of the basemap", () => {
    const layers = layersWith({ id: "imagery", type: "raster", before: SLOTS.base }, { id: "clouds", type: "raster", before: SLOTS.satellite }, { id: "radar", type: "raster", before: SLOTS.radar }, { id: "warning", type: "line", before: SLOTS.warnings });
    const at = layers.findIndex((l) => l.id === buildings3dBefore(layers, false, false));
    expect(layers[at]!.id).toBe(SLOTS.base);
    expect(layers[at - 1]!.id).toBe("imagery");
  });
  it("stand over the ground they're colored like, in just that color, on a map with colors of its own", () => {
    const layers = layersWith({ id: "past-found", type: "fill", before: SLOTS.flood });
    expect(buildings3dBefore(layers, false, false, true)).toBe(SLOTS.buildings);
    const paint = buildings3dPaint({ dark: true, satellite: false, terrain: false, weather: false, own: { has: ["has", "e"], color: "#ff0000", opacity: 0.95 } });
    for (const part of ["fill-extrusion-color", "fill-extrusion-roof-color"]) expect((paint[part] as unknown[]).slice(0, 3), part).toEqual(["case", ["has", "e"], "#ff0000"]);
    expect([paint["fill-extrusion-opacity"], paint["fill-extrusion-ambient-occlusion-wall-intensity"]]).toEqual([0.95, 0]);
  });
  it("look the same whether a height is known or guessed", () => {
    const all = JSON.stringify([buildings3dPaint({ dark: true, satellite: false, terrain: false, weather: false }), buildings3dFilter("less"), buildingTop, buildingFoot]);
    expect(all).not.toContain('"g"');
  });
  it("hide the lines and small names on the streets behind them, but no big street's name and nothing else", () => {
    const name = (id: string, sourceLayer = "roads") => liesOnStreet({ id, type: "symbol", sourceLayer });
    expect(liesOnStreet({ id: "street-small-line", type: "line" })).toBe(true);
    expect([name("roadname_minor"), name("early-roadname_sec")]).toEqual([true, true]);
    for (const id of ["roadname_mot", "roadname_pri", "early-roadname_pri", "road_number"]) expect(name(id), id).toBe(false);
    expect([name("place_suburb", "places"), liesOnStreet({ id: "warn-line", type: "line" }), liesOnStreet({ id: "path", type: "line" })]).toEqual([false, false, false]);
  });
  it("hide no area and no line on 3D terrain, whatever slot it is in: they come right over the last one, and are thinner", () => {
    const slots = Object.values(SLOTS);
    for (const slot of slots) for (const type of ["fill", "line"]) {
      const layers = layersWith({ id: "it", type, before: slot });
      const at = layers.findIndex((l) => l.id === buildings3dBefore(layers, true, true));
      expect(at === -1 ? layers.length : at, `${type} in ${slot}`).toBeGreaterThan(layers.findIndex((l) => l.id === "it"));
    }
    const opacity = (terrain: boolean, weather: boolean) => buildings3dPaint({ dark: true, satellite: false, terrain, weather })["fill-extrusion-opacity"] as number;
    expect(opacity(true, true)).toBeLessThanOrEqual(0.25);
    expect([opacity(true, false), opacity(false, true), opacity(false, false)]).toEqual([1, 1, 1]);
  });
  it("cut no sign and no name in two when they're solid on terrain, and leave what lies flat together", () => {
    const layers = layersWith({ id: "sign-hospitals", type: "symbol", before: SLOTS.signs }, { id: "radar", type: "raster", before: SLOTS.radar });
    const at = layers.findIndex((l) => l.id === buildings3dBefore(layers, true, false));
    const base = layers.findIndex((l) => l.id === SLOTS.base);
    // The first of all signs and names over the basemap: nothing of that kind lies under them, and no break is added.
    expect(layers[at]!.type).toBe("symbol");
    expect(at).toBeGreaterThan(base);
    expect(layers.slice(base, at).filter((l) => l.type === "symbol")).toEqual([]);
    expect(at).toBeLessThanOrEqual(layers.findIndex((l) => l.id === "sign-hospitals"));
  });
  it("leave signs alone that no area or line lies over", () => {
    const layers = layersWith({ id: "warning", type: "fill", before: SLOTS.warnings }, { id: "path", type: "line", before: SLOTS.tracks }, { id: "tornado", type: "symbol", before: SLOTS.debris });
    const at = layers.findIndex((l) => l.id === buildings3dBefore(layers, true, true));
    expect(at).toBeGreaterThan(layers.findIndex((l) => l.id === "path"));
    expect(at).toBeLessThan(layers.findIndex((l) => l.id === "tornado"));
  });
  it("find the same place again once they are there", () => {
    expect(buildings3dBefore([{ id: SLOTS.warnings, type: "background" }, { id: "buildings-3d", type: "fill-extrusion" }, { id: "name", type: "symbol" }], true, true)).toBe("name");
  });
});
