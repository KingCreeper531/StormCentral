import { describe, expect, it } from "vitest";
import { fromMap, piecesFor, sheetOf } from "./from-map";
import { latToY, lonToX, mapTileZoom, viewGrid } from "./nowcast-view";
import { tilesFor, wmsTileUrl, wmsUrl } from "./nowcast-tiles";
import { readingGrid } from "./reading";
import { wideGrid } from "./sight";

/** Stricter than the ring's: a square of 320 km around a place, of which little may be missing. */
const SQUARE = { strips: 2, missing: 0.5 };
const NOAA = { minzoom: 0, maxzoom: 7, tileSize: 512 };
const WORLD = 2 * Math.PI * 6378137;
/** A phone's view of a map (390 × 540 px) at a zoom, its middle off the place by parts of the view. */
function phone(lat: number, lon: number, zoom: number, dx = 0, dy = 0, [w, h] = [390, 540]): readonly [number, number, number, number] {
  const m = WORLD / (512 * 2 ** zoom);
  const [x, y] = [lonToX(lon) + dx * w * m, latToY(lat) + dy * h * m];
  const lonOf = (v: number) => (v / 6378137) * (180 / Math.PI);
  const latOf = (v: number) => (2 * Math.atan(Math.exp(v / 6378137)) - Math.PI / 2) * (180 / Math.PI);
  return [lonOf(x - (w / 2) * m), latOf(y - (h / 2) * m), lonOf(x + (w / 2) * m), latOf(y + (h / 2) * m)];
}

describe("a square of the map from what's loaded", () => {
  it("leaves no gap: every pixel is on one of the map's tiles or on a strip, over many views", () => {
    let seed = 11;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let [used, whole] = [0, 0];
    for (let i = 0; i < 400; i++) {
      const [lat, lon, zoom] = [34 + random() * 14, -120 + random() * 50, 5.5 + random() * 3];
      const view = phone(lat, lon, zoom, random() - 0.5, random() - 0.5);
      const g = readingGrid(lat, lon);
      const plan = fromMap(g, NOAA, { view, z: mapTileZoom(zoom) }, SQUARE);
      if (!plan) continue;
      used++;
      if (!plan.strips.length) whole++;
      const { cover, strips } = plan;
      const [kx, ky] = [cover.width / g.width, cover.height / g.height];
      for (let y = 0; y < g.height; y += 3)
        for (let x = 0; x < g.width; x += 3) {
          const strip = strips.some((s) => x >= s.x && x < s.x + s.width && y >= s.y && y < s.y + s.height);
          const [px, py] = [(x + 0.5) * kx, (y + 0.5) * ky];
          if (!strip && !cover.tiles.some((t) => px >= t.px && px < t.px + 512 && py >= t.py && py < t.py + 512)) throw new Error(`gap at ${x},${y} of view ${view}`);
        }
      // Only tiles the map shows: anything else would be loaded for this alone.
      const size = WORLD / 2 ** Math.min(7, mapTileZoom(zoom));
      for (const t of cover.tiles) {
        const [w, n] = [t.x * size - WORLD / 2, WORLD / 2 - t.y * size];
        expect(w < lonToX(view[2]) && w + size > lonToX(view[0]) && n > latToY(view[1]) && n - size < latToY(view[3])).toBe(true);
      }
      // The strips lie on the grid's own pixels, so they're picked where the whole picture's would be.
      for (const s of strips) expect((s.east - s.west) / s.width).toBeCloseTo((g.east - g.west) / g.width, 6);
    }
    expect(used).toBeGreaterThan(150);
    expect(whole).toBeGreaterThan(30);
  });

  it("isn't tried where the map is elsewhere, close in on a corner, or too coarse", () => {
    const g = readingGrid(40.7, -74.2);
    expect(fromMap(g, NOAA, { view: phone(35, -97, 7), z: 7 }, SQUARE)).toBeNull();
    expect(fromMap(g, NOAA, { view: phone(40.7, -74.2, 4), z: 4 }, SQUARE)).toBeNull();
    expect(fromMap(g, NOAA, { view: phone(42.4, -72, 9), z: 9 }, SQUARE)).toBeNull();
  });

  it("asks for a narrow strip where Newark's place reaches past the map's tiles", () => {
    const plan = fromMap(readingGrid(40.735, -74.172), NOAA, { view: phone(41.3, -73.6, 6.5), z: 7 }, SQUARE)!;
    expect(plan.strips.map((s) => [s.x, s.y, s.height])).toEqual([[0, 0, 320]]);
    expect(plan.strips[0]!.width).toBeLessThan(20);
  });
});

describe("the sheet the map's tiles are laid on", () => {
  const RADAR = { minzoom: 0, maxzoom: 10, tileSize: 512 };
  const RING = { strips: 4, missing: 0.85 };
  const sheetFor = (zoom: number, screen: [number, number]) => {
    const view = phone(35.33, -97.28, zoom, 0, 0, screen);
    const wide = wideGrid(view, viewGrid(view));
    const plan = wide && fromMap(wide, RADAR, { view, z: mapTileZoom(zoom) }, RING);
    return plan && { plan, wide: wide!, sheet: sheetOf(plan.cover, 512, wide!) };
  };

  it("is never larger than what the map shows of a single radar, whatever the screen", () => {
    let whole = 0;
    let most = 0;
    let tooMany = 0;
    for (const screen of [[412, 923], [1280, 800], [2350, 1440], [3840, 2160]] as [number, number][])
      for (let zoom = 6; zoom <= 11; zoom += 0.25) {
        const got = sheetFor(zoom, screen);
        if (!got) continue;
        whole = Math.max(whole, got.plan.cover.width * got.plan.cover.height);
        if (!got.sheet) tooMany++;
        else most = Math.max(most, got.sheet.width * got.sheet.height);
      }
    // The wide area at the tiles' sharpness, as it was laid out at first.
    expect(whole).toBeGreaterThan(50_000_000);
    expect(most).toBeLessThanOrEqual(16_000_000);
    expect(tooMany).toBeGreaterThan(0);
    // A phone's always fits.
    for (let zoom = 6; zoom <= 11; zoom += 0.25) expect(sheetFor(zoom, [412, 923])?.sheet).not.toBeNull();
  });

  it("lies where its tiles do on the grid, to the fraction", () => {
    const { plan, wide, sheet } = sheetFor(8.5, [412, 923])!;
    const [x, y, w, h] = sheet!.on;
    const k = wide.width / plan.cover.width;
    plan.cover.tiles.forEach((t, i) => {
      const [tx, ty] = sheet!.at[i]!;
      expect(x + (tx / sheet!.width) * w).toBeCloseTo(t.px * k, 6);
      expect(y + (ty / sheet!.height) * h).toBeCloseTo((t.py * wide.height) / plan.cover.height, 6);
    });
  });
});

describe("the pictures for an estimate that reaches a little past the map", () => {
  const RADARS = [{ minzoom: 0, maxzoom: 7, tileSize: 512 }, { minzoom: 0, maxzoom: 10, tileSize: 512 }];
  const area = (p: { width: number; height: number }) => p.width * p.height;

  it("lie on every pixel once, are the map's own tiles where it has them, and little else", () => {
    let seed = 5;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let [squares, pieces, cut] = [0, 0, 0];
    for (let i = 0; i < 300; i++) {
      const { maxzoom, tileSize } = RADARS[i % 2]!;
      const zoom = 5 + random() * 5;
      const view = phone(27 + random() * 20, -122 + random() * 50, zoom, 0, 0, i % 3 ? [390, 620] : [2560, 1305]);
      const g = viewGrid(view);
      const z = Math.min(maxzoom, mapTileZoom(zoom));
      const cover = tilesFor(g, z, tileSize);
      const got = piecesFor(g, view, z, tileSize);
      squares += cover.tiles.length * tileSize ** 2;
      pieces += got.reduce((sum, p) => sum + area(p), 0);
      if (got.some((p) => "box" in p)) cut++;
      for (let k = 0; k < 400; k++) {
        const [x, y] = [random() * cover.width, random() * cover.height];
        expect(got.filter((p) => x >= p.x && x < p.x + p.width && y >= p.y && y < p.y + p.height)).toHaveLength(1);
      }
      for (const p of got) {
        if (!("box" in p)) continue;
        // On the tiles' own pixels, or something else would be picked than from the square.
        for (const v of [p.x - cover.tiles[0]!.px, p.y - cover.tiles[0]!.py]) expect(Math.abs(v - Math.round(v))).toBeLessThan(1e-6);
        const mx = (g.east - g.west) / cover.width;
        expect(p.box.west).toBeCloseTo(g.west + p.x * mx, 2);
        expect(p.box.north).toBeCloseTo(g.north - p.y * mx, 2);
        expect((p.box.east - p.box.west) / p.width).toBeCloseTo(mx, 6);
        expect((p.box.north - p.box.south) / p.height).toBeCloseTo(mx, 6);
      }
    }
    expect(cut).toBeGreaterThan(100);
    expect(pieces / squares).toBeLessThan(0.75);
  });

  it("cost Albany's phone one narrow strip instead of two squares that the map doesn't show", () => {
    const view = phone(42.65, -73.75, 6, 0, 0, [390, 500]);
    const g = viewGrid(view);
    const got = piecesFor(g, view, 6, 512);
    const strips = got.filter((p) => "box" in p);
    expect(tilesFor(g, 6, 512).tiles).toHaveLength(6);
    expect(got.length - strips.length).toBe(4);
    expect(strips.map((p) => p.height < 40)).toEqual([true]);
    // Asked for as the map asks: its own from the browser's cache.
    const template = "https://noaa.test/?bbox={bbox-epsg-3857}&width=512&height=512";
    const own = new Set(tilesFor(g, 6, 512).tiles.map((t) => wmsTileUrl(template, t)));
    for (const p of got) if ("tile" in p) expect(own.has(wmsTileUrl(template, p.tile))).toBe(true);
    for (const p of strips) if ("box" in p) expect(wmsUrl(template, p.box)).toContain(`width=${p.width}&height=${p.height}`);
  });

  it("are the squares as ever over the date line", () => {
    const view = [178, 50, 182, 55] as const;
    const g = { ...viewGrid([177, 50, 180, 55]), east: viewGrid([177, 50, 180, 55]).east + 300_000 };
    expect(piecesFor(g, view, 6, 512).every((p) => "tile" in p)).toBe(true);
  });
});
