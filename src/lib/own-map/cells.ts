/**
 * How our own map lies in storage, the same for the build (scripts/own-map) and the app:
 *
 *   current.json                     which month is in use, and for which squares there are streets
 *   notice.txt                       whose data it is, and its license
 *   2026-12/t/{z}/{x}/{y}.bin        a tile by itself: the world to zoom 6 (before 2027-02: to zoom 8, the US to 10)
 *   2026-12/w/{x}-{y}.bin            the world's zoom 7 and 8 of one square of zoom 6
 *   2026-12/n/{x}-{y}.bin            the US's zoom 9 and 10 of one square of zoom 6
 *   2026-12/m/{x}-{y}.bin            the streets, zoom 11 to 15, of one square of zoom 10 (about 30 km wide)
 *   2026-12/h/{x}-{y}.bin            its houses, zoom 14, and their numbers in tiles of their own (numbersId)
 *
 * The w, n, m and h files are PMTiles. All end in .bin, because Cloudflare keeps files with that ending by itself.
 * A month's files never change. Small squares because the list of what is inside comes with the first bytes of a file:
 * one short request for a neighbourhood, where one file for a whole region needs two or three.
 */
import { tileId, tileOf } from "./pmtiles";

export const WORLD_ZOOM = 8;
/**
 * The last zoom of tiles by themselves, in a month with packs. The first map anybody sees is of these: one request each,
 * and mostly at hand near everybody. Closer in, who is the first to look somewhere waits for a file once and not for
 * each tile: measured with four tiles in view, the next zoom took 32 ms instead of 250.
 */
export const SINGLE_ZOOM = 6;
/** The last zoom before the streets' files, and the size of their squares. */
export const CELL_ZOOM = 10;
export const STREET_ZOOMS = [11, 12, 13, 14, 15] as const;
export const HOUSE_ZOOM = 14;
/**
 * Where the numbers of a tile of houses are in the same file: under the first of the four closer tiles in it, which no
 * file of houses has. An app that doesn't know that never asks for them. Files from before 2027-02 have the numbers in
 * the houses' own tile.
 */
export const numbersId = (houses: number): number => {
  const [z, x, y] = tileOf(houses);
  return tileId(z + 1, x * 2, y * 2);
};

/** The squares are listed by the zoom 6 square they are in: 16 by 16 of them, a bit for each. */
const GROUP_ZOOM = 6;
const SIDE = 2 ** (CELL_ZOOM - GROUP_ZOOM);

export type Cell = readonly [x: number, y: number];
/** Zoom 6 square ("14-25") to 64 hex digits, row by row. */
export type Cover = Record<string, string>;

export interface Current {
  version: 1;
  /** The folder in use: 2026-12. */
  month: string;
  /** Squares with streets. */
  cover: Cover;
  /** Squares with a file of houses; the rest of `cover` has none. */
  houses: Cover;
  /** Zoom 7 to 10 lie in packs (packPath), not as tiles by themselves. */
  packs?: true;
  /** Months up to this one stay out of use: somebody went back to an older one by hand. The next month comes as usual. */
  skip?: string;
}

/**
 * The world outside the US (world.json, asked for only by who looks there): zoom 9 to 12 in a file for each square of
 * zoom 8, and closer in the same files as in the US, but only for squares of zoom 10 with houses. The rest, desert and
 * open sea, isn't there.
 */
export const FAR_ZOOM = 8;
export const FAR_ZOOMS = [9, 10, 11, 12] as const;
export const NEAR_ZOOMS = [13, 14, 15] as const;
export interface WorldNote {
  version: 1;
  /** The folder in use: world-2026-12. */
  folder: string;
  /** Squares of zoom 8. */
  far: Cover;
  /** Squares of zoom 10, each with streets and houses. */
  near: Cover;
}

export const tilePath = (month: string, z: number, x: number, y: number) => `${month}/t/${z}/${x}/${y}.bin`;
/** The file zoom 7 to 10 of a month with packs are in. */
export const packPath = (month: string, z: number, x: number, y: number) => `${month}/${z <= WORLD_ZOOM ? "w" : "n"}/${x >> (z - SINGLE_ZOOM)}-${y >> (z - SINGLE_ZOOM)}.bin`;
export const cellPath = (month: string, what: "m" | "h" | "f", [x, y]: Cell) => `${month}/${what}/${x}-${y}.bin`;

export function coverOf(cells: Iterable<Cell>): Cover {
  const bits = new Map<string, number[]>();
  for (const [x, y] of cells) {
    const key = `${Math.floor(x / SIDE)}-${Math.floor(y / SIDE)}`;
    let digits = bits.get(key);
    if (!digits) bits.set(key, (digits = new Array<number>((SIDE * SIDE) / 4).fill(0)));
    const i = (y % SIDE) * SIDE + (x % SIDE);
    digits[i >> 2]! |= 8 >> (i & 3);
  }
  return Object.fromEntries([...bits].sort(([a], [b]) => a.localeCompare(b)).map(([k, digits]) => [k, digits.map((d) => d.toString(16)).join("")]));
}

export function covers(cover: Cover, [x, y]: Cell): boolean {
  const digits = cover[`${Math.floor(x / SIDE)}-${Math.floor(y / SIDE)}`];
  if (!digits) return false;
  const i = (y % SIDE) * SIDE + (x % SIDE);
  return (parseInt(digits[i >> 2] ?? "0", 16) & (8 >> (i & 3))) !== 0;
}

/** The square of zoom 10 a tile closer in is in. */
export const cellOf = (z: number, x: number, y: number): Cell => [Math.floor(x / 2 ** (z - CELL_ZOOM)), Math.floor(y / 2 ** (z - CELL_ZOOM))];

/** Whether we have a tile of zoom 9 or 10: when any square with streets is in it. */
export function coversTile(cover: Cover, z: number, x: number, y: number): boolean {
  if (z <= WORLD_ZOOM) return true;
  if (z >= CELL_ZOOM) return covers(cover, cellOf(z, x, y));
  const n = 2 ** (CELL_ZOOM - z);
  for (let dx = 0; dx < n; dx++) for (let dy = 0; dy < n; dy++) if (covers(cover, [x * n + dx, y * n + dy])) return true;
  return false;
}

export const MONTH = /^\d{4}-\d{2}$/;

const isCover = (c: unknown): c is Cover => !!c && typeof c === "object" && Object.entries(c).every(([k, v]) => /^\d+-\d+$/.test(k) && typeof v === "string" && /^[0-9a-f]{64}$/.test(v));

/** current.json as it should be, or null. */
export function readCurrent(raw: unknown): Current | null {
  const c = raw as Partial<Current> | null;
  if (!c || c.version !== 1 || typeof c.month !== "string" || !MONTH.test(c.month) || !isCover(c.cover) || !isCover(c.houses)) return null;
  return { version: 1, month: c.month, cover: c.cover, houses: c.houses, ...(c.packs === true && { packs: true }), ...(typeof c.skip === "string" && MONTH.test(c.skip) && { skip: c.skip }) };
}

export const WORLD_FOLDER = /^world-\d{4}-\d{2}$/;

/** world.json as it should be, or null. */
export function readWorld(raw: unknown): WorldNote | null {
  const w = raw as Partial<WorldNote> | null;
  if (!w || w.version !== 1 || typeof w.folder !== "string" || !WORLD_FOLDER.test(w.folder) || !isCover(w.far) || !isCover(w.near)) return null;
  return { version: 1, folder: w.folder, far: w.far, near: w.near };
}
