/**
 * One square degree's file: who lives there on a grid of 0.005 degrees (about 500 m), and the places.
 *
 * The file is this, gzipped (numbers of more than one byte: lowest first; "varint": 7 bits a byte, lowest first, the
 * top bit set on all but the last):
 *
 *   "SP", version (1 byte), latitude (1 byte, signed) and longitude (2 bytes, signed) of the south-west corner
 *   people:  varint how many cells have any
 *            for each, west to east and then south to north: varint cells since the last one (row * 200 + column)
 *            for each: 1 byte, where in the cell its people live on average (column * 16 + row, in 16ths of the cell)
 *            for each: varint people
 *   places:  for each kind in KINDS: varint how many, south to north
 *              for each: varint ten-thousandths of a degree north of the last one
 *              for each: varint ten-thousandths of a degree east of the corner
 *   names:   varint bytes, then all the names in the same order, UTF-8, a line each (empty: the list has none)
 *
 * The list of the files (squares.ts) has the CRC-32 of each one's contents, which is also in its name. Whatever
 * doesn't fit it, or these rules, isn't read at all: no answer is better than a wrong one. scripts/build-places.py
 * writes the files, and encode.ts the ones for tests.
 */
import { gunzipIfNeeded } from "../pro/nexrad/gzip";
import type { PlaceKind, StormPlace } from "./places";
import { EVERY, turns } from "./turns";

export const VERSION = 2;
/** Cells along a side of the square, and steps along a side of a cell. */
export const CELLS = 200;
export const STEPS = 16;
/** Steps along a side of the square. */
export const LINES = CELLS * STEPS;
/** Parts of a degree that places are kept in: 11 m. */
export const PARTS = 10_000;
/** In the order of the file: new ones go at the end, with a new version. */
export const KINDS: readonly PlaceKind[] = ["school", "care", "mobileHomes", "airport", "hospital", "emergencyHospital"];

/** Far more than there is anywhere (Philadelphia's file has 0.2 MB and 3,500 places, and a cell in New York 19,000 people). */
export const MOST = { bytes: 4_000_000, people: 100_000, places: 50_000, name: 200 } as const;

export interface Square {
  lat: number;
  lon: number;
  /** Where each cell's people live, in steps from the west and south sides (the middle of a step is half on). */
  col: Uint16Array;
  row: Uint16Array;
  people: Uint32Array;
  places: StormPlace[];
}

export const squareName = (lat: number, lon: number) => `${lat}_${lon}`;

const hex = (n: number) => n.toString(16).padStart(8, "0");

let table: Uint32Array | undefined;

/** The usual CRC-32 (gzip's), as 8 hex digits. */
export function checksum(bytes: Uint8Array): string {
  table ??= Uint32Array.from({ length: 256 }, (_, i) => {
    for (let k = 0; k < 8; k++) i = i & 1 ? (i >>> 1) ^ 0xedb88320 : i >>> 1;
    return i >>> 0;
  });
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]!) & 255]! ^ (c >>> 8);
  return hex((c ^ 0xffffffff) >>> 0);
}

/** A file's contents. Null: they aren't those with this checksum. */
export async function unzip(file: Uint8Array, sum: string): Promise<Uint8Array | null> {
  // Something on the way may have unzipped it.
  if (file[0] !== 0x1f || file[1] !== 0x8b) return file.length <= MOST.bytes && checksum(file) === sum ? file : null;
  // A gzip file ends with the checksum of what is in it, and the browser holds it to that. Doing so again takes longer than all the rest.
  if (file.length < 18 || hex(new DataView(file.buffer, file.byteOffset).getUint32(file.length - 8, true)) !== sum) return null;
  return gunzipIfNeeded(file, MOST.bytes).catch(() => null);
}

/** Reads a file's contents. Null: they are damaged, cut off, another square's or from another version. */
export async function decodeSquare(bytes: Uint8Array, lat: number, lon: number): Promise<Square | null> {
  if (bytes.length > MOST.bytes || bytes.length < 6) return null;
  if (bytes[0] !== 0x53 || bytes[1] !== 0x50 || bytes[2] !== VERSION) return null;
  const head = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (head.getInt8(3) !== lat || head.getInt16(4, true) !== lon) return null;

  let at = 6;
  let ok = true;
  /** Past the end or over `most`, everything after it is worthless too. */
  const varint = (most: number): number => {
    let n = bytes[at++]!;
    if (n > 127) {
      n &= 127;
      let unit = 128;
      let byte: number | undefined;
      do {
        byte = bytes[at++];
        n += (byte! & 127) * unit;
        unit *= 128;
      } while (byte! > 127 && unit < 2 ** 28);
    }
    if (at <= bytes.length && n <= most) return n;
    ok = false;
    return 0;
  };

  const turn = turns();
  const cells = varint(CELLS * CELLS);
  if (!ok || at + 3 * cells > bytes.length) return null;
  const col = new Uint16Array(cells);
  const row = new Uint16Array(cells);
  const people = new Uint32Array(cells);
  for (let i = 0, cell = 0; i < cells; i++) {
    if (i % EVERY === 0) await turn();
    const gap = varint(CELLS * CELLS);
    cell += gap;
    if (cell >= CELLS * CELLS || (i > 0 && gap === 0)) return null;
    col[i] = (cell % CELLS) * STEPS;
    row[i] = Math.floor(cell / CELLS) * STEPS;
  }
  if (!ok || at + cells > bytes.length) return null;
  for (let i = 0; i < cells; i++) {
    const inCell = bytes[at++]!;
    col[i]! += inCell >> 4;
    row[i]! += inCell & 15;
  }
  for (let i = 0; i < cells; i++) {
    if (i % EVERY === 0) await turn();
    if ((people[i] = varint(MOST.people)) === 0) return null;
  }

  const places: StormPlace[] = [];
  for (const kind of KINDS) {
    const many = varint(MOST.places);
    if (at + 2 * many > bytes.length) return null;
    const lats = new Uint16Array(many);
    for (let i = 0, north = 0; i < many; i++) {
      north += varint(PARTS);
      if (north >= PARTS) return null;
      lats[i] = north;
    }
    for (let i = 0, same = 1, before = -1; i < many; i++) {
      if (i % EVERY === 0) await turn();
      const north = lat * PARTS + lats[i]!;
      const east = lon * PARTS + varint(PARTS - 1);
      // Two at the same spot still need an id each.
      same = east === before && lats[i] === lats[i - 1] ? same + 1 : 1;
      before = east;
      places.push({ id: `${kind}:${north}:${east}${same > 1 ? `:${same}` : ""}`, kind, name: null, lat: north / PARTS, lon: east / PARTS });
    }
  }
  const size = varint(MOST.bytes);
  if (!ok || at + size !== bytes.length) return null;
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes.subarray(at));
  } catch {
    return null;
  }
  const names = places.length ? text.split("\n") : [];
  if (names.length !== places.length || (!places.length && text)) return null;
  for (let i = 0; i < places.length; i++) places[i]!.name = names[i] || null;
  return { lat, lon, col, row, people, places };
}
