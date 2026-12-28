import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { leaveEmpty } from "./empty-tiles";

class Bitmap {
  constructor(
    readonly width: number,
    readonly rain: boolean,
  ) {}
  get height() {
    return this.width;
  }
}
const isDry = (b: unknown) => !(b as Bitmap).rain;

beforeEach(() => {
  vi.stubGlobal("ImageBitmap", Bitmap);
  vi.stubGlobal("OffscreenCanvas", class {});
});
afterEach(() => vi.unstubAllGlobals());

/** A raster source that makes its textures as MapLibre's does. */
function source(pictures: Record<string, unknown>) {
  const made: { size: number; of: unknown }[] = [];
  const pool: Record<number, { size: number; of: unknown; update(i: { width: number }): void }[]> = {};
  const painter = {
    context: {
      createTexture(i: { width: number }) {
        const t = { size: i.width, of: i as unknown, update: (x: unknown) => void (t.of = x) };
        made.push(t);
        return t;
      },
    },
    getTileTexture: (n: number) => pool[n]?.pop() ?? null,
  };
  class Raster {
    map = { painter, pixelRatio: 1 };
    asked: string[] = [];
    async loadTile(tile: { id: string; texture?: unknown; state?: string }) {
      this.asked.push(tile.id);
      const img = pictures[tile.id] as { width: number };
      if (!img) throw new Error("gone");
      const p = this.map.painter as { getTileTexture(n: number): { update(i: unknown): void } | null; context: typeof painter.context };
      const old = p.getTileTexture(img.width);
      if (old) old.update(img);
      tile.texture = old ?? p.context.createTexture(img);
      tile.state = "loaded";
    }
  }
  return { raster: new Raster(), made, pool, painter };
}

describe("radar tiles without rain", () => {
  it("take one pixel on the graphics card, the others what they need", async () => {
    const { raster, made } = source({ dry: new Bitmap(512, false), rain: new Bitmap(512, true) });
    leaveEmpty(raster, isDry);
    const tiles = [{ id: "dry" }, { id: "rain" }] as { id: string; state?: string }[];
    for (const t of tiles) await raster.loadTile(t);
    expect(made.map((m) => m.size)).toEqual([1, 512]);
    expect((made[0]!.of as { data: Uint8Array }).data).toEqual(new Uint8Array(4));
    expect(tiles.map((t) => t.state)).toEqual(["loaded", "loaded"]);
    expect(raster.asked).toEqual(["dry", "rain"]);
  });

  it("take over a texture that's left only when it fits", async () => {
    const { raster, made, pool, painter } = source({ dry: new Bitmap(256, false), rain: new Bitmap(256, true) });
    leaveEmpty(raster, isDry);
    const old = painter.context.createTexture(new Bitmap(256, true));
    pool[256] = [old as never];
    await raster.loadTile({ id: "dry" });
    expect(pool[256]).toHaveLength(1);
    await raster.loadTile({ id: "rain" });
    expect(pool[256]).toHaveLength(0);
    expect(made.map((m) => m.size)).toEqual([256, 1]);
    expect((old.of as Bitmap).rain).toBe(true);
  });

  it("are drawn as they are when a picture can't be looked at, and a failed one still fails", async () => {
    const { raster, made } = source({ a: new Bitmap(256, false) });
    leaveEmpty(raster, () => {
      throw new Error("no canvas");
    });
    await raster.loadTile({ id: "a" });
    expect(made.map((m) => m.size)).toEqual([256]);
    await expect(raster.loadTile({ id: "missing" })).rejects.toThrow("gone");
  });

  it("leave other sources alone", () => {
    for (const other of [undefined, null, {}, { loadTile: 1 }, { loadTile() {}, map: {} }]) expect(() => leaveEmpty(other)).not.toThrow();
  });

  it("MapLibre still makes a tile's texture the way this counts on", () => {
    const code = readFileSync("node_modules/maplibre-gl/dist/maplibre-gl-dev.mjs", "utf8");
    expect(code).toContain("tile.texture = this.map.painter.getTileTexture(img.width);");
    expect(code).toContain('tile.texture = context.createTexture(img, "rgba", {');
  });
});
