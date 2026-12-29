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

describe("whether a picture is empty", () => {
  /** A canvas as far as it's needed: what's drawn covers what's there. `reads`: what comes of reading it. */
  const canvas = (reads: (px: Uint32Array) => Uint32Array = (px) => px) => {
    let made = 0;
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        constructor(readonly width: number, readonly height: number) {
          made++;
        }
        getContext() {
          const w = this.width;
          const px = new Uint32Array(w * this.height);
          return {
            clearRect: () => px.fill(0),
            fillRect: (x: number, y: number) => void (px[y * w + x] = 0xffffffff),
            drawImage(p: { width: number; height: number; dots: [number, number][] }, sx: number, sy: number, sw: number, sh: number) {
              for (const [x, y] of p.dots) if (x >= sx && x < sx + sw && y >= sy && y < sy + sh) px[(y - sy) * w + x - sx] = 0x01000000;
            },
            getImageData: () => ({ data: reads(px.slice()) }),
          };
        }
      },
    );
    return () => made;
  };
  const picture = (size: number, ...dots: [number, number][]) => ({ width: size, height: size, dots }) as unknown as ImageBitmap;
  /** Afresh: it keeps its canvas. */
  const look = async () => (vi.resetModules(), (await import("./empty-tiles")).isEmpty);

  it("finds the faintest dot, wherever it is, and one canvas is enough", async () => {
    const made = canvas();
    const empty = await look();
    expect(empty(picture(512))).toBe(true);
    for (const dot of [[0, 0], [511, 0], [0, 511], [511, 511], [127, 127], [128, 128], [300, 200]] as [number, number][]) expect(empty(picture(512, dot))).toBe(false);
    expect(empty(picture(256, [255, 255]))).toBe(false);
    expect(empty(picture(300, [299, 299]))).toBe(false);
    expect(empty(picture(256))).toBe(true);
    expect(made()).toBe(1);
  });

  it("is never yes where the browser gives back a blank picture, and it's asked anew the next time", async () => {
    let blank = true;
    const made = canvas((px) => (blank ? px.fill(0) : px));
    const empty = await look();
    expect(empty(picture(256, [5, 5]))).toBe(false);
    expect(empty(picture(256))).toBe(false);
    expect(made()).toBe(2);
    blank = false;
    expect(empty(picture(256))).toBe(true);
    expect(empty(picture(256, [5, 5]))).toBe(false);
  });

  it("is no where every picture that's read comes back in one colour", async () => {
    canvas((px) => px.fill(0xffffffff));
    expect((await look())(picture(256))).toBe(false);
  });
});
