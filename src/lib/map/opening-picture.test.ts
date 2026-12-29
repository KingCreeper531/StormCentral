import { describe, expect, it } from "vitest";
import type { RadarFrame } from "../radar/frames";
import { noaaFrames, noaaLayerFor } from "../radar/noaa";
import { isNextScan, landZoom, LONGEST_MS, partGoes, pictureLayers, scanTiles, SETTLE_MS, shift, tilesOn, type FlatView } from "./opening-picture";

/** A flat map's view as MapLibre lays it out: 512 px are the world at zoom 0. */
function view(lat: number, lon: number, zoom: number, width: number, height: number): FlatView {
  const scale = 512 * 2 ** zoom;
  const x = (lon + 180) / 360;
  const y = (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;
  return { zoom, scale, x: width / 2 - x * scale, y: height / 2 - y * scale, width, height };
}
const PHONE = view(30.4383, -84.2807, 6, 393, 472);

describe("the picture's tiles", () => {
  it("cover the view and lie where they belong", () => {
    const tiles = tilesOn(PHONE, landZoom(6.4));
    expect(tiles.map((t) => `${t.z}/${t.x}/${t.y}`)).toEqual(["6/16/25", "6/17/25", "6/16/26", "6/17/26"]);
    for (const t of tiles) expect(t.size).toBe(512);
    expect(Math.min(...tiles.map((t) => t.left))).toBeLessThanOrEqual(0);
    expect(Math.max(...tiles.map((t) => t.left + t.size))).toBeGreaterThanOrEqual(PHONE.width);
    // Over the date line it's the same world again.
    expect(tilesOn(view(0, 180, 2, 400, 100), 2).map((t) => t.x)).toEqual([3, 0, 3, 0]);
  });

  it("are the ones the map asks for", () => {
    const [scan] = noaaFrames(noaaLayerFor(null, "N0Q")!, ["2026-12-23T18:08:00.000Z"], 12, 3_600_000);
    const urls = scanTiles(scan!, PHONE)!.map((t) => t.url);
    expect(urls.length).toBe(4);
    // Tile 6/17/26 (radar/nowcast-view.test has how MapLibre writes a box).
    const box = /bbox=([^&]*)/.exec(urls[3]!)![1]!.split(",").map(Number);
    const side = 40075016.6855785 / 64;
    [(17 - 32) * side, (32 - 27) * side, (18 - 32) * side, (32 - 26) * side].forEach((v, i) => expect(box[i]).toBeCloseTo(v, 3));
    // 256 px tiles come from one zoom further in, no further than the source has.
    const iem = { id: "a", time: 0, tileUrl: "https://iem.test/{z}/{x}/{y}.png", maxzoom: 8 } as RadarFrame;
    expect(scanTiles(iem, PHONE)![0]!.url).toMatch(/\/7\/\d+\/\d+\.png$/);
    expect(scanTiles({ ...iem, maxzoom: 5 }, PHONE)![0]!.z).toBe(5);
    expect(scanTiles({ ...iem, bounds: [-130, 40, -120, 50] }, PHONE)).toEqual([]);
    expect(scanTiles({ ...iem, image: { url: "", coordinates: [] as never } }, PHONE)).toBeNull();
  });
});

it("has the water and the borders in it, nothing else", () => {
  const layer = (id: string, type: string, source: string, filter?: unknown) => ({ id, type, "source-layer": source, filter });
  const layers = [
    { id: "background", type: "background" },
    layer("park", "fill", "landuse"),
    layer("water", "fill", "water"),
    layer("road_mot_fill", "line", "roads"),
    layer("boundary_state", "line", "boundaries", ["==", ["get", "kind_detail"], 4]),
    layer("place_town", "symbol", "places"),
  ];
  expect(pictureLayers(layers).map((l) => l.id)).toEqual(["water", "boundary_state"]);
});

describe("partGoes", () => {
  it("waits until the map has drawn the same, the scan until that has faded in", () => {
    expect(partGoes("land", 20_000, 15_000, null, true)).toBe(false);
    expect(partGoes("land", 20_000, 15_000, 20_000, true)).toBe(true);
    expect(partGoes("scan", 20_000 + SETTLE_MS - 1, 15_000, 20_000, true)).toBe(false);
    expect(partGoes("scan", 20_000 + SETTLE_MS, 15_000, 20_000, true)).toBe(true);
    // Not by the clock: what the map painted last may be half faded in.
    expect(partGoes("scan", 20_000 + SETTLE_MS, 15_000, 20_000, false)).toBe(false);
  });
  it("but not for ever, so that what is there shows", () => {
    expect(partGoes("scan", 15_000 + LONGEST_MS.scan, 15_000, null, false)).toBe(true);
    // The land lies under the map's own and hides nothing.
    expect(partGoes("land", 10 * 60_000, 15_000, null, true)).toBe(false);
    // The style isn't here yet: the plain map stands in after a while (map-view), and then its time runs.
    expect(partGoes("scan", 60_000, null, null, false)).toBe(false);
  });
});

it("knows the scan that came out after another", () => {
  const f = (id: string, minutes: number, more = {}) => ({ id, time: minutes * 60_000, tileUrl: "", maxzoom: 8, ...more });
  const now = f("KTLH-N0B-202612282340", 100);
  expect(isNextScan(now, f("KTLH-N0B-202612282345", 105))).toBe(true);
  expect(isNextScan(f("noaa-conus-2026-12-28T23:40:00Z", 100), f("noaa-conus-2026-12-28T23:42:00Z", 102))).toBe(true);
  // Another product or radar, an older scan, one much later, a forecast: the rain on the map isn't that.
  expect(isNextScan(now, f("KTLH-N0S-202612282345", 105))).toBe(false);
  expect(isNextScan(now, f("KEVX-N0B-202612282345", 105))).toBe(false);
  expect(isNextScan(now, f("KTLH-N0B-202612282335", 95))).toBe(false);
  expect(isNextScan(now, f("KTLH-N0B-202612290040", 160))).toBe(false);
  expect(isNextScan(now, f("KTLH-N0B-202612282345", 105, { forecast: true }))).toBe(false);
});

it("moves along with the map", () => {
  // Zoomed in once around the middle of the screen.
  const [x, y] = [300, 200];
  const to = { ...PHONE, zoom: PHONE.zoom + 1, scale: PHONE.scale * 2, x: x - (x - PHONE.x) * 2, y: y - (y - PHONE.y) * 2 };
  const s = shift(PHONE, to);
  expect(s.scale).toBe(2);
  expect(x * s.scale + s.x).toBeCloseTo(x);
  expect(y * s.scale + s.y).toBeCloseTo(y);
});
