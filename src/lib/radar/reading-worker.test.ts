import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { latToY, lonToX, NOWCAST_LEADS, viewGrid, type NowcastJob, type ReadingJob, type NowcastResponse, type ReadingResponse } from "./nowcast-view";
import { readingGrid } from "./reading";

// The worker with a canvas that only keeps how much of it was drawn on, and a NOAA that notes what it's asked for.

const template = (scan: string) => `https://noaa.test/ows?width=512&height=512&bbox={bbox-epsg-3857}&time=2026-05-06T20:${scan}:00Z`;
let asked: { scan: string; width: number; box: number[] }[];
let serves: (a: { width: number }) => boolean;
/** Never answers. */
let hangs: (a: { width: number; scan: string }) => boolean;
let posted: (ReadingResponse | NowcastResponse)[];

class Canvas {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}
  getContext() {
    return { drawImage: () => {}, putImageData: () => {}, clearRect: () => {}, getImageData: () => ({ data: new Uint8ClampedArray(this.width * this.height * 4) }) };
  }
}

const [LAT, LON] = [40.735, -74.172];
const source = (scan: string) => ({ template: template(scan), tileSize: 512, minzoom: 0, maxzoom: 7 });
type Job = ReadingJob | NowcastJob;
async function post(data: Job) {
  await import("./nowcast.worker");
  const before = posted.length;
  (globalThis as unknown as { self: { onmessage: (e: { data: Job }) => void } }).self.onmessage({ data });
  await vi.waitFor(() => expect(posted.length).toBe(before + 1), { timeout: 10_000 });
  return posted.at(-1)!;
}
/** The view the phone had in the storm hour that was measured: the place's square reaches a little past its tiles. */
const NEWARK = [-75.2, 39.2, -72, 43.3] as const;
/** The map is there, and its estimate has been worked out. */
async function mapAt(view: NowcastJob["view"] = NEWARK, { tilesAt = 7 as number | null, layer = source } = {}) {
  await post({ type: "run", id: 1, layers: [{ id: "loop", sees: { area: "conus" }, older: layer("00"), newer: layer("15"), gapMin: 15, behindMin: 0 }], grid: viewGrid(view), view, tilesAt, leads: NOWCAST_LEADS });
  asked = [];
}
const read = (newer = "15") => post({ type: "read", id: 2, lat: LAT, lon: LON, older: source("00"), newer: source(newer), gapMin: 15 }) as Promise<ReadingResponse>;

beforeEach(() => {
  vi.resetModules();
  [asked, posted] = [[], []];
  serves = () => true;
  hangs = () => false;
  vi.stubGlobal("self", { postMessage: (m: ReadingResponse | NowcastResponse) => posted.push(m) });
  vi.stubGlobal("OffscreenCanvas", Canvas);
  vi.stubGlobal("createImageBitmap", async () => ({ close: () => {} }));
  vi.stubGlobal("fetch", async (url: string, { signal }: { signal: AbortSignal }) => {
    const q = new URL(url).searchParams;
    const a = { scan: q.get("time")!.slice(14, 16), width: Number(q.get("width")), box: q.get("bbox")!.split(",").map(Number) };
    asked.push(a);
    if (hangs(a)) await new Promise((_, stop) => signal.addEventListener("abort", () => stop(signal.reason as Error), { once: true }));
    return { ok: serves(a), blob: async () => new Blob() };
  });
});
afterEach(() => vi.unstubAllGlobals());

it("reads from the map's own tiles, and asks only for the strip they leave out", async () => {
  await mapAt();
  expect((await read()).reading).not.toBeNull();
  const own = asked.filter((a) => a.width !== 512);
  expect(own.map((a) => a.scan).sort()).toEqual(["00", "15"]);
  expect(own[0]!.width).toBeLessThan(20);
  // Tiles the map shows, and no others.
  for (const { box } of asked.filter((a) => a.width === 512)) expect(box[0]! < lonToX(NEWARK[2]) && box[2]! > lonToX(NEWARK[0]) && box[1]! < latToY(NEWARK[3]) && box[3]! > latToY(NEWARK[1])).toBe(true);
});

it("doesn't ask again for the scan it had read before", async () => {
  await mapAt();
  await read();
  asked = [];
  await read("17");
  expect(new Set(asked.map((a) => a.scan))).toEqual(new Set(["17"]));
});

it("asks for one picture of it all when a tile can't be had, there's no map yet, or it's elsewhere, tilted or of another radar", async () => {
  const width = readingGrid(LAT, LON).width;
  const whole = () => asked.filter((a) => a.width === width).map((a) => a.scan).sort();
  await mapAt();
  serves = (a) => a.width !== 512;
  expect((await read()).reading).not.toBeNull();
  expect(whole()).toEqual(["00", "15"]);
  serves = () => true;
  const site = (scan: string) => ({ ...source(scan), template: source(scan).template.replace("ows?", "ows?layers=kokx_sr_bref&") });
  for (const map of [async () => {}, () => mapAt([-98, 34, -96, 37]), () => mapAt(NEWARK, { tilesAt: null }), () => mapAt(NEWARK, { layer: site })]) {
    vi.resetModules();
    await map();
    asked = [];
    await read();
    expect(whole()).toEqual(["00", "15"]);
    expect(asked).toHaveLength(2);
  }
});

it("doesn't wait for good for a tile that hangs", async () => {
  await mapAt();
  hangs = (a) => a.width === 512 && a.scan === "15";
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    expect((await read()).reading).not.toBeNull();
  } finally {
    vi.useRealTimers();
  }
  expect(asked.filter((a) => a.width === readingGrid(LAT, LON).width).map((a) => a.scan)).toEqual(["15"]);
});

it("doesn't go by a map of a while ago: it shows something else by now, or nothing of this radar", async () => {
  await mapAt();
  const now = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(now + 6 * 60_000);
  try {
    await read();
  } finally {
    clock.mockRestore();
  }
  expect(asked.map((a) => a.width)).toEqual([320, 320]);
});
