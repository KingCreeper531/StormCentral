import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { hrrrFrames } from "./hrrr";
import { hrrrInit } from "./hrrr-when";
import { keepTiles } from "./keep-tiles";

const expiry = vi.fn();
class Tile {
  setExpiryData(d: unknown) {
    expiry(d);
  }
}
class Source {
  map = "here";
  loaded: Tile[] = [];
  async loadTile(tile: Tile) {
    if (this.map !== "here") throw new Error("lost its source");
    this.loaded.push(tile);
    tile.setExpiryData({ cacheControl: "max-age=300" });
  }
}

describe("keepTiles", () => {
  it("loads tiles as ever, but doesn't let them run out once they're final", async () => {
    const [before, after] = [new Source(), new Source()];
    keepTiles(before, Date.now() + 60_000);
    keepTiles(after, Date.now() - 1);
    await before.loadTile(new Tile());
    expect(expiry).toHaveBeenCalledTimes(1);
    await after.loadTile(new Tile());
    expect(after.loaded).toHaveLength(1);
    expect(expiry).toHaveBeenCalledTimes(1);
  });

  it("leaves alone what it doesn't know", () => {
    for (const s of [undefined, null, {}, { loadTile: 1 }]) expect(() => keepTiles(s, 0)).not.toThrow();
  });

  it("goes by what MapLibre really does with a tile", () => {
    // Another version might do it in another way: then this is without effect, and everything loads again and again.
    const code = readFileSync(path.resolve("node_modules/maplibre-gl/dist/maplibre-gl-dev.mjs"), "utf8");
    expect(code).toMatch(/async loadTile\(tile\) \{[\s\S]{0,1500}tile\.setExpiryData\(/);
  });

  it("is for forecast pictures of a run that's all there, also when IEM was late with it", () => {
    const now = Date.UTC(2026, 11, 24, 9, 5);
    for (const f of hrrrFrames(now, now, 6)) expect(f.fixedFrom! - hrrrInit(now)).toBe(135 * 60_000);
  });
});
