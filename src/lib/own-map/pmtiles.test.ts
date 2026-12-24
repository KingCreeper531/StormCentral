import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { findEntry, HEADER_BYTES, idsUnder, readEntries, readHeader, START_BYTES, tileId, tileOf, writeEntries, writeFile, type Entry } from "./pmtiles";

const same = (b: Uint8Array) => createHash("sha1").update(b).digest("hex");
const INFO = { minZoom: 1, maxZoom: 2, bounds: [-180, -85, 180, 85] as const, metadata: {} };

describe("a tile's number", () => {
  it("is the one the format's own description gives", () => {
    expect([tileId(0, 0, 0), tileId(1, 0, 0), tileId(1, 0, 1), tileId(1, 1, 1), tileId(1, 1, 0), tileId(2, 0, 0)]).toEqual([0, 1, 2, 3, 4, 5]);
    expect(tileId(12, 3423, 1763)).toBe(19078479);
    expect(tileOf(19078479)).toEqual([12, 3423, 1763]);
  });

  it("goes there and back, also at the deepest zoom's corners", () => {
    for (const z of [3, 9, 15]) for (const x of [0, 1, 2 ** z - 1]) for (const y of [0, 2, 2 ** z - 1]) expect(tileOf(tileId(z, x, y))).toEqual([z, x, y]);
  });

  it("puts all tiles inside another in one row", () => {
    const [from, to] = idsUnder(12, [10, 233, 403]);
    const ids = Array.from({ length: 16 }, (_, i) => tileId(12, 233 * 4 + (i % 4), 403 * 4 + (i >> 2))).sort((a, b) => a - b);
    expect(ids).toEqual(Array.from({ length: 16 }, (_, i) => from + i));
    expect(to - from).toBe(16);
  });
});

describe("a file of tiles", () => {
  const tile = (n: number) => new Uint8Array(20).fill(n);

  it("gives every tile back, and keeps equal ones one time", () => {
    const tiles = [1, 2, 3, 7, 8, 20].map((id) => ({ id, data: tile(id === 3 || id === 8 ? 2 : id) }));
    const file = writeFile(tiles, INFO, gzipSync, same);
    const h = readHeader(file);
    const entries = readEntries(gunzipSync(file.subarray(HEADER_BYTES, HEADER_BYTES + h.rootLength)));
    for (const t of tiles) {
      const e = findEntry(entries, t.id)!;
      expect([...file.subarray(h.dataOffset + e.offset, h.dataOffset + e.offset + e.length)]).toEqual([...t.data]);
    }
    expect(h.dataLength).toBe(4 * 20);
    expect(entries).toHaveLength(5); // 2 and 3 are one entry
    for (const id of [0, 4, 9, 19, 21]) expect(findEntry(entries, id)).toBeNull();
  });

  it("refuses tiles out of order, more than its first bytes can list, and what isn't such a file", () => {
    expect(() => writeFile([{ id: 2, data: tile(1) }, { id: 1, data: tile(2) }], INFO, gzipSync, same)).toThrow("order");
    let n = 1;
    const many = Array.from({ length: 9000 }, (_, i) => ({ id: i * 3, data: new Uint8Array(4 + ((n = (n * 16807) % 2147483647) % 5000)).fill(i) }));
    expect(() => writeFile(many, INFO, gzipSync, (b) => `${b.length}-${b[0]}-${Math.random()}`)).toThrow("too many");
    expect(() => readHeader(new Uint8Array(200))).toThrow("PMTiles");
  });

  it("has room for a whole square of streets in its first bytes, however different the tiles are", () => {
    let n = 7;
    const entries: Entry[] = [];
    for (let i = 0, offset = 0; i < 1364; i++) {
      const length = (n = (n * 16807) % 2147483647) % 60_000;
      entries.push({ id: 1_398_101 + i * 40, offset, length, run: 1 });
      offset += length;
    }
    expect(HEADER_BYTES + gzipSync(writeEntries(entries)).length).toBeLessThan(START_BYTES);
    expect(readEntries(writeEntries(entries))).toEqual(entries);
  });
});
