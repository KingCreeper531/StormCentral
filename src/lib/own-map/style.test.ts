import { featureFilter } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import { DARK_LAND, DARK_WATER } from "../map/style";
import { CITIES_SOURCE, OWN_LOOKS, ownStyle, type OwnLook } from "./style";

const layer = ownStyle({ look: "light", lang: "en", origin: "https://example.com" }).layers.find((l) => l.id === "roadname_pri") as unknown as { filter: never };
const named = (name: string, zoom: number, more: Record<string, unknown> = {}) => featureFilter(layer.filter, "layers[0].filter").filter({ zoom } as never, { type: 2, properties: { kind: "major_road", kind_detail: "primary", name, ...more } } as never);

describe("the names of streets on our own map", () => {
  it("are there from the start in Latin letters, whatever they begin with", () => {
    for (const name of ["Main Street", "9th Avenue", "Łódzka", "ʻOlohana Street", "’Aiea Heights Drive", "Ấp Bắc", "Đường 3 Tháng 2"]) expect(named(name, 14), name).toBe(true);
  });
  it("come close in where few who look can read them", () => {
    for (const name of ["شارع التحرير", "新大橋通り", "Невский проспект", "Λεωφόρος Συγγρού"]) expect([named(name, 14), named(name, 17)], name).toEqual([false, true]);
  });
  it("stay as they are on CARTO's tiles", () => {
    expect(named("شارع التحرير", 14, { sort_rank: 400 })).toBe(true);
  });
});

const layers = (look: OwnLook) => ownStyle({ look, lang: "en", origin: "https://example.com" }).layers as unknown as { id: string; filter: never; paint: Record<string, never> }[];
const paint = (look: OwnLook, id: string) => layers(look).find((l) => l.id === id)!.paint as Record<string, unknown>;
const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
const contrast = (a: string, b: string) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

describe("what people find themselves by", () => {
  it("has water one can tell from the land", () => {
    expect(contrast(DARK_WATER, DARK_LAND)).toBeGreaterThan(1.15);
    for (const look of OWN_LOOKS) expect(contrast(paint(look, "water")["fill-color"] as string, paint(look, "background")["background-color"] as string), look).toBeGreaterThan(1.15);
    expect(paint("dark", "water")["fill-color"]).toBe(DARK_WATER);
  });

  it("writes small places so that they are read over rain", () => {
    for (const look of OWN_LOOKS)
      for (const id of ["place_town", "place_village"]) {
        const p = paint(look, id);
        expect(contrast(p["text-color"] as string, p["text-halo-color"] as string), `${look} ${id}`).toBeGreaterThan(5.5);
        expect(p["text-halo-width"], `${look} ${id}`).toBeGreaterThanOrEqual(1.8);
      }
  });

  it("names Denver over the whole country, and once", () => {
    const style = ownStyle({ look: "dark", lang: "en", origin: "https://example.com" });
    const cities = (style.sources[CITIES_SOURCE] as unknown as { data: { features: { properties: { name: string } }[] } }).data.features.map((f) => f.properties.name);
    expect(cities).toContain("Denver");
    const tiles = featureFilter(layers("dark").find((l) => l.id === "place_city_dot")!.filter, "filter");
    const drawn = (name: string, zoom: number) => tiles.filter({ zoom } as never, { type: 1, properties: { kind: "locality", name, population_rank: 12, min_zoom: 4 } } as never);
    expect([drawn("Denver", 3), drawn("Denver", 4), drawn("Chicago", 3)]).toEqual([false, true, true]);
  });
});
