import type { Map as MlMap } from "maplibre-gl";
import { expect, it, vi } from "vitest";
import { SLOTS } from "@/lib/map/dress";
import { buildings3dBefore } from "@/lib/map/buildings-3d";
import { drawOutlines, GROUND_OUTLINE } from "./ground-outline-layer";

vi.mock("@/lib/living/gl", () => ({}));

/** A map's layers from the ground up, on terrain. */
function map(...ids: [string, string][]) {
  let layers = ids.map(([id, type]) => ({ id, type }));
  const heard = new Set<() => void>();
  let changes = 0;
  const put = (l: { id: string; type: string }, before?: string) => {
    layers = layers.filter((x) => x.id !== l.id);
    const at = layers.findIndex((x) => x.id === before);
    layers.splice(at < 0 ? layers.length : at, 0, l);
    changes++;
    heard.forEach((f) => f());
  };
  const m = {
    getLayersOrder: () => layers.map((l) => l.id),
    getLayer: (id: string) => layers.find((l) => l.id === id),
    addLayer: (l: { id: string; type: string }, before?: string) => put(l, before),
    moveLayer: (id: string, before?: string) => put(layers.find((l) => l.id === id)!, before),
    on: (_: string, f: () => void) => heard.add(f),
    off: (_: string, f: () => void) => heard.delete(f),
  };
  return { m: m as unknown as MlMap, order: () => layers.map((l) => l.id), changes: () => changes, add: put };
}

it("lies over all that is painted onto the ground and over the buildings, under the names, also over what comes later, and the two leave each other alone", () => {
  const { m, order, changes, add } = map(["land", "fill"], [SLOTS.warnings, "background"], ["warn-line", "line"], ["place", "symbol"]);
  drawOutlines(m);
  expect(order()).toEqual(["land", SLOTS.warnings, "warn-line", GROUND_OUTLINE, "place"]);
  const buildings = () => buildings3dBefore(order().map((id) => ({ id, type: m.getLayer(id)!.type })), true, true);
  add({ id: "buildings-3d", type: "fill-extrusion" }, buildings());
  add({ id: "storm-path", type: "line" }, "place");
  add({ id: "buildings-3d", type: "fill-extrusion" }, buildings());
  expect(order()).toEqual(["land", SLOTS.warnings, "warn-line", "storm-path", "buildings-3d", GROUND_OUTLINE, "place"]);
  expect(buildings()).toBe(GROUND_OUTLINE);
  expect(changes()).toBeLessThan(8);
});
