import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { latToY, lonToX, NOWCAST_LEADS, viewGrid, WORLD_M, xToLon, yToLat, type Eye, type Grid, type NowcastJob, type NowcastResponse } from "./nowcast-view";
import { wmsUrl } from "./nowcast-tiles";
import { sees as seen } from "./eyes";
import { wideGrid } from "./sight";

// The worker with canvases that hold pixels, and a NOAA whose rain lies on the ground: every picture shows its own piece of it.

type Rgba = [number, number, number, number];
type Box = readonly [number, number, number, number];
interface Drawable {
  colorAt(x: number, y: number): Rgba;
  width: number;
  height: number;
}

/** Whether it rains at a place (Web Mercator metres), `min` minutes after the older scan. */
let rains: (x: number, y: number, min: number) => boolean;
let refuses: (url: URL) => boolean;
/** Never answers. */
let hangs: (url: URL) => boolean;
/** How long an answer takes, ms. */
let takes: (url: URL) => number;
let asked: URL[];
let frames: Uint8ClampedArray[];
let posted: NowcastResponse[];

/** One of the map's own tiles, or a picture for the wider area. */
const isTile = (url: URL) => url.searchParams.get("width") === "512";
/** What a picture shows, in Web Mercator metres: by its box, or by its tile. */
function boxOf(url: URL): [number, number, number, number] {
  const box = url.searchParams.get("bbox");
  if (box) return box.split(",").map(Number) as [number, number, number, number];
  const [z, x, y] = url.pathname.match(/(\d+)\/(\d+)\/(\d+)\.png$/)!.slice(1).map(Number) as [number, number, number];
  const [tile, half] = [WORLD_M / 2 ** z, WORLD_M / 2];
  return [x * tile - half, half - (y + 1) * tile, (x + 1) * tile - half, half - y * tile];
}
const DRY: Rgba = [0, 0, 0, 0];
/** Rain with a pattern of its own in every place, so its motion can be told. */
const wet = (x: number, y: number): Rgba => [230, 20 + ((((Math.floor(x / 6000) * 73856093) ^ (Math.floor(y / 6000) * 19349663)) >>> 3) % 200), 20, 255];

class Canvas implements Drawable {
  data: Uint8ClampedArray;
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.data = new Uint8ClampedArray(width * height * 4);
  }
  colorAt(x: number, y: number) {
    return [...this.data.subarray((y * this.width + x) * 4, (y * this.width + x) * 4 + 4)] as Rgba;
  }
  getContext() {
    return {
      drawImage: (p: Drawable, ...at: number[]) => {
        const [sx, sy, sw, sh, x0, y0, w, h] = (at.length > 4 ? at : [0, 0, p.width, p.height, ...at]) as [number, number, number, number, number, number, number, number];
        for (let y = Math.max(0, Math.round(y0)); y < Math.min(this.height, Math.round(y0 + h)); y++)
          for (let x = Math.max(0, Math.round(x0)); x < Math.min(this.width, Math.round(x0 + w)); x++) {
            const [px, py] = [Math.floor(sx + ((x + 0.5 - x0) / w) * sw), Math.floor(sy + ((y + 0.5 - y0) / h) * sh)];
            if (px >= 0 && py >= 0 && px < p.width && py < p.height) this.data.set(p.colorAt(px, py), (y * this.width + x) * 4);
          }
      },
      clearRect: (x0: number, y0: number, w: number, h: number) => {
        for (let y = y0; y < y0 + h; y++) this.data.fill(0, (y * this.width + x0) * 4, (y * this.width + x0 + w) * 4);
      },
      getImageData: () => ({ data: this.data.slice() }),
      putImageData: (p: { data: Uint8ClampedArray }) => frames.push(p.data),
    };
  }
  convertToBlob = async () => ({ colorAt: (x: number, y: number) => this.colorAt(x, y), width: this.width, height: this.height });
}

const FAST_KMH = 80;
const GAP_MIN = 15;
const NORFOLK = { lat: 36.85, lon: -76.29 };

/** A phone's view, `km` wide. */
function view({ lat, lon }: { lat: number; lon: number }, km: number): Box {
  const across = km / (111.32 * Math.cos((lat * Math.PI) / 180)) / 2;
  const up = (across * 900) / 412;
  const y = latToY(lat);
  const dy = lonToX(up);
  return [lon - across, yToLat(y - dy), lon + across, yToLat(y + dy)];
}

async function estimate(box: Box, sees: Eye = { area: "conus" }, address = (scan: string) => `https://noaa.test/ows?width=512&height=512&bbox={bbox-epsg-3857}&time=${scan}`) {
  const grid = viewGrid(box, 256);
  const source = (scan: string) => ({ template: address(scan), tileSize: address("0").includes("{z}") ? 256 : 512, minzoom: 0, maxzoom: 7 });
  const job: NowcastJob = {
    type: "run",
    id: 1,
    layers: [{ id: "loop", sees: seen(sees), older: source("0"), newer: source(String(GAP_MIN)), gapMin: GAP_MIN, behindMin: 0 }],
    grid,
    view: box,
    tilesAt: 7,
    leads: NOWCAST_LEADS,
  };
  await import("./nowcast.worker");
  (globalThis as unknown as { self: { onmessage: (e: { data: NowcastJob }) => void } }).self.onmessage({ data: job });
  await vi.waitFor(() => expect(posted).toHaveLength(1), { timeout: 20_000 });
  return { grid, answer: posted[0]! };
}

/** The share of a frame that is rain, dry, and hatched. */
function shares(px: Uint8ClampedArray, g: Grid, where: (x: number, y: number) => boolean = () => true) {
  let [rain, dry, unknown] = [0, 0, 0];
  for (let i = 0; i < g.width * g.height; i++) {
    if (!where((i % g.width) / g.width, Math.floor(i / g.width) / g.height)) continue;
    if (!px[i * 4 + 3]) dry++;
    else if (px[i * 4] === 230) rain++;
    else unknown++;
  }
  const all = rain + dry + unknown;
  return { rain: rain / all, dry: dry / all, unknown: unknown / all };
}

beforeEach(() => {
  vi.resetModules();
  [asked, frames, posted] = [[], [], []];
  refuses = () => false;
  vi.stubGlobal("self", { postMessage: (m: NowcastResponse) => posted.push(m) });
  vi.stubGlobal("OffscreenCanvas", Canvas);
  vi.stubGlobal(
    "ImageData",
    class {
      constructor(readonly data: Uint8ClampedArray) {}
    },
  );
  vi.stubGlobal("createImageBitmap", async (b: Drawable) => ({ ...b, close: () => {} }));
  hangs = () => false;
  takes = () => 0;
  vi.stubGlobal("fetch", async (address: string, { signal }: { signal: AbortSignal }) => {
    const url = new URL(address);
    asked.push(url);
    if (hangs(url)) await new Promise((_, stop) => signal.addEventListener("abort", () => stop(signal.reason as Error), { once: true }));
    if (takes(url)) await new Promise<void>((ok, stop) => (setTimeout(ok, takes(url)), signal.addEventListener("abort", () => stop(signal.reason as Error), { once: true })));
    const [w, s, e, n] = boxOf(url);
    const [width, height] = ["width", "height"].map((k) => Number(url.searchParams.get(k) ?? 256)) as [number, number];
    const min = Number(url.searchParams.get("time") ?? url.searchParams.get("minutes"));
    const colorAt = (x: number, y: number) => {
      const [mx, my] = [w + ((x + 0.5) / width) * (e - w), n - ((y + 0.5) / height) * (n - s)];
      // The rain's pattern moves with it.
      const gone = (min / 60) * speed(NORFOLK.lat);
      return rains(mx, my, min) ? wet(mx - gone * toward[0], my - gone * toward[1]) : DRY;
    };
    return { ok: !refuses(url), blob: async () => ({ colorAt, width, height }) };
  });
});
afterEach(() => vi.unstubAllGlobals());

/** Metres on the map an hour. */
const speed = (lat: number) => (FAST_KMH * 1000) / Math.cos((lat * Math.PI) / 180);
let toward: [number, number] = [1, 0];

it.each([
  ["west", [1, 0]],
  ["east", [-1, 0]],
  ["south", [0, 1]],
  ["north", [0, -1]],
  ["southwest", [Math.SQRT1_2, Math.SQRT1_2]],
] as [string, [number, number]][])("a field of rain from the %s at 80 km/h stays whole for the hour in a view of 100 km", async (_, way) => {
  toward = way;
  rains = () => true;
  const { grid, answer } = await estimate(view(NORFOLK, 100));
  expect(answer.ok).toBe(true);
  expect(frames).toHaveLength(NOWCAST_LEADS.length);
  for (const f of frames) expect(shares(f, grid).rain).toBe(1);
});

it("brings rain that isn't on the map yet", async () => {
  toward = [1, 0];
  // Its front is 30 km west of the map's edge.
  const box = view(NORFOLK, 100);
  const front = lonToX(box[0]) - speed(NORFOLK.lat) * (30 / FAST_KMH);
  rains = (x, _, min) => x < front + ((min - GAP_MIN) / 60) * speed(NORFOLK.lat);
  const { grid, answer } = await estimate(box);
  expect(answer.ok).toBe(true);
  const rain = frames.map((f) => shares(f, grid).rain);
  expect(rain[0]).toBe(0);
  expect(rain.at(-1)!).toBeGreaterThan(0.4);
  expect(frames.map((f) => shares(f, grid).unknown)).toEqual(NOWCAST_LEADS.map(() => 0));
});

it("never draws as dry what comes from beyond all it loaded", async () => {
  toward = [1, 0];
  rains = () => true;
  const box = view(NORFOLK, 100);
  refuses = (url) => !isTile(url);
  const { grid, answer } = await estimate(box);
  if (!answer.ok) throw new Error("no estimate");
  const last = shares(frames.at(-1)!, grid);
  expect(last.dry).toBe(0);
  expect(last.unknown).toBeGreaterThan(0.4);
  expect(answer.frames.at(-1)!.unknown).toBeGreaterThan(0.4);
  // The stripes stay where they are while the rain moves.
  const striped = (f: Uint8ClampedArray) => new Set(Array.from({ length: grid.height }, (_, y) => y * grid.width).filter((i) => f[i * 4 + 3]! > 100 && f[i * 4] !== 230));
  expect(striped(frames.at(-1)!)).toEqual(striped(frames.at(-2)!));
});

it("waits six seconds for the wider pictures, the ring and the whole one together", async () => {
  toward = [1, 0];
  rains = () => true;
  const box = view(NORFOLK, 100);
  hangs = (url) => !isTile(url);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
  const began = Date.now();
  try {
    const { grid, answer } = await estimate(box);
    expect(answer.ok).toBe(true);
    expect(Date.now() - began).toBeLessThan(6_500);
    const last = shares(frames.at(-1)!, grid);
    expect(last.dry).toBe(0);
    expect(last.unknown).toBeGreaterThan(0.4);
  } finally {
    vi.useRealTimers();
  }
});

it("asks again for a picture whose address goes on to the next scan", async () => {
  toward = [1, 0];
  rains = () => true;
  const box = view(NORFOLK, 100);
  const wide = wideGrid(box, viewGrid(box, 256))!;
  const rolling = (scan: string) => `https://iem.test/ows?width=512&height=512&bbox={bbox-epsg-3857}&minutes=${scan}`;
  await estimate(box, undefined, rolling);
  posted = [];
  await estimate(box, undefined, rolling);
  expect(asked.filter((u) => u.searchParams.get("width") === String(wide.width))).toHaveLength(4);
});

it("doesn't take the sea past the radars' reach for a dry one", async () => {
  toward = [-1, 0];
  // Off Virginia the radars see some 350 km out; it rains as far as that, moving in from the ocean.
  const sea = { lat: 36.85, lon: -73.2 };
  rains = (x) => xToLon(x) < -72.6;
  const { grid } = await estimate(view(sea, 100));
  const [first, last] = [shares(frames[0]!, grid), shares(frames.at(-1)!, grid)];
  expect(last.unknown).toBeGreaterThan(first.unknown);
  expect(last.unknown).toBeGreaterThan(0.1);
});

it("leaves a place alone that no radar sees now either", async () => {
  toward = [1, 0];
  rains = (x) => xToLon(x) < -74;
  // Bermuda way out: the picture is empty there, and the map says why.
  const { grid, answer } = await estimate(view({ lat: 36.85, lon: -71 }, 400));
  expect(answer.ok).toBe(true);
  expect(shares(frames.at(-1)!, grid, (x, y) => x > 0.9 && y > 0.4 && y < 0.6).unknown).toBe(0);
});

it("asks only for the ring around the map's own tiles, once for each scan", async () => {
  toward = [1, 0];
  rains = () => true;
  const box = view(NORFOLK, 100);
  await estimate(box);
  const wide = wideGrid(box, viewGrid(box, 256))!;
  const ring = asked.filter((u) => !isTile(u));
  const [w, h] = [ring.map((u) => Number(u.searchParams.get("width"))), ring.map((u) => Number(u.searchParams.get("height")))];
  // Far less than two whole pictures.
  expect(ring.length).toBeGreaterThan(0);
  expect(w.reduce((sum, x, i) => sum + x * h[i]!, 0)).toBeLessThan(wide.width * wide.height);
  expect(new Set(ring.map((u) => u.searchParams.get("time")))).toEqual(new Set(["0", String(GAP_MIN)]));
  // The next estimate of the same scans has them.
  [asked, posted] = [[], []];
  await estimate(box);
  expect(asked.filter((u) => !isTile(u))).toEqual([]);
});

it("takes one picture of it all when one of the map's tiles can't be had", async () => {
  toward = [1, 0];
  rains = () => true;
  const box = view(NORFOLK, 100);
  const wide = wideGrid(box, viewGrid(box, 256))!;
  let first: string | null = null;
  refuses = (url) => isTile(url) && (first ??= url.href) === url.href && asked.filter((u) => u.href === url.href).length < 3;
  const { answer } = await estimate(box);
  expect(answer.ok).toBe(true);
  expect(asked.some((u) => u.searchParams.get("width") === String(wide.width) && u.searchParams.get("height") === String(wide.height))).toBe(true);
});

it("takes one picture of it all when one of the map's tiles hangs for the ring", async () => {
  toward = [1, 0];
  rains = () => true;
  const box = view(NORFOLK, 100);
  const { width, height } = wideGrid(box, viewGrid(box, 256))!;
  // The estimate has the map's tiles; asked for once more, one doesn't answer.
  const seen = new Set<string>();
  hangs = (url) => isTile(url) && url.searchParams.get("time") === String(GAP_MIN) && (seen.has(url.href) || !seen.add(url.href));
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    expect((await estimate(box)).answer.ok).toBe(true);
  } finally {
    vi.useRealTimers();
  }
  expect(asked.some((u) => u.searchParams.get("width") === String(width) && u.searchParams.get("height") === String(height))).toBe(true);
});

it("takes one picture of it all when the ring can't be put together, as on a phone short of memory", async () => {
  toward = [1, 0];
  rains = () => true;
  const box = view(NORFOLK, 100);
  const { width, height } = wideGrid(box, viewGrid(box, 256))!;
  class Short extends Canvas {
    override convertToBlob = async () => {
      if (this.width === width && this.height === height) throw new DOMException("Out of memory", "EncodingError");
      return { colorAt: (x: number, y: number) => this.colorAt(x, y), width: this.width, height: this.height };
    };
  }
  vi.stubGlobal("OffscreenCanvas", Short);
  const { grid, answer } = await estimate(box);
  expect(answer.ok).toBe(true);
  expect(shares(frames.at(-1)!, grid).unknown).toBe(0);
});

it("asks for the newest scan's ring in a view of a few hundred kilometres, and for the other only when the map has too little rain to go by", async () => {
  toward = [1, 0];
  rains = () => true;
  const box = view(NORFOLK, 320);
  const rings = () => new Set(asked.filter((u) => !isTile(u)).map((u) => u.searchParams.get("time")));
  await estimate(box);
  expect(rings()).toEqual(new Set([String(GAP_MIN)]));

  vi.resetModules();
  [asked, frames, posted] = [[], [], []];
  // All of the rain is 70 km and more west of the map's edge.
  const front = lonToX(box[0]) - speed(NORFOLK.lat) * (70 / FAST_KMH);
  rains = (x, _, min) => x < front + ((min - GAP_MIN) / 60) * speed(NORFOLK.lat);
  const { answer } = await estimate(box);
  expect(rings()).toEqual(new Set([String(GAP_MIN), "0"]));
  expect(answer.ok).toBe(true);
});

it("needs nothing more where the map's own margin reaches that far", () => {
  const states = [-95, 30, -80, 42] as const;
  expect(wideGrid(states, viewGrid(states))).toBeNull();
  const box = view(NORFOLK, 100);
  const wide = wideGrid(box, viewGrid(box))!;
  // 130 km to each side, a pixel for every kilometre and a half.
  expect(wide.width).toBeGreaterThanOrEqual(236);
  expect(wide.width).toBeLessThanOrEqual(244);
  // A little further in it's the same one, much further in a finer one, and somewhere else another.
  const of = (km: number, at = NORFOLK) => ((b) => wideGrid(b, viewGrid(b), wide))(view(at, km));
  expect(of(70)).toBe(wide);
  expect(of(140)).not.toBe(wide);
  expect(of(100, { lat: 37.3, lon: -76.29 })).not.toBe(wide);
  const state = wideGrid(view(NORFOLK, 500), viewGrid(view(NORFOLK, 500)))!;
  expect(wideGrid(box, viewGrid(box), state)).not.toBe(state);
  expect(wmsUrl("https://noaa.test/ows?width=512&height=512&bbox={bbox-epsg-3857}", wide)).toContain(`width=${wide.width}&height=${wide.height}`);
});

describe("a dry map with a line 20 km west of its edge", () => {
  const box = view(NORFOLK, 100);
  const outside = (url: URL) => url.searchParams.get("width") !== "512";
  beforeEach(() => {
    toward = [1, 0];
    const front = lonToX(box[0]) - speed(NORFOLK.lat) * (20 / FAST_KMH);
    rains = (x, _, min) => x < front + ((min - GAP_MIN) / 60) * speed(NORFOLK.lat);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  });
  afterEach(() => void vi.useRealTimers());

  it.each([2_900, 3_500, 4_500, 5_500])("has the line on its way when the wider pictures take %i ms", async (ms) => {
    takes = (url) => (outside(url) ? ms : 0);
    const { grid, answer } = await estimate(box);
    expect(answer.ok).toBe(true);
    expect(shares(frames.at(-1)!, grid).rain).toBeGreaterThan(0.4);
    // For each of the two scans the strips, and past three seconds one picture of it all, each asked for once.
    const beside = asked.filter(outside);
    expect(new Set(beside.map((u) => u.href)).size).toBe(beside.length);
    expect(beside.length).toBeLessThanOrEqual(ms > 3_000 ? 10 : 8);
  });

  it("takes the whole picture when only a strip is slow, and the ring when only that is", async () => {
    const { width, height } = wideGrid(box, viewGrid(box, 256))!;
    const isWhole = (url: URL) => url.searchParams.get("width") === String(width) && url.searchParams.get("height") === String(height);
    for (const slow of [(url: URL) => outside(url) && !isWhole(url), isWhole]) {
      vi.resetModules();
      [asked, frames, posted] = [[], [], []];
      takes = (url) => (slow(url) ? 60_000 : outside(url) ? 100 : 0);
      const { grid, answer } = await estimate(box);
      expect(answer.ok).toBe(true);
      expect(shares(frames.at(-1)!, grid).rain).toBeGreaterThan(0.4);
    }
  });

  it.each([
    ["take 6.5 seconds", () => void (takes = (url) => (outside(url) ? 6_500 : 0))],
    ["aren't to be had", () => void (refuses = outside)],
    ["never answer", () => void (hangs = outside)],
  ])("never says that it's dry when they %s", async (_, set) => {
    set();
    expect((await estimate(box)).answer).toMatchObject({ ok: false, gap: "failed" });
  });

  it("says so when it has looked there and nothing comes", async () => {
    rains = () => false;
    expect((await estimate(box)).answer).toMatchObject({ ok: false, gap: "dry" });
  });

  it("doesn't call it too little rain when only the older one is missing", async () => {
    refuses = (url) => outside(url) && url.searchParams.get("time") === "0";
    expect((await estimate(box)).answer).toMatchObject({ ok: false, gap: "failed" });
  });
});

describe("tiles by their number, as IEM has them", () => {
  const address = (scan: string) => `https://iem.test/{z}/{x}/{y}.png?minutes=${scan}`;
  const ATLANTA = { lat: 33.75, lon: -84.39 };
  const box = view(ATLANTA, 60);
  const km = 1000 / Math.cos((ATLANTA.lat * Math.PI) / 180);
  /** One storm 40 km west of the map, and the tiles it's on. */
  const [sx, sy] = [lonToX(box[0]) - 40 * km, latToY(ATLANTA.lat)];
  const isOn = (url: URL) => ((b) => b[0] < sx + 8 * km && b[2] > sx - 8 * km && b[1] < sy + 8 * km && b[3] > sy - 8 * km)(boxOf(url));
  beforeEach(() => {
    toward = [1, 0];
    rains = (x, y, min) => Math.hypot(x - sx - ((min - GAP_MIN) / 60) * speed(ATLANTA.lat), y - sy) < 8 * km;
  });

  it("asks for one that failed once more", async () => {
    const seen = new Set<string>();
    refuses = (url) => isOn(url) && !seen.has(url.href) && !!seen.add(url.href);
    const { grid, answer } = await estimate(box, undefined, address);
    expect(answer.ok).toBe(true);
    expect(Math.max(...frames.map((f) => shares(f, grid).rain))).toBeGreaterThan(0);
    expect(shares(frames.at(-1)!, grid).unknown).toBe(0);
  });

  it("doesn't take a hole beside the map for dry weather", async () => {
    refuses = isOn;
    expect((await estimate(box, undefined, address)).answer).toMatchObject({ ok: false, gap: "failed" });
  });

  it("stripes what comes from the hole when it rains on the map", async () => {
    // Athens, Georgia: all of the map is on the tile beside the one that's missing, whose edge is 50 km west of it.
    const at = { lat: 34.3, lon: -83.5 };
    refuses = (url) => url.pathname === "/7/33/51.png";
    rains = (x, y, min) => Math.hypot(x - lonToX(at.lon) - ((min - GAP_MIN) / 60) * speed(at.lat), y - latToY(at.lat)) < 12 * km;
    const { grid, answer } = await estimate(view(at, 60), undefined, address);
    expect(answer.ok).toBe(true);
    expect(shares(frames[0]!, grid).unknown).toBe(0);
    expect(shares(frames.at(-1)!, grid).unknown).toBeGreaterThan(0.1);
  });
});

it("stripes the south of a map past 55° north when NOAA's wider picture is missing, though Canada's came", async () => {
  // Canada's is cut off at NOAA's edge: what comes from the south of it nobody has seen.
  const at = { lat: 55.3, lon: -110.2 };
  const box = view(at, 80);
  toward = [0, 1];
  const [x0, y0] = [lonToX(at.lon), latToY(at.lat)];
  const km = 1000 / Math.cos((at.lat * Math.PI) / 180);
  const north = (min: number) => ((min - GAP_MIN) / 60) * speed(at.lat);
  // A shower on the map, and a line from the south.
  rains = (x, y, min) => Math.hypot(x - x0, y - y0 - 20 * km - north(min)) < 12 * km || (y - north(min) < y0 - 130 * km && y - north(min) > y0 - 190 * km);
  const grid = viewGrid(box, 256);
  const source = (host: string) => (scan: string) => ({ template: `https://${host}/ows?layers=${host === "noaa.test" ? "conus_bref_qcd" : "RADAR_1KM_RRAI"}&width=512&height=512&bbox={bbox-epsg-3857}&time=${scan}`, tileSize: 512, minzoom: 0, maxzoom: 7 });
  const [noaa, eccc] = [source("noaa.test"), source("eccc.test")];
  refuses = (url) => url.host === "noaa.test" && !isTile(url);
  const scans = (s: typeof noaa) => ({ older: s("0"), newer: s(String(GAP_MIN)), gapMin: GAP_MIN, behindMin: 0 });
  await import("./nowcast.worker");
  const job: NowcastJob = { type: "run", id: 1, layers: [{ id: "loop", sees: seen({ area: "conus" }), ...scans(noaa) }, { id: "eccc", sees: seen({ abroad: "eccc" }), ...scans(eccc) }], grid, view: box, tilesAt: 7, leads: NOWCAST_LEADS };
  (globalThis as unknown as { self: { onmessage: (e: { data: NowcastJob }) => void } }).self.onmessage({ data: job });
  await vi.waitFor(() => expect(posted).toHaveLength(1), { timeout: 20_000 });
  expect(posted[0]!.ok).toBe(true);
  expect(shares(frames.at(-1)!, grid, (_, y) => y > 0.7).unknown).toBeGreaterThan(0.5);
});
