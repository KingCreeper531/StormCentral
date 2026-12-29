import { describe, expect, it } from "vitest";
import "../i18n/all";
import { gapAt, nowcastLayers, viewMoved, viewOf, type NowcastBeside } from "@/hooks/use-nowcast";
import type { RadarFrame } from "./frames";
import { translator } from "@/lib/i18n/core";
import { DEFAULT_RADAR, normalizeRadar, type RadarSettings } from "@/store/app-store";
import {
  advectFrames,
  cleanMotion,
  echoCover,
  echoIntensity,
  estimateMotion,
  fieldIsReliable,
  layOver,
  leadFade,
  meanMotion,
  motionAround,
  motionAt,
  motionField,
  rainArea,
  uniformMotion,
  UNKNOWN,
  type Motion,
} from "./nowcast";
import { gridCorners, latToY, lonToX, motionPair, NOWCAST_LEADS, nowcastLabel, viewGrid } from "./nowcast-view";
import { tilesFor, tileUrl, tileZoom, wmsTileUrl, wmsUrl } from "./nowcast-tiles";
import { sampleMotion } from "../stormy/kernels/reference/frames";

const W = 160;
const H = 120;

/** A storm-like echo: a soft core with a ragged edge (texture for the matcher), centred at (cx, cy). */
function storm(cx: number, cy: number, w = W, h = H): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const r = Math.hypot(dx * 1.3, dy);
      const edge = 18 + 4 * Math.sin(Math.atan2(dy, dx) * 5);
      if (r < edge) out[y * w + x] = 1 + 4 * (1 - r / edge) + ((x * 7 + y * 13) % 5) * 0.1;
    }
  return out;
}

/** An RGBA image with one opaque square of colour `rgb` at (x0, y0). */
function square(x0: number, y0: number, size: number, rgb: [number, number, number], w = 64, h = 64): Uint8ClampedArray {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = y0; y < y0 + size; y++)
    for (let x = x0; x < x0 + size; x++) {
      const i = (y * w + x) * 4;
      px.set([...rgb, 255], i);
    }
  return px;
}

const alphaAt = (px: Uint8ClampedArray, x: number, y: number, w = 64) => px[(y * w + x) * 4 + 3]!;

describe("echoIntensity", () => {
  it("ranks radar colours from weak (blue) to strong (red, magenta), and nothing where it's transparent", () => {
    const colours: [number, number, number, number][] = [
      [0, 0, 0, 0],
      [40, 80, 230, 255], // blue
      [20, 200, 40, 255], // green
      [240, 230, 30, 255], // yellow
      [230, 20, 20, 255], // red
      [220, 30, 220, 255], // magenta
    ];
    const v = echoIntensity(colours.flat(), colours.length, 1);
    expect(v[0]).toBe(0);
    for (let i = 2; i < v.length; i++) expect(v[i]!).toBeGreaterThan(v[i - 1]!);
  });
});

describe("motion", () => {
  it("recovers a storm's shift within a pixel", () => {
    const m = motionField(storm(70, 60), storm(75, 57), W, H);
    expect(m).not.toBeNull();
    const [u, v] = sampleMotion(m!, 75, 57);
    expect(Math.abs(u - 5)).toBeLessThanOrEqual(1);
    expect(Math.abs(v + 3)).toBeLessThanOrEqual(1);
  });

  it("works on a coarsened grid and reports full-grid pixels", () => {
    const m = motionField(storm(70, 60), storm(78, 64), W, H, 2, { block: 12, search: 7 });
    const mean = meanMotion(m!);
    expect(Math.abs(mean.u - 8)).toBeLessThanOrEqual(1);
    expect(Math.abs(mean.v - 4)).toBeLessThanOrEqual(1);
  });

  it("finds no motion where there are no echoes to track", () => {
    expect(motionField(new Float32Array(W * H), new Float32Array(W * H), W, H)).toBeNull();
    const m = estimateMotion(new Float32Array(W * H), storm(70, 60), W, H);
    // Blocks of the newer scan with nothing to match in the older one aren't trusted.
    expect(m.valid.some((x) => x === 1)).toBe(false);
  });
});

describe("cleanMotion", () => {
  const field = (vectors: ([number, number] | null)[], cols: number): Motion => {
    const rows = vectors.length / cols;
    const m = uniformMotion({ cols, rows, block: 10, ox: 0, oy: 0 }, 0, 0);
    vectors.forEach((vec, i) => {
      m.valid[i] = vec ? 1 : 0;
      m.u[i] = vec?.[0] ?? 0;
      m.v[i] = vec?.[1] ?? 0;
    });
    return m;
  };

  it("fills blocks without echoes from their neighbours", () => {
    const m = cleanMotion(field([[2, 1], [2, 1], null, [2, 1], null, null, [2, 1], [2, 1], null], 3));
    for (let i = 0; i < 9; i++) {
      expect(m.u[i]).toBeCloseTo(2);
      expect(m.v[i]).toBeCloseTo(1);
    }
  });

  it("replaces an outlier with the median around it", () => {
    const m = cleanMotion(field([[2, 1], [2, 1], [2, 1], [2, 1], [20, -15], [2, 1], [2, 1], [2, 1], [2, 1]], 3));
    expect(m.u[4]).toBeCloseTo(2);
    expect(m.v[4]).toBeCloseTo(1);
  });

  it("calls a field that disagrees with itself unreliable", () => {
    expect(fieldIsReliable(field([[2, 1], [2, 1], [2.5, 1], [2, 0.5]], 2))).toBe(true);
    expect(fieldIsReliable(field([[10, 0], [-10, 0], [0, 10], [0, -10]], 2))).toBe(false);
    expect(fieldIsReliable(field([[2, 1], null, null, null], 2))).toBe(false);
  });
});

describe("a few showers", () => {
  const [w, h] = [768, 538];
  const shower = (x: number, y: number, r: number) => {
    const f = new Float32Array(w * h);
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r) f[(y + j) * w + x + i] = 2 - Math.hypot(i, j) / r;
    return f;
  };
  it("are followed, one shower on a wide map too, and a stray echo isn't", () => {
    // 0.03% of the map: less than a fifth of what it once took.
    const m = motionField(shower(100, 200, 6), shower(108, 196, 6), w, h, 2, { pixelKm: 2 })!;
    expect(m.u[0]).toBeCloseTo(8, 0);
    expect(m.v[0]).toBeCloseTo(-4, 0);
    expect(motionField(shower(100, 200, 2), shower(108, 196, 2), w, h, 2, { pixelKm: 2 })).toBeNull();
  });

  it("count by the ground they cover, not by pixels, and twice near the middle", () => {
    const px = echoCover(shower(100, 200, 4)) * w * h;
    expect(rainArea(shower(100, 200, 4), w, h, 1)).toBeCloseTo(px);
    expect(rainArea(shower(100, 200, 4), w, h, 2)).toBeCloseTo(px * 4);
    expect(rainArea(shower(390, 270, 4), w, h, 1)).toBeCloseTo(px * 2);
  });
});

describe("where there's no estimate", () => {
  it("doesn't call a map dry when no radar sees the place looked at", () => {
    const around = (lat: number, lon: number): [number, number] => [lon, lat];
    // Mexico City has the edge of Texas' radars on a wide map; San Juan and St. John's have their own.
    expect(gapAt("dry", around(19.4, -99.1))).toBe("blind");
    expect(gapAt("few", around(19.4, -99.1))).toBe("blind");
    // Nor Santo Domingo or Nassau, 400 and 310 km from the nearest radar.
    expect(gapAt("dry", around(18.47, -69.9))).toBe("blind");
    expect(gapAt("dry", around(25.05, -77.35))).toBe("blind");
    expect(gapAt("dry", around(18.4, -66.1))).toBe("dry");
    expect(gapAt("dry", around(47.6, -52.7))).toBe("dry");
    expect(gapAt("failed", around(19.4, -99.1))).toBe("failed");
  });
  it("goes by the place looked at, not by what lies far ahead of it on a map tilted down to the horizon", () => {
    // Over Santo Domingo looking east, with Puerto Rico and its radar toward the horizon: the box's middle is there.
    const map = { getBounds: () => ({ getWest: () => -70, getSouth: () => 17.5, getEast: () => -62.2, getNorth: () => 19.3 }), getCenter: () => ({ lng: -69.9, lat: 18.47 }), getZoom: () => 12, getPitch: () => 70, on: () => {}, off: () => {} };
    expect(viewOf(map)).toMatchObject({ at: [-69.9, 18.47], tilted: true });
    expect(gapAt("dry", viewOf(map).at)).toBe("blind");
    expect(gapAt("dry", [-66.1, 18.4])).toBe("dry");
  });
});

describe("several radars", () => {
  const scan = (id: string, min: number): RadarFrame => ({ id: `${id}-${min}`, time: min * 60_000, tileUrl: `https://x/${id}/{z}/{x}/{y}`, maxzoom: 7 });
  const loop = [80, 90, 96, 100].map((m) => scan("noaa", m));

  it("each move by their own two scans, from their own time", () => {
    const { layers, without } = nowcastLayers(loop, [{ id: "eccc", frames: [72, 78, 84, 90].map((m) => scan("ca", m)) }], { area: "conus" });
    expect(without).toEqual([]);
    expect(layers.map(({ id, gapMin, behindMin }) => ({ id, gapMin, behindMin }))).toEqual([
      { id: "loop", gapMin: 20, behindMin: 0 },
      { id: "eccc", gapMin: 18, behindMin: 10 },
    ]);
  });

  it("leaves out one that can't be had or is long over, and waits for one still asked for", () => {
    const beside: NowcastBeside[] = [{ id: "alaska", frames: [] }, { id: "eccc", frames: [scan("ca", 40), scan("ca", 52)] }, { id: "hawaii", frames: null }];
    const { layers, without } = nowcastLayers(loop, beside, { area: "conus" });
    expect(layers.map((l) => l.id)).toEqual(["loop"]);
    expect(without).toEqual(["alaska", "eccc"]);
  });

  it("has nothing of the loop's where that only lends its times", () => {
    expect(nowcastLayers(loop, [], null).layers).toEqual([]);
  });

  it("lays one picture over the other", () => {
    const under = new Uint8ClampedArray([1, 1, 1, 255, 2, 2, 2, 255]);
    layOver(under, new Uint8ClampedArray([9, 9, 9, 0, 8, 8, 8, 200]));
    expect([...under]).toEqual([1, 1, 1, 255, 8, 8, 8, 200]);
  });

  it("hides no echo with what the other doesn't know", () => {
    const under = new Uint8ClampedArray([1, 1, 1, 255, 0, 0, 0, 0]);
    layOver(under, new Uint8ClampedArray(new Uint32Array([UNKNOWN, UNKNOWN]).buffer));
    expect([...new Uint32Array(under.buffer)]).toEqual([0xff010101, UNKNOWN]);
  });

  it("brings an older scan up to the newest one's time first", () => {
    const img = new Uint8ClampedArray(64 * 64 * 4);
    img.set([10, 20, 30, 255], (32 * 64 + 20) * 4);
    const still = uniformMotion({ cols: 1, rows: 1, block: 64, ox: 0, oy: 0 }, 1, 0);
    const at = (px: Uint8ClampedArray) => (px.findIndex((v) => v === 10) / 4) % 64;
    const [ten, twenty] = [...advectFrames(img, 64, 64, still, 2, 10, undefined, { before: 6 })].map(at);
    expect([ten, twenty]).toEqual([36, 46]);
  });
});

describe("advectFrames", () => {
  it("moves echoes along the motion, keeping their colour and fading them", () => {
    const img = square(10, 10, 6, [230, 20, 20]);
    const m = uniformMotion({ cols: 4, rows: 4, block: 16, ox: 0, oy: 0 }, 4, 2);
    // Three 10-minute steps of a motion measured over 10 minutes: 12 px right, 6 down.
    const out = [...advectFrames(img, 64, 64, m, 3, 1, (s) => leadFade(s * 10))].at(-1)!;
    expect(alphaAt(out, 10, 10)).toBe(0);
    expect(alphaAt(out, 22, 16)).toBe(Math.round(255 * leadFade(30)));
    expect(alphaAt(out, 27, 21)).toBeGreaterThan(0);
    expect(alphaAt(out, 28, 22)).toBe(0);
    expect([...out.slice((16 * 64 + 22) * 4, (16 * 64 + 22) * 4 + 3)]).toEqual([230, 20, 20]);
  });

  it("scales the step to the gap between the scans", () => {
    const img = square(10, 10, 6, [20, 200, 40]);
    // Motion of 6 px over a 15-minute gap: a 10-minute step moves 4 px.
    const [out] = [...advectFrames(img, 64, 64, uniformMotion({ cols: 1, rows: 1, block: 64, ox: 0, oy: 0 }, 6, 0), 1, 10 / 15)] as [Uint8ClampedArray];
    expect(alphaAt(out, 14, 12)).toBe(255);
    expect(alphaAt(out, 13, 12)).toBe(0);
  });

  it("goes on from one frame to the next, each with its own opacity", () => {
    const img = square(20, 30, 8, [240, 230, 30]);
    const m = uniformMotion({ cols: 4, rows: 4, block: 16, ox: 0, oy: 0 }, 6, -4);
    const frames = [...advectFrames(img, 64, 64, m, 4, 0.5, (s) => leadFade(s * 10))];
    expect(frames).toHaveLength(4);
    frames.forEach((f, i) => {
      expect(alphaAt(f, 20 + 3 * (i + 1), 30 - 2 * (i + 1))).toBe(Math.round(255 * leadFade((i + 1) * 10)));
      expect(alphaAt(f, 19 + 3 * (i + 1), 30 - 2 * (i + 1))).toBe(0);
    });
  });

  it("fades a little more each step out to an hour", () => {
    expect(NOWCAST_LEADS).toEqual([10, 20, 30, 40, 50, 60]);
    expect(leadFade(10)).toBeGreaterThan(leadFade(60));
    expect(leadFade(60)).toBeGreaterThanOrEqual(0.6);
  });
});

describe("motionPair", () => {
  const at = (min: number) => ({ id: `f${min}`, time: min * 60_000 });

  it("pairs the newest scan with the one closest to 15 minutes before it", () => {
    expect(motionPair([at(0), at(5), at(10), at(15), at(20)])!.map((f) => f.id)).toEqual(["f5", "f20"]);
  });

  it("falls back to the scan just before when none is far enough back", () => {
    expect(motionPair([at(0), at(2), at(3)])).toBeNull();
    expect(motionPair([at(0), at(3)])!.map((f) => f.id)).toEqual(["f0", "f3"]);
    expect(motionPair([at(0)])).toBeNull();
  });
});

describe("grid", () => {
  it("covers the view plus a margin, at most 768 px on the long side", () => {
    const g = viewGrid([-100, 30, -90, 40]);
    expect(Math.max(g.width, g.height)).toBe(768);
    const [[w, n], , [e, s]] = gridCorners(g);
    expect(w).toBeLessThan(-100);
    expect(e).toBeGreaterThan(-90);
    expect(s).toBeLessThan(30);
    expect(n).toBeGreaterThan(40);
  });

  it("picks a tile zoom fine enough for the grid, within the source's range and a tile budget", () => {
    const g = viewGrid([-100, 30, -90, 40], 512);
    const z = tileZoom(g, 0, 8);
    expect(z).toBeGreaterThanOrEqual(5);
    expect(z).toBeLessThanOrEqual(8);
    const cover = tilesFor(g, z);
    expect(cover.tiles.length).toBeLessThanOrEqual(24);
    // The first tile starts at or before the grid's top-left corner.
    expect(cover.tiles[0]!.px).toBeLessThanOrEqual(0);
    expect(cover.tiles[0]!.py).toBeLessThanOrEqual(0);
    expect(tileZoom(g, 0, 3)).toBe(3);
  });

  it("fills tile and WMS templates", () => {
    expect(tileUrl("https://x/{z}/{x}/{y}.png", { z: 5, x: 7, y: 12 })).toBe("https://x/5/7/12.png");
    const g = { west: -1, south: -2, east: 3, north: 4, width: 300, height: 200 };
    expect(wmsUrl("https://n/ows?width=512&height=512&bbox={bbox-epsg-3857}", g)).toBe("https://n/ows?width=300&height=200&bbox=-1.0,-2.0,3.0,4.0");
  });
});

describe("view tracking", () => {
  const v = (bounds: [number, number, number, number], zoom: number) => ({ bounds, at: [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2] as [number, number], zoom });

  it("asks for a tile with the very address the map asks for it", async () => {
    // MapLibre's own function, from its source: the browser's cache only knows the tile by the same address.
    const path = "../../../node_modules/maplibre-gl/src/tile/tile_id.ts";
    const { CanonicalTileID } = (await import(/* @vite-ignore */ path)) as { CanonicalTileID: new (z: number, x: number, y: number) => { url: (urls: string[], ratio: number, scheme?: string) => string } };
    const template = "https://n/ows?width=512&height=512&bbox={bbox-epsg-3857}";
    for (const [z, x, y] of [[0, 0, 0], [3, 1, 2], [6, 16, 25], [7, 33, 52], [8, 67, 105], [9, 134, 210], [10, 271, 422]] as const)
      expect(wmsTileUrl(template, { z, x, y })).toBe(new CanonicalTileID(z, x, y).url([template], 1));
  });

  it("reaches as far around the view on every side, wherever the map's tiles end: that's where the next hour's storms are", () => {
    // A phone's map over Tallahassee and around it.
    for (let i = 0; i < 40; i++) {
      const lon = -84.3 + i * 0.37, lat = 30.4 + i * 0.21, zoom = 6 + (i % 5) * 0.2;
      const deg = 360 / (512 * 2 ** zoom), k = Math.cos((lat * Math.PI) / 180);
      const view = [lon - 195 * deg, lat - 236 * deg * k, lon + 195 * deg, lat + 236 * deg * k] as [number, number, number, number];
      const grid = viewGrid(view);
      const [w, s, e, n] = [lonToX(view[0]), latToY(view[1]), lonToX(view[2]), latToY(view[3])];
      for (const beyond of [w - grid.west, grid.east - e]) expect(beyond / (e - w)).toBeCloseTo(0.15);
      for (const beyond of [s - grid.south, grid.north - n]) expect(beyond / (n - s)).toBeCloseTo(0.15);
      expect(tilesFor(grid, Math.round(zoom), 512).tiles.length).toBeLessThanOrEqual(12);
    }
  });

  it("extrapolates again only after a real move", () => {
    const base = v([-100, 30, -90, 40], 5);
    expect(viewMoved(null, base)).toBe(true);
    expect(viewMoved(base, v([-99.5, 30.2, -89.5, 40.2], 5.2))).toBe(false);
    expect(viewMoved(base, v([-97, 30, -87, 40], 5))).toBe(true);
    expect(viewMoved(base, v([-100, 30, -90, 40], 6))).toBe(true);
    // Hardly closer in, but the map shows the next zoom's tiles now: the others would be loaded for the estimate alone.
    expect(viewMoved(v([-100, 30, -90, 40], 6.4), v([-99.5, 30.5, -90.5, 39.5], 6.5))).toBe(true);
    // Hardly further out, but the pictures of the future end on the map: before, they stayed like that until the next scan.
    expect(viewMoved(base, v([-102, 28, -88, 42], 4.6))).toBe(true);
  });
});

describe("labels and settings", () => {
  it("labels future frames by lead time", () => {
    expect(nowcastLabel(30, translator("en"))).toBe("+30 min · Future");
    expect(nowcastLabel(30, translator("es"))).toBe("+30 min · Futuro");
  });

  it("turns future radar on for settings saved before it existed, and keeps it off once turned off", () => {
    const old: Partial<RadarSettings> = { ...DEFAULT_RADAR };
    delete old.nowcast;
    expect(normalizeRadar(old as RadarSettings).nowcast).toBe(true);
    expect(normalizeRadar({ ...DEFAULT_RADAR, nowcast: false }).nowcast).toBe(false);
  });
});

describe("motionAround", () => {
  // The wide picture of a town's map: 240 x 323 pixels of 1.5 km, the map in its middle.
  const [w, h] = [240, 323];
  const own = { x: 77, y: 66, w: 87, h: 191 };
  /** Uneven rain, so that its motion can be told: an ellipse around (cx, cy). */
  const rain = (out: Float32Array, cx: number, cy: number, rx: number, ry: number) => {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const r = Math.hypot((x - cx) / rx, (y - cy) / ry);
        if (r < 1) out[y * w + x] = 1 + 3 * (1 - r) + Math.sin((x - cx) * 0.9) * Math.cos((y - cy) * 0.7) * 0.6;
      }
  };
  /** In pixels for a quarter of an hour: 40 km/h from the northwest, 90 km/h from the southwest. */
  const small = [4.7, 4.7] as const;
  const line = [10.6, -10.6] as const;
  const scan = (q: number, size: number) => {
    const out = new Float32Array(w * h);
    rain(out, 114 + small[0] * q, 155 + small[1] * q, size, size);
    rain(out, 22 + line[0] * q, 180 + line[1] * q, 12, 110);
    return out;
  };

  it.each([6, 9, 14])("doesn't let a squall line far off carry the storm near the place away (%i pixels wide)", (size) => {
    const m = motionAround(scan(0, size), scan(1, size), w, h, own, 2, { pixelKm: 1.5 })!;
    // Where the storm is, and where it will be in half an hour.
    for (const q of [1, 2, 3]) {
      const [u, v] = motionAt(m, 114 + small[0] * q, 155 + small[1] * q);
      expect(Math.hypot(u - small[0], v - small[1])).toBeLessThan(2.5);
    }
    const [u, v] = motionAt(m, 33, 170);
    expect(Math.hypot(u - line[0], v - line[1])).toBeLessThan(2.5);
  });

  it("lets it come over dry ground by its own way", () => {
    // The storm is 31 km northwest of the place and gets there in 47 minutes; the ground between them is dry until then.
    const at = (q: number) => {
      const out = new Float32Array(w * h);
      rain(out, 105.4 + small[0] * q, 146.4 + small[1] * q, 6, 6);
      rain(out, 20 + line[0] * q, 161 + line[1] * q, 8, 87);
      return out;
    };
    const m = motionAround(at(0), at(1), w, h, own, 2, { pixelKm: 1.5 })!;
    for (let q = 1; q <= 5; q++) {
      const [u, v] = motionAt(m, 105.4 + small[0] * q, 146.4 + small[1] * q);
      expect(Math.hypot(u - small[0], v - small[1])).toBeLessThan(1);
    }
  });

  it("bends the picture gently between the two", () => {
    const m = motionAround(scan(0, 9), scan(1, 9), w, h, own, 2, { pixelKm: 1.5 })!;
    // How much further apart, or nearer, two places get in the hour (four times the quarter), for each kilometre between them.
    let most = 0;
    for (let y = own.y; y < own.y + own.h; y += 4)
      for (let x = own.x; x < own.x + own.w - 8; x += 4) {
        const [a, b] = [motionAt(m, x, y), motionAt(m, x + 8, y)];
        most = Math.max(most, (4 * Math.hypot(b[0] - a[0], b[1] - a[1])) / 8);
      }
    expect(most).toBeLessThan(1.2);
  });

  it("goes by what's around a map with too little rain of its own", () => {
    const only = (q: number) => {
      const out = new Float32Array(w * h);
      rain(out, 22 + line[0] * q, 180 + line[1] * q, 12, 110);
      return out;
    };
    const m = motionAround(only(0), only(1), w, h, own, 2, { pixelKm: 1.5 })!;
    const [u, v] = motionAt(m, 120, 160);
    expect(Math.hypot(u - line[0], v - line[1])).toBeLessThan(2.5);
  });
});
