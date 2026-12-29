import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sees } from "./eyes";
import { NOWCAST_LEADS, viewGrid, type NowcastJob, type ReadingJob, type NowcastResponse, type ReadingResponse } from "./nowcast-view";
import { readingGrid } from "./reading";

// The worker with a canvas that only keeps how much of it was drawn on, and a NOAA that notes what it's asked for.

const template = (scan: string) => `https://noaa.test/ows?width=512&height=512&bbox={bbox-epsg-3857}&time=2026-05-06T20:${scan}:00Z`;
let asked: { scan: string; width: number; height: number }[];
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
/** A phone's view with the place in it. */
const NEWARK = [-75.2, 39.2, -72, 43.3] as const;
/** The map is there, and its estimate has been worked out. */
async function mapAt(view: NowcastJob["view"] = NEWARK, { tilesAt = 7 as number | null } = {}) {
  await post({ type: "run", id: 1, layers: [{ id: "loop", sees: sees({ area: "conus" }), older: source("00"), newer: source("15"), gapMin: 15, behindMin: 0 }], grid: viewGrid(view), view, tilesAt, leads: NOWCAST_LEADS });
  asked = [];
}
const read = (newer = "15") => post({ type: "read", id: 2, lat: LAT, lon: LON, older: source("00"), newer: source(newer), gapMin: 15 }) as Promise<ReadingResponse>;

beforeEach(() => {
  vi.resetModules();
  [asked, posted] = [[], []];
  vi.stubGlobal("self", { postMessage: (m: ReadingResponse | NowcastResponse) => posted.push(m) });
  vi.stubGlobal("OffscreenCanvas", Canvas);
  vi.stubGlobal("createImageBitmap", async () => ({ close: () => {} }));
  vi.stubGlobal("fetch", async (url: string) => {
    const q = new URL(url).searchParams;
    const a = { scan: q.get("time")!.slice(14, 16), width: Number(q.get("width")), height: Number(q.get("height")) };
    asked.push(a);
    return { ok: true, blob: async () => new Blob() };
  });
});
afterEach(() => vi.unstubAllGlobals());

it("reads each scan from one small picture of its own, never from the map's tiles: a second way would say something else at some places", async () => {
  const { width, height } = readingGrid(LAT, LON);
  // With no estimate before it, after one of a map that shows the place, and with such a map tilted.
  for (const map of [async () => {}, () => mapAt(), () => mapAt(NEWARK, { tilesAt: null })]) {
    vi.resetModules();
    await map();
    asked = [];
    expect((await read()).reading).not.toBeNull();
    expect(asked.map((a) => a.scan).sort()).toEqual(["00", "15"]);
    expect(asked.map((a) => [a.width, a.height])).toEqual([[width, height], [width, height]]);
  }
});

it("reads what's here from one scan alone, without a word of what comes", async () => {
  asked = [];
  const { reading } = (await post({ type: "read", id: 3, lat: LAT, lon: LON, newer: source("15") })) as ReadingResponse;
  expect(reading).toMatchObject({ moving: false, coming: null });
  expect(asked.map((a) => a.scan)).toEqual(["15"]);
});

it("doesn't ask again for the scan it had read before", async () => {
  await mapAt();
  await read();
  asked = [];
  await read("17");
  expect(new Set(asked.map((a) => a.scan))).toEqual(new Set(["17"]));
});
