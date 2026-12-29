import type { Map as MlMap } from "maplibre-gl";
import { beforeEach, expect, it, vi } from "vitest";
import { SELECTED, warningLayers, WARNINGS_SRC } from "./warnings-style";
import { useGeoJsonLayers as geoJsonLayers } from "./use-geojson-source";
import { warningsOver } from "./warnings-over-storm";

const page = vi.hoisted(() => ({ map: null as unknown, ends: [] as (() => void)[] }));
vi.mock("../map-context", () => ({ mapAlive: (m: unknown) => !!m, useMapContext: () => ({ map: page.map, font: ["a"] }), SLOTS: { tracks: "slot-tracks", warnings: "slot-warnings" } }));
// The hook as a page runs it: each effect once, right away, and what it leaves for the end.
vi.mock("react", async (real) => ({ ...(await real<object>()), useRef: (current: unknown) => ({ current }), useEffect: (f: () => (() => void) | void) => void page.ends.push(f() ?? (() => {})) }));

interface Layer {
  id: string;
  type: string;
  source?: string;
  filter?: unknown;
  paint?: Record<string, unknown>;
}
/** A map's style, as strict as MapLibre about a source's name and who uses it. */
class FakeMap {
  layers: Layer[] = [{ id: "slot-warnings", type: "background" }, { id: "storm-3d", type: "custom" }, { id: "slot-tracks", type: "background" }];
  sources = new Map<string, { setData: () => object }>();
  changes = 0;
  style = { addLayer: (l: Layer, before: string) => this.addLayer(l, before) };
  _update() {}
  on() {}
  off() {}
  getBounds = () => ({ getEast: () => 1, getWest: () => 0, getNorth: () => 1, getSouth: () => 0 });
  getPitch = () => 76;
  getStyle = () => ({ layers: structuredClone(this.layers) });
  getLayersOrder = () => this.layers.map((l) => l.id);
  getLayer = (id: string) => this.layers.find((l) => l.id === id);
  addLayer(l: Layer, before: string) {
    if (this.getLayer(l.id)) throw new Error(`Layer "${l.id}" already exists`);
    this.layers.splice(this.getLayersOrder().indexOf(before), 0, l);
  }
  removeLayer = (id: string) => void (this.layers = this.layers.filter((l) => l.id !== id));
  getFilter = (id: string) => this.getLayer(id)!.filter;
  setFilter = (id: string, f: unknown) => void (this.changes++, (this.getLayer(id)!.filter = f));
  getPaintProperty = (id: string, k: string) => this.getLayer(id)!.paint?.[k];
  setPaintProperty = (id: string, k: string, v: unknown) => void (this.changes++, (this.getLayer(id)!.paint = { ...this.getLayer(id)!.paint, [k]: v }));
  getSource = (id: string) => this.sources.get(id);
  addSource(id: string) {
    if (this.sources.has(id)) throw new Error(`Source "${id}" already exists.`);
    this.sources.set(id, { setData: () => this });
  }
  // MapLibre only says so and leaves it there.
  removeSource = (id: string) => void (this.layers.some((l) => l.source === id) || this.sources.delete(id));
}
let map: FakeMap;
const over = () => warningsOver(map as unknown as MlMap, "storm-3d");
const copies = () => map.getLayersOrder().filter((id) => id.endsWith("-over-storm"));
const switchOn = () => void geoJsonLayers(WARNINGS_SRC, { type: "FeatureCollection", features: [] }, (font) => warningLayers(font, true), "slot-warnings", { promoteId: "id" });
const switchOff = () => page.ends.splice(0).forEach((end) => end());
beforeEach(() => {
  page.map = map = new FakeMap();
  page.ends = [];
  switchOn();
  over();
});

it("lies over the storm in the warnings' own order, and is done with it after one look", () => {
  const lines = map.layers.filter((l) => l.type === "line" && !l.id.endsWith("-over-storm")).map((l) => `${l.id}-over-storm`);
  expect(lines.length).toBeGreaterThan(5);
  expect(copies()).toEqual(lines);
  expect(map.getLayersOrder().indexOf(lines[0]!)).toBeGreaterThan(map.getLayersOrder().indexOf("storm-3d"));
  map.changes = 0;
  over();
  expect(map.changes).toBe(0);
});

it("marks the warning that's open now, and no other", () => {
  for (const open of ["first", "second", ""]) {
    for (const id of SELECTED) map.setFilter(id, ["==", ["get", "id"], open]);
    over();
    for (const id of SELECTED) expect(map.getFilter(`${id}-over-storm`)).toEqual(["==", ["get", "id"], open]);
  }
});

it("goes with the warnings when they're switched off, and comes back with them", () => {
  switchOff();
  expect(copies()).toEqual([]);
  expect(map.getSource(WARNINGS_SRC)).toBeUndefined();
  over();
  expect(copies()).toEqual([]);
  expect(switchOn).not.toThrow();
  over();
  expect(copies().length).toBeGreaterThan(5);
});

it("uses a source that's still there again: no page falls over that", () => {
  switchOff();
  map.addSource(WARNINGS_SRC);
  expect(switchOn).not.toThrow();
});
