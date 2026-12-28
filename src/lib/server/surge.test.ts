import { crc32, deflateSync, gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { riskSource, SQUARE, SURGE } from "../surge/model";
import { surgeSource, surgeSquare } from "./surge";

/** A picture of one color, as NOAA sends it. */
function png(color: readonly number[]) {
  const chunk = (type: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(SQUARE, 0);
  head.writeUInt32BE(SQUARE, 4);
  head.set([8, 6, 0, 0, 0], 8);
  const line = Buffer.concat([Buffer.of(0), ...Array.from({ length: SQUARE }, () => Buffer.from(color))]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(Buffer.concat(Array(SQUARE).fill(line)))), chunk("IEND", Buffer.alloc(0))]);
}
const upstream = (answer: (url: string) => Response) => {
  const fetched = vi.fn(async (url: string) => answer(url));
  vi.stubGlobal("fetch", fetched);
  return fetched;
};
afterEach(() => vi.unstubAllGlobals());

const florida = (x: number) => ({ z: 9, x, y: 216 });
describe("surgeSquare", () => {
  it("asks NOAA once for everybody, and keeps the answer", async () => {
    const fetched = upstream(() => new Response(png([255, 170, 0, 255])));
    const [a, b] = await Promise.all([surgeSquare(riskSource("3")!, florida(139)), surgeSquare(riskSource("3")!, florida(139))]);
    expect(a).toBe(b);
    expect(await surgeSquare(riskSource("3")!, florida(139))).toBe(a);
    expect(fetched).toHaveBeenCalledTimes(1);
    const cells = gunzipSync(a);
    expect(cells.length).toBe(SQUARE * SQUARE);
    expect(cells.every((c) => c === SURGE.to9)).toBe(true);
  });
  it("keeps no failure: an error or a page in place of a picture is asked again", async () => {
    upstream(() => new Response("<html>", { status: 200 }));
    await expect(surgeSquare(riskSource("3")!, florida(140))).rejects.toThrow();
    const fetched = upstream(() => new Response(png([0, 0, 0, 0])));
    expect(gunzipSync(await surgeSquare(riskSource("3")!, florida(140))).every((c) => c === 0)).toBe(true);
    expect(fetched).toHaveBeenCalledTimes(1);
  });
  it("where no map reaches, NOAA isn't asked", async () => {
    const fetched = upstream(() => new Response(null, { status: 500 }));
    expect((await surgeSquare(riskSource("3")!, { z: 9, x: 106, y: 194 })).length).toBe(0);
    expect(fetched).not.toHaveBeenCalled();
  });
});

it("an address of an older forecast is no map any more", async () => {
  const at = Date.now() - 3_600_000;
  upstream((url) => Response.json({ features: url.includes("/24/") ? [{ attributes: { idp_filedate: at }, geometry: { rings: [[[-88, 24], [-75, 36], [-80, 30]]] } }] : [] }));
  expect((await surgeSource(`now-${at}`))?.pictures[0]!.layers).toEqual([25]);
  expect(await surgeSource(`now-${at - 1}`)).toBeNull();
  expect(await surgeSource("category-9")).toBeNull();
});
