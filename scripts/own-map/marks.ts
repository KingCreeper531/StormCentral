/** Draws the two small marks of our own map into public/fonts/map (marks.png, marks@2x.png and their lists): a town's dot and the plate behind a highway's number. As distances from their edge, so the style colors them. */
import { writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

const chunk = (type: string, data: Uint8Array) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};
function png(w: number, h: number, alpha: (x: number, y: number) => number): Buffer {
  const rows = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rows[y * (1 + w * 4) + 1 + x * 4 + 3] = alpha(x, y);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w);
  head.writeUInt32BE(h, 4);
  head.set([8, 6], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

const SIZE = 28;
/** Pixels outside the edge (inside: below zero). */
const dot = (x: number, y: number) => Math.hypot(x - SIZE / 2, y - SIZE / 2) - 4.5;
const plate = (x: number, y: number) => {
  const [half, round] = [6, 2.5];
  const [dx, dy] = [Math.abs(x - SIZE / 2) - half + round, Math.abs(y - SIZE / 2) - half + round];
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - round;
};
for (const k of [1, 2]) {
  // MapLibre reads 0.75 as the edge, and a distance of 8 pixels of the picture as the whole range.
  const picture = png(SIZE * 2 * k, SIZE * k, (x, y) => {
    const [mark, mx] = x < SIZE * k ? [dot, x] : [plate, x - SIZE * k];
    return Math.max(0, Math.min(255, Math.round(255 * (0.75 - (mark((mx + 0.5) / k, (y + 0.5) / k) * k) / 8))));
  });
  const all = { y: 0, width: SIZE * k, height: SIZE * k, pixelRatio: k, sdf: true };
  const middle = [[12 * k, 16 * k]];
  const list = { dot: { ...all, x: 0 }, plate: { ...all, x: SIZE * k, stretchX: middle, stretchY: middle, content: [9 * k, 9 * k, 19 * k, 19 * k] } };
  const name = `public/fonts/map/marks${k > 1 ? "@2x" : ""}`;
  writeFileSync(`${name}.png`, picture);
  writeFileSync(`${name}.json`, `${JSON.stringify(list)}\n`);
}
