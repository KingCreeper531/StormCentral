import { describe, expect, it } from "vitest";
import { SLOTS } from "./dress";
import { weatherLayers, wetIn, wetSquares, type WorldBox } from "./weather-in-view";

describe("weather in the picture", () => {
  it("is everything of ours over the basemap, but not the map's own lines, signs and names", () => {
    const ids = ["satellite-map", "roads", SLOTS.base, "radar-lyr-1", "street-small-line", "sign-hospitals", "warn-line", "own-peaks", "place_town", "lsr-dot", "storm-path"];
    const layers = ids.map((id) => ({ id, type: id.startsWith("slot-") ? "background" : "line" }));
    expect(weatherLayers(layers, new Set(["roads", "place_town"])).map((l) => l.id)).toEqual(["radar-lyr-1", "warn-line", "lsr-dot", "storm-path"]);
  });
  it("is found where it is in a tile, and only there", () => {
    const w = 256;
    const px = new Uint8Array(w * w * 4);
    // One wet pixel in the middle of the northeast quarter.
    px[(64 * w + 192) * 4 + 3] = 255;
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
