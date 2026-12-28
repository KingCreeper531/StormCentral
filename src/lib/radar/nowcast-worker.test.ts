import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sees } from "./eyes";
import { NOWCAST_LEADS, viewGrid, type NowcastJob, type NowcastResponse } from "./nowcast-view";

// The worker with a canvas that only keeps which pictures were drawn, and a NOAA that sends a storm for each scan.

const TEMPLATE = (scan: string) => `https://noaa.test/ows?width=512&height=512&bbox={bbox-epsg-3857}&time=${scan}`;
let asked: { scan: string; whole: boolean; tile: boolean; box: string }[];
/** Whether NOAA has this one: the picture's name, and how often it has been asked for. */
let serves: (a: { scan: string; whole: boolean; box: string }, times: number) => boolean;
let posted: NowcastResponse[];

class Canvas {
  storm = 0;
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}
  getContext() {
    return {
      drawImage: (p: { storm?: number }) => (this.storm = p.storm ?? this.storm),
      /** A block of rain, further east in the newer scan. */
      getImageData: () => {
        const data = new Uint8ClampedArray(this.width * this.height * 4);
        for (let y = 60; y < 140; y++) for (let x = 60 + this.storm; x < 130 + this.storm; x++) data.set([230, 20 + ((x * 7 + y * 13) % 60), 20, 255], (y * this.width + x) * 4);
        return { data };
      },
      putImageData: () => {},
    };
  }
  convertToBlob = async () => new Blob();
}

// The view in the middle of it, so that its margin is wide enough and only the map's own tiles are asked for.
const grid = viewGrid([-87, 28, -81, 33], 256);
const job = (): NowcastJob => {
  const source = (scan: string) => ({ template: TEMPLATE(scan), tileSize: 512, minzoom: 0, maxzoom: 9 });
  return { type: "run", id: 1, layers: [{ id: "loop", sees: sees({ area: "conus" }), older: source("older"), newer: source("newer"), gapMin: 15, behindMin: 0 }], grid, view: [-84, 30.4, -83.9, 30.5], tilesAt: 6, leads: NOWCAST_LEADS };
};
async function run() {
  await import("./nowcast.worker");
  (globalThis as unknown as { self: { onmessage: (e: { data: NowcastJob }) => void } }).self.onmessage({ data: job() });
  await vi.waitFor(() => expect(posted).toHaveLength(1), { timeout: 10_000 });
  return posted[0]!;
}

beforeEach(() => {
  vi.resetModules();
  [asked, posted] = [[], []];
  serves = () => true;
  vi.stubGlobal("self", { postMessage: (m: NowcastResponse) => posted.push(m) });
  vi.stubGlobal("OffscreenCanvas", Canvas);
  vi.stubGlobal("ImageData", class {});
  vi.stubGlobal("createImageBitmap", async (b: { storm: number }) => ({ ...b, close: () => {} }));
  vi.stubGlobal("fetch", async (url: string) => {
    const q = new URL(url).searchParams;
    const a = { scan: q.get("time")!, whole: q.get("width") === String(grid.width), tile: q.get("width") === "512" && q.get("height") === "512", box: q.get("bbox")! };
    asked.push(a);
    const ok = serves(a, asked.filter((o) => o.scan === a.scan && o.box === a.box).length);
    return { ok, blob: async () => ({ storm: a.scan === "newer" ? 12 : 0 }) };
  });
});
afterEach(() => vi.unstubAllGlobals());

it("works from the map's own tiles, and strips beside them", async () => {
  expect(await run()).toMatchObject({ ok: true });
  expect(asked.some((a) => a.whole)).toBe(false);
  // The place is on one of them.
  expect(asked.filter((a) => a.tile)).toHaveLength(2);
});

it("asks once more for a tile that failed", async () => {
  let hole = "";
  serves = (a, times) => a.scan !== "newer" || times > 1 || (hole ||= a.box) !== a.box;
  expect(await run()).toMatchObject({ ok: true });
  expect(asked.filter((a) => a.box === hole && a.scan === "newer")).toHaveLength(2);
  expect(asked.some((a) => a.whole)).toBe(false);
});

it("never works with a hole in a scan: storms in it would be gone for the next hour", async () => {
  let hole = "";
  const holed: typeof serves = (a) => a.scan !== "newer" || a.whole || (hole ||= a.box) !== a.box;
  serves = holed;
  // One picture of it all, as for a tilted map.
  expect(await run()).toMatchObject({ ok: true });
  expect(asked.filter((a) => a.whole).map((a) => a.scan)).toEqual(["newer"]);

  // Not to be had either: no estimate.
  vi.resetModules();
  [asked, posted, hole] = [[], [], ""];
  serves = (a, times) => !a.whole && holed(a, times);
  expect(await run()).toMatchObject({ ok: false, gap: "failed" });
});
