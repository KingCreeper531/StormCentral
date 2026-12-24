import { latFromMercatorY, mercatorY, type BBox } from "../geo";

export type { NextHourMap } from "./fresh";

/**
 * The chance of rain and of storms within the next hour (Experiment): the file that research/next-hour/country.py leaves,
 * and what the app makes of it. A chance and never a picture of the radar to come: it's one map for the whole hour.
 * What it was tested on, and how well it did: research/next-hour/results/proof-2026.md.
 */

/** A byte for each cell, row by row from the northwest: rain in the low half, storms in the high half. */
export const GRID = { cols: 3500, rows: 1750, west: -130, north: 55, cell: 0.02 } as const;
/** 0 to 10: the chance, in tenths. This: there already when the radar looked. Above it: no radar looks there. */
const THERE = 11;

export type NextHourKind = "rain" | "storms";
export interface NextHourList {
  v: 1;
  /** The newest scan it was made from (ms). It's about the hour after that. */
  time: number;
  file: string;
}
export const NEXT_HOUR_FILE = /^\d{13}\.bin$/;
export const HOUR_MS = 3_600_000;
export function readNextHourList(x: unknown): NextHourList {
  const l = x as NextHourList | null;
  if (l?.v !== 1 || !Number.isFinite(l.time) || !NEXT_HOUR_FILE.test(l.file)) throw new Error("Not a list of the next hour");
  return l;
}

export function readCells(bytes: Uint8Array): Uint8Array {
  if (bytes.length !== GRID.cols * GRID.rows) throw new Error("Not a map of the next hour");
  return bytes;
}

export type Told = { state: "outside" | "unknown" | "there" } | { state: "chance"; /** Out of ten. */ tenths: number };

const half = (cell: number, kind: NextHourKind) => (kind === "rain" ? cell & 15 : cell >> 4);

/** What it says about a place. */
export function toldAt(cells: Uint8Array, kind: NextHourKind, lat: number, lon: number): Told {
  const x = Math.floor((lon - GRID.west) / GRID.cell);
  const y = Math.floor((GRID.north - lat) / GRID.cell);
  if (!(x >= 0 && x < GRID.cols && y >= 0 && y < GRID.rows)) return { state: "outside" };
  const v = half(cells[y * GRID.cols + x]!, kind);
  if (v === THERE) return { state: "there" };
  return v > THERE ? { state: "unknown" } : { state: "chance", tenths: v };
}

/** Under 3 in 10 nothing is drawn. A gray that gets stronger, on dark maps and light ones: the radar has every other colour, and violet is its hail. */
export const STEPS = [
  { from: 3, to: 4, word: "Maybe", rgba: [158, 168, 186, 82] },
  { from: 5, to: 7, word: "Likely", rgba: [158, 168, 186, 148] },
  { from: 8, to: 10, word: "Very likely", rgba: [158, 168, 186, 235] },
] as const;
export const stepOf = (tenths: number) => STEPS.findLast((s) => tenths >= s.from) ?? null;
export const stepColor = ({ rgba: [r, g, b, a] }: (typeof STEPS)[number]) => `rgb(${r} ${g} ${b} / ${(a / 255).toFixed(2)})`;

export interface Painted {
  box: BBox;
  /** One pixel for every this many cells. */
  every: number;
  width: number;
  height: number;
  pixels: Uint8ClampedArray<ArrayBuffer>;
}

/** What to paint for a view: some room around it, whole cells, and no more pixels than an old phone can take. Null: the map doesn't reach there. */
export function frameFor(view: BBox, most = 2048): Omit<Painted, "pixels"> | null {
  const room = 0.25;
  const [w, h] = [view.east - view.west, view.north - view.south];
  const cut = (v: number, to: number) => Math.max(0, Math.min(to, v));
  const x0 = cut(Math.floor((view.west - w * room - GRID.west) / GRID.cell), GRID.cols);
  const x1 = cut(Math.ceil((view.east + w * room - GRID.west) / GRID.cell), GRID.cols);
  const y0 = cut(Math.floor((GRID.north - view.north - h * room) / GRID.cell), GRID.rows);
  const y1 = cut(Math.ceil((GRID.north - view.south + h * room) / GRID.cell), GRID.rows);
  if (x1 <= x0 || y1 <= y0) return null;
  const box = { west: GRID.west + x0 * GRID.cell, east: GRID.west + x1 * GRID.cell, north: GRID.north - y0 * GRID.cell, south: GRID.north - y1 * GRID.cell };
  // On the map a degree of latitude is longer than one of longitude, so the picture has more rows than cells.
  const rows = ((mercatorY(box.north) - mercatorY(box.south)) * 180) / Math.PI / GRID.cell;
  const every = Math.ceil(Math.max(x1 - x0, rows) / most);
  return { box, every, width: Math.ceil((x1 - x0) / every), height: Math.ceil(rows / every) };
}

/** The steps as a picture for the map (Web Mercator). Where it was there already stays clear: that's the radar's to show, and the key says so. */
export function paint(cells: Uint8Array, kind: NextHourKind, frame: Omit<Painted, "pixels">): Painted {
  const { box, width, height } = frame;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const colors = new Uint32Array(16);
  const bytes = new Uint8Array(colors.buffer);
  for (let v = 0; v < THERE; v++) bytes.set(stepOf(v)?.rgba ?? [0, 0, 0, 0], v * 4);
  const out = new Uint32Array(pixels.buffer);
  const top = mercatorY(box.north);
  const step = (mercatorY(box.south) - top) / height;
  const columns = Int32Array.from({ length: width }, (_, i) => Math.min(GRID.cols - 1, Math.floor((box.west - GRID.west + ((i + 0.5) * (box.east - box.west)) / width) / GRID.cell)));
  for (let j = 0; j < height; j++) {
    const row = Math.min(GRID.rows - 1, Math.max(0, Math.floor((GRID.north - latFromMercatorY(top + (j + 0.5) * step)) / GRID.cell))) * GRID.cols;
    for (let i = 0; i < width; i++) out[j * width + i] = colors[half(cells[row + columns[i]!]!, kind)]!;
  }
  return { ...frame, pixels };
}

/** Whether a picture still does for a view: it reaches as far, and (once the map stands still) is as fine. */
export function stillGood(painted: Omit<Painted, "pixels">, view: BBox, wanted: Omit<Painted, "pixels">, moving = false): boolean {
  const { box: has, every } = painted;
  const { box: most } = wanted;
  // An edge of the whole map is as far as it goes, wherever the view ends.
  return (moving || every === wanted.every) && has.west <= Math.max(view.west, most.west) && has.east >= Math.min(view.east, most.east) && has.north >= Math.min(view.north, most.north) && has.south <= Math.max(view.south, most.south);
}
