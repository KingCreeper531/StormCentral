/** Draws the small marks of our own map into public/fonts/map (marks-2.png, marks-2@2x.png and their lists): a town's dot and the plates behind a highway's number, in the shapes of the road signs: a shield with a crown for an interstate, a shield with points for a US highway, and a plain plate for the rest. As distances from their edge, so the style colors them. */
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
/** The outline of a shield, its right half from the top middle down to the tip; the left one mirrors it. */
type Half = [x: number, y: number][];
const INTERSTATE: Half = [[0, -7.6], [3, -8.6], [6.4, -8.4], [8.2, -5], [8.4, -1], [7.4, 3], [4.6, 6.4], [0, 8.8]];
const US: Half = [[0, -7.6], [2.6, -7], [5.2, -8.8], [8.4, -5.6], [7, -2.6], [8.4, 1.6], [6.8, 5.4], [2.4, 6.8], [0, 8.8]];
const shield = (half: Half) => {
  const points = [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y] as [number, number])];
  return (px: number, py: number) => {
    const [x, y] = [px - SIZE / 2, py - SIZE / 2];
    let [near, inside] = [Infinity, false];
    points.forEach(([ax, ay], i) => {
      const [bx, by] = points[(i + 1) % points.length]!;
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
      near = Math.min(near, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    });
    return inside ? -near : near;
  };
};
const MARKS = { dot, plate, interstate: shield(INTERSTATE), us: shield(US) };

for (const k of [1, 2]) {
  // MapLibre reads 0.75 as the edge, and a distance of 8 pixels of the picture as the whole range.
  const marks = Object.values(MARKS);
  const picture = png(SIZE * marks.length * k, SIZE * k, (x, y) => {
    const i = Math.floor(x / (SIZE * k));
    return Math.max(0, Math.min(255, Math.round(255 * (0.75 - (marks[i]!((x - i * SIZE * k + 0.5) / k, (y + 0.5) / k) * k) / 8))));
  });
  const all = { y: 0, width: SIZE * k, height: SIZE * k, pixelRatio: k, sdf: true };
  const middle = [[12 * k, 16 * k]];
  // A shield only gets wider: pulled up it would lose its shape.
  const wide = { ...all, stretchX: [[13 * k, 15 * k]], content: [8 * k, 9 * k, 20 * k, 19 * k] };
  const list = { dot: { ...all, x: 0 }, plate: { ...all, x: SIZE * k, stretchX: middle, stretchY: middle, content: [9 * k, 9 * k, 19 * k, 19 * k] }, interstate: { ...wide, x: 2 * SIZE * k }, us: { ...wide, x: 3 * SIZE * k } };
  // Browsers keep the sheet for a week: another one needs another name.
  const name = `public/fonts/map/marks-2${k > 1 ? "@2x" : ""}`;
  writeFileSync(`${name}.png`, picture);
  writeFileSync(`${name}.json`, `${JSON.stringify(list)}\n`);
}
