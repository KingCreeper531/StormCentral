import { featureFilter } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import { ownStyle } from "./style";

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
