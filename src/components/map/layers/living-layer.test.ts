import type { Map as MlMap } from "maplibre-gl";
import { describe, expect, it, vi } from "vitest";
import { GroundLayers, LAND_LAYER, LIGHT_LAYER } from "@/lib/living/ground-layer";
import { LOOKS } from "@/lib/living/looks";
import { overRelief } from "@/lib/map/relief";
import { OVER_ALL, PlainUnder, UNDER_HOUSES } from "@/lib/living/plain-under";
import { UNDER_ALL } from "@/lib/radar/joined-basics";
import { SLOTS } from "../map-context";
import { markTop, TOP, underLines, WARNED } from "./living-layer";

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
  const order = ["water", LAND_LAYER, "roads", LIGHT_LAYER, WARNED, TOP, SLOTS.base, "radar"];
  const begin = () => {
    const map = layered("water", "roads", SLOTS.base, "radar");
    markTop(map as unknown as MlMap, new Set(["water", "roads", SLOTS.base]));
    const ground = new GroundLayers(LOOKS.dark, 0);
    const attach = () => ground.attach(map as unknown as MlMap, "roads", () => underLines(map as unknown as MlMap));
    return { map, ground, attach, warn: () => map.addLayer({ id: WARNED }, TOP) };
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

it("has its snow over the colors of the 3D ground, whichever was switched on first", () => {
  const SHADE = "terrain-shade";
  for (const livingFirst of [true, false]) {
    const map = layered("water", SHADE, SLOTS.base);
    const living = () => new GroundLayers(LOOKS.dark, 0).attach(map as unknown as MlMap, SHADE, () => SLOTS.base);
    const relief = () => map.addLayer({ id: "relief" }, overRelief(map, SHADE));
    if (livingFirst) living();
    relief();
    if (!livingFirst) living();
    expect(map.ids.slice(0, 4)).toEqual(["water", "relief", LAND_LAYER, SHADE]);
  }
});

describe("a plugin's picture below the radar", () => {
  const base = new Set(["water", "roads", SLOTS.base]);
  const plugin = (map: ReturnType<typeof layered>) => map.addLayer({ id: "plugin" }, SLOTS.base);
  const living = (map: ReturnType<typeof layered>) => {
    markTop(map as unknown as MlMap, base);
    new GroundLayers(LOOKS.dark, 0).attach(map as unknown as MlMap, "roads", () => underLines(map as unknown as MlMap));
  };
  it("lies over the city lights, whichever came first", () => {
    for (const steps of [[plugin, living], [living, plugin]]) {
      const map = layered("water", "roads", SLOTS.base, "radar");
      for (const step of steps) step(map);
      expect(map.ids).toEqual(["water", LAND_LAYER, "roads", LIGHT_LAYER, TOP, "plugin", SLOTS.base, "radar"]);
    }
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
  it("keeps a copy without the buildings in 3D, right over the living ground, whichever came first", () => {
    const base = new Set(["water", "roads", SLOTS.base]);
    const living = (map: ReturnType<typeof layered>) => {
      markTop(map as unknown as MlMap, base);
      new PlainUnder([0, 0, 0], () => {}).attach(map as unknown as MlMap, SLOTS.outlook, SLOTS.radar, TOP);
    };
    const buildings = (map: ReturnType<typeof layered>) => map.addLayer({ id: "buildings-3d" }, SLOTS.base);
    for (const steps of [[buildings, living], [living, buildings]]) {
      const map = layered("water", "roads", SLOTS.base, SLOTS.outlook, SLOTS.radar);
      for (const step of steps) step(map);
      expect(map.ids).toEqual(["water", "roads", TOP, UNDER_HOUSES, "buildings-3d", SLOTS.base, SLOTS.outlook, UNDER_ALL, SLOTS.radar, OVER_ALL]);
    }
  });
  it("is drawn into the ground's tiles on 3D terrain with all else the living map adds: one layer that isn't would start new, empty tiles, and rain would shine on snow instead of covering it", () => {
    const own: { id: string; type?: string; renderToTerrainTile?: unknown }[] = [];
    const map = layered("water", "roads", SLOTS.base, SLOTS.outlook, SLOTS.radar);
    const add = map.addLayer;
    map.addLayer = (l, before) => (own.push(l), add(l, before));
    markTop(map as unknown as MlMap, new Set(["water", "roads", SLOTS.base]));
    new GroundLayers(LOOKS.dark, 0).attach(map as unknown as MlMap, "roads", () => underLines(map as unknown as MlMap));
    new PlainUnder([0, 0, 0], () => {}).attach(map as unknown as MlMap, SLOTS.outlook, SLOTS.radar, TOP);
    const custom = own.filter((l) => l.type === "custom");
    expect(custom.map((l) => l.id).sort()).toEqual([LAND_LAYER, LIGHT_LAYER, OVER_ALL, UNDER_ALL, UNDER_HOUSES].sort());
    for (const l of custom) expect(l.renderToTerrainTile, l.id).toBeTypeOf("function");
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

describe("water on a flat map", () => {
  it("stays over the living land: the depth MapLibre has set for the layer is left on, for the kept picture too", () => {
    const calls: string[] = [];
    // A graphics card that takes everything, and says what was drawn with which test switched off.
    const off = new Set<string>();
    const gl = new Proxy({} as Record<string, unknown>, {
      get: (_, name: string) => {
        if (name === "drawingBufferWidth" || name === "drawingBufferHeight") return 100;
        if (/^[A-Z][A-Z0-9_]+$/.test(name)) return name;
        return (...a: unknown[]) => {
          if (name === "disable") off.add(a[0] as string);
          if (name === "enable") off.delete(a[0] as string);
          if (name === "drawArrays") calls.push(off.has("DEPTH_TEST") ? "over everything" : "by depth");
          if (name === "isContextLost") return false;
          return {};
        };
      },
    });
    type Layer = { id: string; prerender?: (gl: unknown) => void; render?: (gl: unknown, args: unknown) => void };
    const layers: Layer[] = [];
    const map = Object.assign(layered("water", SLOTS.base), { getZoom: () => 6, getBounds: () => ({ getWest: () => -100, getEast: () => -90, getNorth: () => 45, getSouth: () => 40 }) });
    const add = map.addLayer;
    map.addLayer = (l, before) => (layers.push(l as Layer), add(l, before));
    new GroundLayers(LOOKS.dark, 0).attach(map as unknown as MlMap, "water", () => SLOTS.base);
    const land = layers.find((l) => l.id === LAND_LAYER)!;
    const args = { defaultProjectionData: { mainMatrix: [], fallbackMatrix: [], tileMercatorCoords: [0, 0, 1, 1], clippingPlane: [0, 0, 0, 0], projectionTransition: 0 }, shaderData: { variantName: "", vertexShaderPrelude: "", define: "" } };
    land.prerender!(gl);
    // As it comes, made to be kept, and as kept.
    for (let i = 0; i < 3; i++) {
      off.clear();
      calls.length = 0;
      land.render!(gl, args);
      expect(calls.length).toBeGreaterThan(0);
      expect(new Set(calls)).toEqual(new Set(["by depth"]));
    }
  });
});
