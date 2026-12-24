import { crc32, deflateSync } from "node:zlib";
import { expect, it } from "vitest";
import { decodePng } from "./png";

const chunk = (type: string, data: Uint8Array) => {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};

/** The predictor of the PNG specification, for each kind of line. */
function predict(filter: number, a: number, b: number, c: number): number {
  if (filter < 3) return [0, a, b][filter]!;
  if (filter === 3) return (a + b) >> 1;
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function encode(pixels: Uint8Array, width: number, height: number, type: number, bpp: number) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, type, 0, 0, 0], 8);
  const stride = width * bpp;
  const at = (x: number, y: number) => (x < 0 || y < 0 ? 0 : pixels[y * stride + x]!);
  const lines = Array.from({ length: height }, (_, y) => {
    const filter = y % 5;
    return Buffer.from([filter, ...Array.from({ length: stride }, (_, x) => (at(x, y) - predict(filter, at(x - bpp, y), at(x, y - 1), x < bpp ? 0 : at(x - bpp, y - 1))) & 255)]);
  });
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(Buffer.concat(lines))), chunk("IEND", Buffer.alloc(0))]);
}

const noise = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 7919 + (i >> 3) * 104_729) & 255);

it("undoes every kind of line, with and without colors", () => {
  const rgba = noise(23 * 31 * 4);
  expect(Buffer.from(decodePng(encode(rgba, 23, 31, 6, 4)).rgba).equals(Buffer.from(rgba))).toBe(true);
  const rgb = noise(23 * 31 * 3);
  const got = decodePng(encode(rgb, 23, 31, 2, 3)).rgba;
  for (let i = 0; i < 23 * 31; i++) expect([...got.subarray(i * 4, i * 4 + 4)]).toEqual([...rgb.subarray(i * 3, i * 3 + 3), 255]);
});
