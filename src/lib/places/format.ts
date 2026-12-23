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
 * The list of the files (squares.ts) has the CRC-32 of each, which is also in its name. Whatever doesn't fit it, or
 * these rules, isn't read at all: no answer is better than a wrong one. scripts/build-places.py writes the files, and
 * encode.ts the ones for tests.
 */
import type { PlaceKind, StormPlace } from "./places";

export const VERSION = 1;
/** Cells along a side of the square, and steps along a side of a cell. */
export const CELLS = 200;
export const STEPS = 16;
/** Steps along a side of the square. */
export const LINES = CELLS * STEPS;
/** Parts of a degree that places are kept in: 11 m. */
export const PARTS = 10_000;
/** In the order of the file: new ones go at the end, with a new version. */
export const KINDS: readonly PlaceKind[] = ["school", "care", "mobileHomes", "airport", "hospital"];

/** Far more than there is anywhere (the fullest file has 0.4 MB, 8,000 places and 15,000 people in a cell). */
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

let table: Uint32Array | undefined;

/** The usual CRC-32 (gzip's), as 8 hex digits. */
export function checksum(bytes: Uint8Array): string {
  table ??= Uint32Array.from({ length: 256 }, (_, i) => {
    for (let k = 0; k < 8; k++) i = i & 1 ? (i >>> 1) ^ 0xedb88320 : i >>> 1;
    return i >>> 0;
  });
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]!) & 255]! ^ (c >>> 8);
  return ((c ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
}

/** Reads a file (unzipped). Null: it is damaged, cut off, another square's or from another version. */
export function decodeSquare(bytes: Uint8Array, lat: number, lon: number, sum: string): Square | null {
  if (bytes.length > MOST.bytes || bytes.length < 6 || checksum(bytes) !== sum) return null;
  if (bytes[0] !== 0x53 || bytes[1] !== 0x50 || bytes[2] !== VERSION) return null;
  const head = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (head.getInt8(3) !== lat || head.getInt16(4, true) !== lon) return null;

  let at = 6;
  let ok = true;
  /** Past the end or over `most`, everything after it is worthless too. */
  const varint = (most: number): number => {
    let n = 0;
    for (let unit = 1; unit <= 2 ** 21; unit *= 128) {
      const byte = bytes[at++];
      if (byte === undefined) break;
      n += (byte & 127) * unit;
      if (byte < 128) {
        if (n <= most) return n;
        break;
      }
    }
    ok = false;
    return 0;
  };

  const cells = varint(CELLS * CELLS);
  const col = new Uint16Array(cells);
  const row = new Uint16Array(cells);
  const people = new Uint32Array(cells);
  for (let i = 0, cell = 0; i < cells; i++) {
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
  for (let i = 0; i < cells; i++) if ((people[i] = varint(MOST.people)) === 0) return null;

  const places: StormPlace[] = [];
  for (const kind of KINDS) {
    const first = places.length;
    const many = varint(MOST.places);
    for (let i = 0, north = 0; i < many && ok; i++) {
      north += varint(PARTS);
      if (north >= PARTS) return null;
      places.push({ id: "", kind, name: null, lat: (lat * PARTS + north) / PARTS, lon: 0 });
    }
    for (let i = first, same = 1; i < places.length; i++) {
      const place = places[i]!;
      const east = varint(PARTS - 1);
      place.lon = (lon * PARTS + east) / PARTS;
      const before = places[i - 1];
      // Two at the same spot still need an id each.
      same = i > first && before!.lat === place.lat && before!.lon === place.lon ? same + 1 : 1;
      place.id = `${kind}:${Math.round(place.lat * PARTS)}:${Math.round(place.lon * PARTS)}${same > 1 ? `:${same}` : ""}`;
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
