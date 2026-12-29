/**
 * The temperature as a tray icon, drawn without a browser's canvas: white digits with a dark outline on nothing, so it reads
 * on light and dark taskbars, and a dot for a warning. As the page draws it (components/shell/desktop-tray), with digits made
 * of strokes. A PNG as a data URL.
 */
import type { Badge } from "../../lib/native/tray-words";

const PX = 32;
type Point = readonly [number, number];

const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number): Point[] =>
  Array.from({ length: 13 }, (_, i) => {
    const a = ((from + ((to - from) * i) / 12) * Math.PI) / 180;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as const;
  });
/** In a box 1 wide and 2 high, y down; angles from the right, clockwise. */
const STROKES: Record<string, Point[][]> = {
  "0": [arc(0.5, 1, 0.5, 1, 0, 360)],
  "1": [[[0.12, 0.42], [0.6, 0], [0.6, 2]]],
  "2": [[...arc(0.5, 0.52, 0.48, 0.52, 190, 385), [0, 2], [1, 2]]],
  "3": [arc(0.45, 0.5, 0.48, 0.5, 205, 450), arc(0.45, 1.47, 0.53, 0.53, 270, 515)],
  "4": [[[0.72, 2], [0.72, 0], [0, 1.4], [1, 1.4]]],
  "5": [[[0.92, 0], [0.14, 0], [0.06, 0.9], ...arc(0.46, 1.36, 0.52, 0.64, 230, 505)]],
  "6": [[[0.78, 0], [0.12, 1.05]], arc(0.5, 1.4, 0.5, 0.6, 0, 360)],
  "7": [[[0, 0], [1, 0], [0.36, 2]]],
  "8": [arc(0.5, 0.49, 0.43, 0.49, 0, 360), arc(0.5, 1.47, 0.5, 0.53, 0, 360)],
  "9": [[[0.22, 2], [0.88, 0.95]], arc(0.5, 0.6, 0.5, 0.6, 0, 360)],
  "-": [[[0.1, 1.1], [0.8, 1.1]]],
};
const COLOR: Record<Badge, Point | readonly number[]> = { red: [255, 59, 48], orange: [255, 159, 10] };

function distance(x: number, y: number, [ax, ay]: Point, [bx, by]: Point): number {
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

export function temperatureIcon(label: string, badge: Badge | null): string {
  const n = Math.max(2, label.length);
  // Strokes and gaps get thinner with three characters; the digits always fill the height.
  const half = n > 2 ? 1.7 : 2.1;
  const outline = 1.6;
  const edge = half + outline;
  const gap = 2 * half + (n > 2 ? 1.1 : 1.8);
  const wide = (PX - 2 * edge - (n - 1) * gap) / n;
  const high = PX - 2 * edge - 4;
  const left = edge + ((n - label.length) * (wide + gap)) / 2;
  const lines = [...label].flatMap((c, i) => (STROKES[c] ?? []).map((s) => s.map(([x, y]): Point => [left + i * (wide + gap) + x * wide, edge + 2 + (y / 2) * high])));
  const rgba = new Uint8Array(PX * PX * 4);
  const cover = (d: number) => Math.max(0, Math.min(1, d + 0.5));
  for (let y = 0; y < PX; y++)
    for (let x = 0; x < PX; x++) {
      const [px, py] = [x + 0.5, y + 0.5];
      let d = Infinity;
      for (const s of lines) for (let i = 1; i < s.length; i++) d = Math.min(d, distance(px, py, s[i - 1]!, s[i]!));
      const ink = cover(half - d);
      let alpha = Math.max(ink, 0.85 * cover(edge - d));
      let color: readonly number[] = [255, 255, 255].map((v) => (alpha ? (v * ink) / alpha : 0));
      if (badge) {
        const r = Math.hypot(px - (PX - 7), py - 7);
        const [dot, ring] = [cover(5 - r), cover(7 - r)];
        const [c, a] = [color, alpha];
        const over = 0.85 * ring * (1 - dot) + dot;
        alpha = over + a * (1 - over);
        color = COLOR[badge].map((v, i) => (alpha ? (v * dot + c[i]! * a * (1 - over)) / alpha : 0));
      }
      rgba.set([...color.map(Math.round), Math.round(alpha * 255)], (y * PX + x) * 4);
    }
  return `data:image/png;base64,${base64(png(rgba))}`;
}

/* ---------- PNG, uncompressed ---------- */

const CRC = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const u32 = (v: number) => [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
function chunk(name: string, data: number[]): number[] {
  const body = [...[...name].map((c) => c.charCodeAt(0)), ...data];
  return [...u32(data.length), ...body, ...u32((body.reduce((c, b) => CRC[(c ^ b) & 255]! ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0)];
}
function png(rgba: Uint8Array): number[] {
  const rows: number[] = [];
  for (let y = 0; y < PX; y++) rows.push(0, ...rgba.subarray(y * PX * 4, (y + 1) * PX * 4));
  let [a, b] = [1, 0];
  for (const v of rows) b = (b + (a = (a + v) % 65521)) % 65521;
  const size = rows.length;
  const z = [0x78, 0x01, 1, size & 255, size >> 8, ~size & 255, (~size >> 8) & 255, ...rows, ...u32(((b << 16) | a) >>> 0)];
  return [0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, ...chunk("IHDR", [...u32(PX), ...u32(PX), 8, 6, 0, 0, 0]), ...chunk("IDAT", z), ...chunk("IEND", [])];
}
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function base64(bytes: number[]): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const v = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    s += LETTERS[v >> 18]! + LETTERS[(v >> 12) & 63]! + (i + 1 < bytes.length ? LETTERS[(v >> 6) & 63]! : "=") + (i + 2 < bytes.length ? LETTERS[v & 63]! : "=");
  }
  return s;
}
