import { afterEach, describe, expect, it, vi } from "vitest";
import { drawTile, inSight, isWhole } from "./goes-tile";
import { satelliteTileUrl } from "./satellite";

afterEach(() => vi.unstubAllGlobals());

const at = (z: number, x: number, y: number, sat: "east" | "west" = "east") => satelliteTileUrl("infrared", sat, Date.UTC(2026, 11, 28, 22)).replace("{z}/{y}/{x}", `${z}/${y}/${x}`);
const MEXICO = at(5, 7, 14);
const EUROPE = at(5, 17, 10);
const pixels = (color: number[], holes = 0) => new Uint8ClampedArray(Array.from({ length: 1000 }, (_, i) => (i < holes ? [0, 0, 0, 0] : color)).flat());

describe("a tile of a GOES picture", () => {
  it("knows where all of it is in the satellite's sight", () => {
    expect([MEXICO, EUROPE, at(0, 0, 0), at(5, 30, 14, "west"), "nonsense"].map(inSight)).toEqual([true, false, false, true, false]);
  });

  it("is whole without holes, and not all black", () => {
    expect(isWhole(pixels([90, 90, 90, 255]))).toBe(true);
    expect(isWhole(pixels([90, 90, 90, 255], 45))).toBe(false);
    expect(isWhole(pixels([0, 0, 0, 255]))).toBe(false);
  });

  const ask = async (url: string, res: Response, data = pixels([90, 90, 90, 255])) => {
    vi.stubGlobal("fetch", async () => res);
    vi.stubGlobal("createImageBitmap", async () => ({ width: 100, height: 10, close() {} }));
    const put = vi.fn();
    const status = await drawTile(url, true, () => ({ clearRect() {}, drawImage() {}, getImageData: () => ({ data }) as ImageData, putImageData: put }), new AbortController().signal).then(
      () => 200,
      (e: { status: number }) => e.status,
    );
    return [status, put.mock.calls.length];
  };
  const png = () => new Response(new Uint8Array(9), { headers: { "content-type": "image/png" } });

  it("fails where it should be and isn't, so that it's asked for again", async () => {
    expect(await ask(MEXICO, new Response("Not Found", { status: 404 }))).toEqual([503, 0]);
    expect(await ask(MEXICO, png(), pixels([90, 90, 90, 255], 400))).toEqual([503, 0]);
    expect(await ask(MEXICO, new Response("<Error/>", { headers: { "content-type": "text/xml" } }))).toEqual([503, 0]);
    expect(await ask(MEXICO, png())).toEqual([200, 1]);
  });

  it("lets Air Mass and Fire Temperature have their holes: NASA's have them by nature", async () => {
    const other = (layer: string) => MEXICO.replace("ABI_Band13_Clean_Infrared", layer);
    const holed = () => pixels([90, 90, 90, 255], 400);
    for (const layer of ["ABI_Air_Mass", "ABI_FireTemp"]) {
      expect((await ask(other(layer), png(), holed()))[0], layer).toBe(200);
      expect((await ask(other(layer), new Response("Not Found", { status: 404 })))[0], layer).toBe(503);
    }
    for (const layer of ["ABI_GeoColor", "ABI_Dust", "ABI_Band2_Red_Visible_1km"]) expect((await ask(other(layer), png(), holed()))[0], layer).toBe(503);
  });

  it("is nothing to worry about past the Earth's edge", async () => {
    expect(await ask(EUROPE, new Response("Not Found", { status: 404 }))).toEqual([404, 0]);
    expect(await ask(EUROPE, png(), pixels([0, 0, 0, 0]))).toEqual([200, 1]);
  });
});
