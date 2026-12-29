import type { Map as MlMap } from "maplibre-gl";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PATH_SRC } from "@/components/map/layers/storm-path-style";
import { STORM_MARKS_SRC } from "@/components/map/layers/storm-marks-style";
import { TVS_SRC } from "@/components/map/layers/tvs-style";
import { WARNINGS_SRC } from "@/components/map/layers/warnings-style";
import { OVER_ALL } from "@/lib/living/plain-under";
import { UNDER_ALL } from "@/lib/radar/joined-basics";
import { SLOTS } from "./dress";
import { rainInView, weatherInView, weatherLayers, wetIn, wetSquares, type WorldBox } from "./weather-in-view";

describe("weather in the picture", () => {
  it("is everything of ours over the basemap, but not the map's own lines, signs and names", () => {
    const ids = ["satellite-map", "roads", SLOTS.base, "radar-lyr-1", "street-small-line", "sign-hospitals", "warn-line", UNDER_ALL, OVER_ALL, "own-peaks", "place_town", "storm-path"];
    const layers = [...ids.map((id) => ({ id, type: id.startsWith("slot-") ? "background" : "line", source: undefined as string | undefined })), { id: "lsr-dot", type: "symbol", source: "storm-reports" }, { id: "webcam-icon", type: "symbol", source: "webcams" }, { id: "airport", type: "circle", source: "aviation-airports" }];
    expect(weatherLayers(layers, new Set(["roads", "place_town"])).map((l) => l.id)).toEqual(["radar-lyr-1", "warn-line", "storm-path", "lsr-dot"]);
  });
  it("is found where it is in a tile, and only there", () => {
    const w = 256;
    const px = new Uint8Array(w * w * 4);
    // A small shower in the middle of the northeast quarter, and a stray dot in the southwest.
    for (const y of [64, 65, 66]) for (const x of [192, 193, 194]) px[(y * w + x) * 4 + 3] = 255;
    px[(200 * w + 30) * 4 + 3] = 255;
    const squares = wetSquares(px, w, w);
    const tileID = { wrap: 0, canonical: { x: 1, y: 1, z: 2 } };
    const box = (west: number, north: number, size: number): WorldBox => [west, north, west + size, north + size].map((v) => (1 + v) / 4) as WorldBox;
    expect(wetIn(squares, tileID, box(0.74, 0.24, 0.02)).wet).toBe(1);
    expect(wetIn(squares, tileID, box(0, 0, 1))).toEqual({ wet: 1, all: 64 * 64 });
    expect(wetIn(squares, tileID, box(0, 0, 0.49)).wet).toBe(0);
    expect(wetIn(squares, tileID, box(2, 0, 1)).all).toBe(0);
    // The same place in the next world to the east.
    expect(wetIn(squares, { ...tileID, wrap: 1 }, box(4.74, 0.24, 0.02)).wet).toBe(1);
  });
});

/** A map over Oklahoma City at zoom 15 with one picture of rain, a tile of zoom 8. */
function map({ wet = true, ...parts }: { wet?: boolean; state?: string; texture?: unknown; tileManagers?: unknown } = {}) {
  const [lng, lat, z] = [-97.5, 35.5, 8];
  const x = Math.floor(((lng + 180) / 360) * 2 ** z);
  const y = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z);
  const tile = { state: "loaded", timeAdded: 1, tileID: { wrap: 0, canonical: { x, y, z } }, texture: { texture: {}, size: [64, 64] }, ...parts };
  let reads = 0;
  const gl = new Proxy({}, { get: (_, name) => (name === "FRAMEBUFFER_COMPLETE" ? 1 : name === "checkFramebufferStatus" ? () => 1 : name === "readPixels" ? (...a: unknown[]) => (reads++, wet && (a[6] as Uint8Array).fill(255)) : () => null) });
  const near = { getWest: () => lng - 0.02, getEast: () => lng + 0.02, getNorth: () => lat + 0.02, getSouth: () => lat - 0.02 };
  const m = {
    getCanvas: () => ({ getContext: () => gl }),
    getCenter: () => ({ lng, lat }),
    getContainer: () => ({ clientWidth: 1000, clientHeight: 800 }),
    getZoom: () => 15,
    getPadding: () => ({}),
    getPitch: () => 50,
    getVerticalFieldOfView: () => 36.87,
    getBounds: () => near,
    getLayoutProperty: () => "visible",
    style: { tileManagers: "tileManagers" in parts ? parts.tileManagers : { rain: { getRenderableIds: () => ["1"], getTileByID: () => tile } } },
  };
  return { on: m as unknown as MlMap, tile, reads: () => reads };
}
const rain = [{ id: "radar-lyr-1", type: "raster", source: "rain" }];

describe("rain in the picture", () => {
  it("is told from a dry one, and each picture is read once until it's loaded anew", () => {
    const { on, tile, reads } = map();
    expect(rainInView(on, rain)).toBe("over");
    expect(rainInView(on, rain)).toBe("over");
    expect(reads()).toBe(1);
    tile.timeAdded = 2;
    rainInView(on, rain);
    expect(reads()).toBe(2);
    expect(rainInView(map({ wet: false }).on, rain)).toBe("none");
  });
  it("is what is seen while the loop stands, and all of its pictures while it plays", () => {
    const { on } = map();
    const seen = (opacity: number) => Object.assign(on, { getPaintProperty: () => opacity });
    // A forecast hour with rain that nobody has gone to.
    expect(rainInView(seen(0), rain, Infinity, false)).toBe("none");
    expect(rainInView(seen(0), rain, Infinity, true)).toBe("over");
    expect(rainInView(seen(0.85), rain, Infinity, false)).toBe("over");
    // Other pictures are not the loop's: a model's forecast plays by a bar of its own.
    expect(rainInView(seen(0), [{ ...rain[0]!, id: "model-field-1" }], Infinity, false)).toBe("over");
    expect(weatherInView(Object.assign(seen(0), { queryRenderedFeatures: () => [{}] }), [...rain, { id: "warn-fill", type: "fill", source: WARNINGS_SRC }], false, false, false)).toEqual({ any: true, weather: false });
  });
  it("counts where nobody can tell, as when an update of MapLibre has renamed a part: solid buildings would hide it for good", () => {
    const lost = { nothing: map({ wet: false, tileManagers: undefined }), source: map({ wet: false, tileManagers: {} }), ways: map({ wet: false, tileManagers: { rain: {} } }), picture: map({ wet: false, texture: undefined }), size: map({ wet: false, texture: { texture: {} } }), state: map({ wet: false, state: undefined }) };
    for (const [part, { on }] of Object.entries(lost)) expect(rainInView(on, rain), part).toBe("some");
  });
  it("is a small shower too, close in: a pixel of the scan fills much of the picture there, though it's no patch", () => {
    // Four pixels of a tile of 256 by 256: the one under the place, and its neighbors to the south and east.
    const w = 256;
    const { on } = map({ wet: false });
    const { lng, lat } = on.getCenter();
    const world = [((lng + 180) / 360) * 2 ** 8, ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** 8] as const;
    const [x, y] = world.map((v) => Math.floor((v % 1) * w)) as [number, number];
    const px = new Uint8Array(w * w * 4);
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) px[((y + j) * w + x + i) * 4 + 3] = 150;
    const gl = new Proxy({}, { get: (_, name) => (name === "FRAMEBUFFER_COMPLETE" ? 1 : name === "checkFramebufferStatus" ? () => 1 : name === "readPixels" ? (...a: unknown[]) => (a[6] as Uint8Array).set(px) : () => null) });
    const tile = { state: "loaded", timeAdded: 1, tileID: { wrap: 0, canonical: { x: Math.floor(world[0]), y: Math.floor(world[1]), z: 8 } }, texture: { texture: {}, size: [w, w] } };
    Object.assign(on, { getCanvas: () => ({ getContext: () => gl }), queryRenderedFeatures: () => [], style: { tileManagers: { rain: { getRenderableIds: () => ["1"], getTileByID: () => tile } } } });
    expect(rainInView(on, rain)).toBe("dots");
    // Shadows and lit windows go. Houses on terrain don't turn to glass for it, nor does a flat city go dark.
    for (const terrain of [true, false]) expect(weatherInView(on, rain, terrain, false)).toEqual({ any: true, weather: false });
    // A shower of three by three beside the place, in the same square of the tile: in sight or not, it isn't over it.
    px.fill(0);
    const side = x % 4 < 2 ? 2 : -4;
    for (let j = -1; j < 2; j++) for (let i = 0; i < 3; i++) px[((y + j) * w + x + side + i) * 4 + 3] = 150;
    tile.timeAdded = 2;
    expect(rainInView(Object.assign(on, { getZoom: () => 17 }), rain)).toBe("some");
    Object.assign(on, { getZoom: () => 15 });
    px.fill(0);
    px[(y * w + x) * 4 + 3] = 150;
    tile.timeAdded = 3;
    // Some streets away, and farther out, where a stray dot is in view on nearly every day.
    expect(rainInView(Object.assign(on, { getCenter: () => ({ lng: lng + 0.1, lat }), getBounds: () => ({ getWest: () => lng + 0.09, getEast: () => lng + 0.11, getNorth: () => lat + 0.01, getSouth: () => lat - 0.01 }) }), rain)).toBe("none");
    expect(rainInView(Object.assign(on, { getCenter: () => ({ lng, lat }), getZoom: () => 9 }), rain)).toBe("none");
  });
  it("isn't there while its picture loads, and new ones wait where only so many may be looked at", () => {
    expect(rainInView(map({ state: "loading", texture: undefined }).on, rain)).toBe("none");
    const { on, reads } = map();
    expect(rainInView(on, rain, 0)).toBe("none");
    expect(reads()).toBe(0);
    expect(rainInView(on, rain, 1)).toBe("over");
    expect(rainInView(on, rain, 0)).toBe("over");
  });
});

describe("a warning, a watch or a storm's outline in view", () => {
  const drawn = [
    { id: "warn-fill", type: "fill", source: WARNINGS_SRC },
    { id: "warn-line", type: "line", source: WARNINGS_SRC },
    { id: "storm-path-cone", type: "fill", source: PATH_SRC },
    { id: "auto-outlook-fill", type: "fill", source: "auto-outlook" },
    { id: "tropical-cone", type: "fill", source: "tropical" },
    { id: "tvs-mark", type: "symbol", source: TVS_SRC },
    { id: "storm-marks-dot", type: "circle", source: STORM_MARKS_SRC },
    { id: "lsr-dot", type: "symbol", source: "storm-reports" },
  ];
  /** Dry by its radar, and `shown` is all that's in the picture. */
  const dry = (shown: string | null) => {
    const { on } = map({ wet: false });
    return Object.assign(on, { queryRenderedFeatures: (_: unknown, { layers }: { layers: string[] }) => (shown && layers.includes(shown) ? [{}] : []) }) as MlMap;
  };
  const all = weatherLayers([{ id: SLOTS.base, type: "background" }, ...rain, ...drawn], new Set());

  it("makes the city on terrain glass whatever the radar says, while the map moves too", () => {
    expect(all.map((l) => l.id)).toEqual([...rain, ...drawn].map((l) => l.id));
    for (const { id } of drawn) for (const moves of [false, true]) expect(weatherInView(dry(id), all, true, moves), id).toEqual({ any: true, weather: true });
    expect(weatherInView(dry(null), all, true, false)).toEqual({ any: false, weather: false });
  });
  it("puts the windows out on flat ground, where it's drawn over solid buildings", () => {
    for (const { id } of drawn) expect(weatherInView(dry(id), all, false, false), id).toEqual({ any: true, weather: false });
  });
});

describe("the inner parts of MapLibre that are read for it", () => {
  const source = (f: string) => readFileSync(path.join(import.meta.dirname, "../../../node_modules/maplibre-gl/src", f), "utf8");
  it.each([
    ["style/style.ts", ["tileManagers: Record<string, TileManager>"]],
    ["tile/tile_manager.ts", ["getRenderableIds(", "getTileByID(id: string): Tile | undefined"]],
    ["tile/tile.ts", ["tileID: OverscaledTileID", "state: TileState", "timeAdded", "texture: any"]],
    ["webgl/texture.ts", ["size: [number, number]", "texture: WebGLTexture"]],
    ["source/raster_tile_source.ts", ["tile.texture = context.createTexture(", "tile.state = 'loaded'"]],
  ])("are still in %s", (file, parts) => {
    const text = source(file);
    for (const part of parts) expect(text, `${part}: see weather-in-view.ts`).toContain(part);
  });
});
