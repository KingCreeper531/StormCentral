import { describe, expect, it } from "vitest";
import { fromMap } from "./from-map";
import { latToY, lonToX, mapTileZoom } from "./nowcast-view";
import { readingGrid } from "./reading";

const READING = { strips: 2, missing: 0.5 };
const NOAA = { minzoom: 0, maxzoom: 7, tileSize: 512 };
const WORLD = 2 * Math.PI * 6378137;
/** A phone's view of a map (390 × 540 px) at a zoom, its middle off the place by parts of the view. */
function phone(lat: number, lon: number, zoom: number, dx = 0, dy = 0): readonly [number, number, number, number] {
  const m = WORLD / (512 * 2 ** zoom);
  const [x, y] = [lonToX(lon) + dx * 390 * m, latToY(lat) + dy * 540 * m];
  const lonOf = (v: number) => (v / 6378137) * (180 / Math.PI);
  const latOf = (v: number) => (2 * Math.atan(Math.exp(v / 6378137)) - Math.PI / 2) * (180 / Math.PI);
  return [lonOf(x - 195 * m), latOf(y - 270 * m), lonOf(x + 195 * m), latOf(y + 270 * m)];
}

describe("a reading's picture from what the map has loaded", () => {
  it("leaves no gap: every pixel is on one of the map's tiles or on a strip, over many views", () => {
    let seed = 11;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let [used, whole] = [0, 0];
    for (let i = 0; i < 400; i++) {
      const [lat, lon, zoom] = [34 + random() * 14, -120 + random() * 50, 5.5 + random() * 3];
      const view = phone(lat, lon, zoom, random() - 0.5, random() - 0.5);
      const g = readingGrid(lat, lon);
      const plan = fromMap(g, NOAA, { view, z: mapTileZoom(zoom) }, READING);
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
    expect(fromMap(g, NOAA, { view: phone(35, -97, 7), z: 7 }, READING)).toBeNull();
    expect(fromMap(g, NOAA, { view: phone(40.7, -74.2, 4), z: 4 }, READING)).toBeNull();
    expect(fromMap(g, NOAA, { view: phone(42.4, -72, 9), z: 9 }, READING)).toBeNull();
  });

  it("asks for a narrow strip where Newark's place reaches past the map's tiles", () => {
    const plan = fromMap(readingGrid(40.735, -74.172), NOAA, { view: phone(41.3, -73.6, 6.5), z: 7 }, READING)!;
    expect(plan.strips.map((s) => [s.x, s.y, s.height])).toEqual([[0, 0, 320]]);
    expect(plan.strips[0]!.width).toBeLessThan(20);
  });
});
