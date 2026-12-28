import type { Map as MlMap } from "maplibre-gl";
import { describe, expect, it, vi } from "vitest";
import { GroundLayers, LAND_LAYER, LIGHT_LAYER } from "@/lib/living/ground-layer";
import { LOOKS } from "@/lib/living/looks";
import { OVER_ALL, PlainUnder } from "@/lib/living/plain-under";
import { UNDER_ALL } from "@/lib/radar/joined-basics";
import { SLOTS } from "../map-view";
import { underLines, WARNED } from "./living-layer";

/** A map that only knows the order of its layers. */
function layered(...ids: string[]) {
  return {
    ids,
    on() {},
    off() {},
    triggerRepaint() {},
    getLayersOrder: () => [...ids],
    getLayer: (id: string) => (ids.includes(id) ? { id } : undefined),
    addLayer: (l: { id: string }, before?: string) => void ids.splice(before ? ids.indexOf(before) : ids.length, 0, l.id),
    removeLayer: (id: string) => void ids.splice(ids.indexOf(id), 1),
  };
}

describe("the order on the living map", () => {
  const order = ["water", LAND_LAYER, "roads", LIGHT_LAYER, WARNED, SLOTS.base, "radar"];
  const begin = () => {
    const map = layered("water", "roads", SLOTS.base, "radar");
    const ground = new GroundLayers(LOOKS.dark, 0);
    const attach = () => ground.attach(map as unknown as MlMap, "roads", () => underLines(map as unknown as MlMap));
    return { map, ground, attach, warn: () => map.addLayer({ id: WARNED }, SLOTS.base) };
  };
  it("has the plain band of a warning's line above the city lights, whichever comes first", () => {
    const first = begin();
    first.attach();
    first.warn();
    expect(first.map.ids).toEqual(order);
    const later = begin();
    later.warn();
    later.attach();
    expect(later.map.ids).toEqual(order);
  });
  it("keeps it there when the look changes and comes back", () => {
    const { map, ground, attach, warn } = begin();
    attach();
    warn();
    ground.setLook(LOOKS.light);
    expect(map.ids).not.toContain(LIGHT_LAYER);
    ground.setLook(LOOKS.dark);
    expect(map.ids).toEqual(order);
  });
});

describe("plain ground under the radar", () => {
  const on = (map: ReturnType<typeof layered>, told: (works: boolean) => void = () => {}) => {
    const under = new PlainUnder([0, 0, 0], told);
    under.attach(map as unknown as MlMap, SLOTS.outlook, SLOTS.radar);
    return under;
  };
  it("has every kind of radar picture between its two layers, also those that come later", () => {
    const map = layered(SLOTS.base, "outlook", SLOTS.outlook, "radar-lyr-canada", SLOTS.heat, "radar-lyr-1", SLOTS.radar, "street-lines", SLOTS.streets, SLOTS.warnings);
    const under = on(map);
    map.addLayer({ id: "radar-lyr-2" }, SLOTS.radar);
    map.addLayer({ id: "radar-lyr-canada-2" }, SLOTS.heat);
    map.addLayer({ id: "later-outlook" }, SLOTS.outlook);
    map.addLayer({ id: "more-streets" }, SLOTS.streets);
    const between = map.ids.slice(map.ids.indexOf(UNDER_ALL) + 1, map.ids.indexOf(OVER_ALL));
    expect(between).toEqual(["radar-lyr-canada", "radar-lyr-canada-2", SLOTS.heat, "radar-lyr-1", "radar-lyr-2", SLOTS.radar]);
    under.detach(true);
    expect(map.ids).not.toContain(UNDER_ALL);
    expect(map.ids).not.toContain(OVER_ALL);
  });
  it("says so where it can't be done, before it has changed anything", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const told: boolean[] = [];
    const layers: { prerender?: (gl: unknown) => void; render?: (gl: unknown) => void }[] = [];
    const map = layered(SLOTS.outlook, SLOTS.radar);
    const add = map.addLayer;
    map.addLayer = (l, before) => (layers.push(l as (typeof layers)[number]), add(l, before));
    on(map, (works) => told.push(works));
    // Smoothed edges: a copy at half the size can't be had. Nothing else may be asked of the graphics card.
    const gl = { getContextAttributes: () => ({ antialias: true }) };
    for (const l of layers) l.prerender?.(gl);
    for (const l of layers) l.render?.(gl);
    expect(told).toEqual([false]);
  });
});
