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

  it("lets go of the end a tile was given before: MapLibre would load it again at once, and again, for as long as it's there", async () => {
    vi.useFakeTimers();
    try {
      // As MapLibre's own (`Tile`, and `_setTileReloadTimer` of its TileManager), which the test below holds it to.
      class Real {
        expirationTime?: number;
        expiredRequestCount = 0;
        setExpiryData() {
          this.expirationTime = Date.now() + 300_000;
        }
      }
      let loads = 0;
      const source = {
        async loadTile(tile: Real) {
          loads++;
          tile.setExpiryData();
          if (!tile.expirationTime) return;
          setTimeout(() => void source.loadTile(tile), tile.expiredRequestCount ? 1000 : tile.expirationTime - Date.now());
        },
      };
      keepTiles(source, Date.now() + 420_000);
      await source.loadTile(new Real());
      // After 5 minutes once more, and after 10, when it's final: that's the last time.
      await vi.advanceTimersByTimeAsync(600_000);
      expect(loads).toBe(3);
      await vi.advanceTimersByTimeAsync(3_600_000);
      expect(loads).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves alone what it doesn't know", () => {
    for (const s of [undefined, null, {}, { loadTile: 1 }]) expect(() => keepTiles(s, 0)).not.toThrow();
  });

  it("goes by what MapLibre really does with a tile", () => {
    // Another version might do it in another way: then this is without effect, and everything loads again and again.
    const code = readFileSync(path.resolve("node_modules/maplibre-gl/dist/maplibre-gl-dev.mjs"), "utf8");
    expect(code).toMatch(/async loadTile\(tile\) \{[\s\S]{0,1500}tile\.setExpiryData\(/);
    expect(code).toMatch(/getExpiryTimeout\(\) \{\s+if \(this\.expirationTime\) \{/);
  });

  it("is for forecast pictures of a run that's all there, also when IEM was late with it", () => {
    const now = Date.UTC(2026, 11, 24, 9, 5);
    for (const f of hrrrFrames(now, now, 6)) expect(f.fixedFrom! - hrrrInit(now)).toBe(135 * 60_000);
  });
});
