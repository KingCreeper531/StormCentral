import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { crc32, gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { encodeSquare, type SquareInput } from "./encode";
import { checksum, decodeSquare, KINDS, MOST, squareName } from "./format";
import { COUNTED, SQUARES } from "./squares";

const HERE = import.meta.dirname;
const FILES = path.resolve(HERE, "../../../public/places");

const sample = JSON.parse(readFileSync(path.join(HERE, "__fixtures__/sample.json"), "utf8")) as SquareInput;

describe("a square's file", () => {
  it("comes out as it went in", () => {
    const { bytes, sum } = encodeSquare(sample);
    const square = decodeSquare(bytes, sample.lat, sample.lon, sum)!;
    expect(square.people.reduce((a, b) => a + b)).toBe(sample.people!.reduce((n, p) => n + p.people, 0));
    expect(square.places.map(({ kind, name, lat, lon }) => ({ kind, name, lat, lon }))).toEqual(
      expect.arrayContaining(sample.places!.map((p) => ({ ...p, name: p.name || null }))),
    );
    expect(square.places).toHaveLength(sample.places!.length);
    expect(new Set(square.places.map((p) => p.id)).size).toBe(sample.places!.length);
  });

  it("is written the same by scripts/build-places.py", () => {
    // After a change to the format: python3 scripts/build-places.py --sample
    const written = gunzipSync(readFileSync(path.join(HERE, "__fixtures__/sample.bin")));
    expect(Buffer.from(encodeSquare(sample).bytes).equals(written)).toBe(true);
  });

  it("may have nobody or nothing in it", () => {
    const { bytes, sum } = encodeSquare({ lat: -15, lon: 179 });
    expect(decodeSquare(bytes, -15, 179, sum)).toMatchObject({ lat: -15, lon: 179, places: [], people: new Uint32Array() });
  });

  it("has gzip's checksum", () => {
    const { bytes, sum } = encodeSquare(sample);
    expect(sum).toBe(crc32(bytes).toString(16).padStart(8, "0"));
    expect(checksum(new Uint8Array())).toBe("00000000");
  });

  it("isn't read when anything about it is off", () => {
    const { bytes, sum } = encodeSquare(sample);
    const { lat, lon } = sample;
    expect(decodeSquare(bytes, lat, lon + 1, sum)).toBeNull();
    expect(decodeSquare(bytes, lat + 1, lon, sum)).toBeNull();
    expect(decodeSquare(bytes, lat, lon, "12345678")).toBeNull();
    for (let i = 0; i < bytes.length; i++) {
      expect(decodeSquare(bytes.subarray(0, i), lat, lon, sum)).toBeNull();
      const damaged = bytes.slice();
      damaged[i]! ^= 1 << i % 8;
      expect(decodeSquare(damaged, lat, lon, sum)).toBeNull();
    }
  });

  it("never throws or runs on, even with a checksum that fits the damage", () => {
    const { bytes } = encodeSquare(sample);
    const { lat, lon } = sample;
    const read = (b: Uint8Array) => decodeSquare(b, lat, lon, checksum(b));
    for (let i = 0; i < bytes.length; i++) {
      expect(read(bytes.subarray(0, i))).toBeNull();
      for (const byte of [0, 127, 128, 255]) {
        const damaged = bytes.slice();
        damaged[i] = byte;
        const square = read(damaged);
        // What still reads is a square, with everything inside it.
        for (const p of square?.places ?? []) expect(p.lat >= lat && p.lat < lat + 1 && p.lon >= lon && p.lon < lon + 1 && KINDS.includes(p.kind)).toBe(true);
        if (square) expect([...square.col, ...square.row].every((n) => n >= 0 && n < 3200) && [...square.people].every((n) => n > 0 && n <= MOST.people)).toBe(true);
      }
    }
    expect(read(new Uint8Array([...bytes, 0]))).toBeNull();
    const newer = bytes.slice();
    newer[2]!++;
    expect(read(newer)).toBeNull();
    expect(read(new Uint8Array(MOST.bytes + 1))).toBeNull();
  });
});

describe("public/places", () => {
  it("has exactly the files on the list, each whole and in its place", () => {
    const there = existsSync(FILES) ? readdirSync(FILES) : [];
    expect(there.sort()).toEqual(
      Object.entries(SQUARES)
        .map(([name, sum]) => `${name}.${sum}.bin`)
        .sort(),
    );
    let people = 0;
    for (const [name, sum] of Object.entries(SQUARES)) {
      const [lat, lon] = name.split("_").map(Number) as [number, number];
      expect(squareName(lat, lon)).toBe(name);
      const square = decodeSquare(gunzipSync(readFileSync(path.join(FILES, `${name}.${sum}.bin`))), lat, lon, sum);
      expect(square, name).not.toBeNull();
      if (!COUNTED.some(([w, s, e, n]) => lon >= w && lon < e && lat >= s && lat < n)) expect(square!.people, name).toHaveLength(0);
      for (const n of square!.people) people += n;
    }
    // The published count of 2020: the 50 states and D.C., and Puerto Rico.
    if (there.length) expect(people).toBe(331_449_281 + 3_285_874);
  });
});
