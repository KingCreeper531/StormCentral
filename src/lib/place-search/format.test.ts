import { describe, expect, it } from "vitest";
import { CELLS, pack, readList } from "./format";

const utf8 = new TextEncoder();
const text = new TextDecoder();

/** 1,000 places with a word each, "ab 0" and so on, in the order of the words. */
const names = Array.from({ length: 1000 }, (_, i) => `ab ${i}`).sort();
function file() {
  const keys = names.map((n) => utf8.encode(n));
  const share = keys.map((k, i) => {
    let s = 0;
    while (i && s < k.length && keys[i - 1]![s] === k[s]) s++;
    return s;
  });
  const cellCount = new Uint16Array(CELLS);
  cellCount[5] = names.length;
  return pack(
    { sources: {}, regions: [], counties: [], countries: {} },
    {
      cellCount,
      lat: Uint16Array.from(names, (_, i) => i * 65),
      lon: new Uint16Array(1000),
      weight: new Uint8Array(1000),
      kind: new Uint8Array(1000),
      region: new Uint16Array(1000),
      county: new Uint16Array(1000),
      nameLen: Uint8Array.from(keys, (k) => k.length),
      names: Uint8Array.from(keys.flatMap((k) => [...k])),
      wordShare: Uint8Array.from(share),
      wordRest: Uint8Array.from(keys, (k, i) => k.length - share[i]!),
      text: Uint8Array.from(keys.flatMap((k, i) => [...k.subarray(share[i])])),
      wordPlace: Uint32Array.from(names, (_, i) => i * 70_000),
      wordHow: new Uint8Array(1000),
      zipStep: Uint16Array.from([501, 43_000, 9]),
      zipLat: new Uint16Array(3),
      zipLon: new Uint16Array(3),
      zipCell: new Uint16Array(3),
      zipRegion: new Uint16Array(3),
      zipName: Uint32Array.from([1, 2, 3]),
    },
  );
}

describe("the list, read where it lies", () => {
  it("gives every number and name back", async () => {
    const list = await readList(file());
    expect(names.map((_, i) => list.name(i))).toEqual(names);
    expect(names.map((_, i) => list.lat(i))).toEqual(names.map((_, i) => i * 65));
    expect(names.map((_, i) => list.wordPlace(i))).toEqual(names.map((_, i) => i * 70_000));
    expect([...list.zip]).toEqual([501, 43_501, 43_510]);
    expect([list.cells[5], list.cells[6]]).toEqual([0, 1000]);
  });

  it("reads the words from anywhere, and on after passing some over", async () => {
    const list = await readList(file());
    const reader = list.reader();
    const word = () => text.decode(reader.word.subarray(0, reader.length));
    for (const i of [0, 1, 63, 64, 65, 500, 999]) {
      reader.open(i);
      expect(word()).toBe(names[i]);
    }
    const from = names.indexOf("ab 12");
    reader.open(from);
    // All that begin with "ab 12".
    const next = reader.skip(5, names.length);
    expect(names[next]).toBe("ab 13");
    reader.next();
    expect(word()).toBe("ab 13");
  });

  it("doesn't take a file that is cut short", async () => {
    await expect(readList(file().slice(0, -1))).rejects.toThrow("cut short");
  });
});
