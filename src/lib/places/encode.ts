/**
 * Writes a square's file the way scripts/build-places.py does (format.ts says how it looks). Only for tests: they need
 * people and places of their own, and __fixtures__/sample.bin, written by the script, shows that both write the same.
 */
import { CELLS, checksum, KINDS, PARTS, STEPS, VERSION } from "./format";
import type { PlaceKind } from "./places";

export interface SquareInput {
  /** The south-west corner, in whole degrees. */
  lat: number;
  lon: number;
  people?: readonly { lat: number; lon: number; people: number }[];
  places?: readonly { kind: PlaceKind; name: string | null; lat: number; lon: number }[];
}

/** The file before it is zipped, and its CRC-32 for the list. */
export function encodeSquare({ lat, lon, people = [], places = [] }: SquareInput): { bytes: Uint8Array<ArrayBuffer>; sum: string } {
  const out: number[] = [0x53, 0x50, VERSION, lat & 255, lon & 255, (lon >> 8) & 255];
  const varint = (n: number) => {
    for (; n > 127; n = Math.floor(n / 128)) out.push((n % 128) | 128);
    out.push(n);
  };

  const cells = new Map<number, { people: number; east: number; north: number }>();
  for (const p of people) {
    const east = (p.lon - lon) * CELLS;
    const north = (p.lat - lat) * CELLS;
    if (!(east >= 0 && east < CELLS && north >= 0 && north < CELLS)) throw new Error("Those people live in another square");
    const at = Math.floor(north) * CELLS + Math.floor(east);
    const cell = cells.get(at) ?? { people: 0, east: 0, north: 0 };
    cells.set(at, { people: cell.people + p.people, east: cell.east + p.people * (east % 1), north: cell.north + p.people * (north % 1) });
  }
  const filled = [...cells].filter(([, c]) => c.people > 0).sort(([a], [b]) => a - b);
  varint(filled.length);
  filled.forEach(([at], i) => varint(at - (filled[i - 1]?.[0] ?? 0)));
  const step = (sum: number, n: number) => Math.min(STEPS - 1, Math.floor((sum / n) * STEPS));
  for (const [, c] of filled) out.push(step(c.east, c.people) * STEPS + step(c.north, c.people));
  for (const [, c] of filled) varint(c.people);

  const names: string[] = [];
  for (const kind of KINDS) {
    const list = places
      .filter((p) => p.kind === kind)
      .map((p) => ({ north: Math.round((p.lat - lat) * PARTS), east: Math.round((p.lon - lon) * PARTS), name: p.name ?? "" }))
      .sort((a, b) => a.north - b.north || a.east - b.east || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    if (list.some((p) => p.north < 0 || p.north >= PARTS || p.east < 0 || p.east >= PARTS)) throw new Error("That place is in another square");
    varint(list.length);
    list.forEach((p, i) => varint(p.north - (list[i - 1]?.north ?? 0)));
    for (const p of list) varint(p.east);
    names.push(...list.map((p) => p.name));
  }
  const text = new TextEncoder().encode(names.join("\n"));
  varint(text.length);
  const bytes = new Uint8Array(out.length + text.length);
  bytes.set(out);
  bytes.set(text, out.length);
  return { bytes, sum: checksum(bytes) };
}
