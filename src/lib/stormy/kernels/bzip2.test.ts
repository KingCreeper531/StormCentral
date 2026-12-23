import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bunzip2 } from "@/lib/pro/nexrad/bzip2";
import { bzip2 as pack, plainBunzip2 } from "@/lib/pro/nexrad/testing";
import { useEngine as runOn } from "../runtime";

const read = (name: string) => new Uint8Array(readFileSync(join(process.cwd(), "src/lib/pro/nexrad/__fixtures__", name)));

/** The records of a Level II file. */
function records(file: Uint8Array) {
  const dv = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const out: Uint8Array[] = [];
  for (let at = 24; at + 4 < file.length; ) {
    const size = Math.abs(dv.getInt32(at));
    if (at + 4 + size > file.length) break;
    out.push(file.subarray(at + 4, at + 4 + size));
    at += 4 + size;
  }
  return out;
}

/** What comes out, as text: a sum over the bytes and their number, or the error. */
function said(unpack: (data: Uint8Array) => Uint8Array, data: Uint8Array) {
  try {
    return Buffer.from(unpack(data)).toString("latin1");
  } catch (e) {
    return `error: ${(e as Error).message}`;
  }
}

/** `file` with the `count` bits from bit `at` on set to `value`. */
function withBits(file: Uint8Array, at: number, count: number, value: number) {
  const out = file.slice();
  for (let i = 0; i < count; i++) {
    const bit = 0x80 >> ((at + i) & 7);
    if ((value >> (count - 1 - i)) & 1) out[(at + i) >> 3]! |= bit;
    else out[(at + i) >> 3]! &= ~bit;
  }
  return out;
}

let seed = 0;
const random = (n: number) => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;

const letters = (n: number, of: number) => Uint8Array.from({ length: n }, () => random(of));
/** Two blocks, packed once: sorting them takes a second or two. */
const long = letters(120_000, 3);
const twoBlocks = pack(long, { level: 1 });

describe.each(["wasm", "js"] as const)("the bzip2 unpacker, %s", (engine) => {
  beforeEach(() => void (seed = 11));
  afterEach(() => runOn());
  /** True when both ways give the same bytes or the same error. */
  const same = (data: Uint8Array) => {
    runOn(engine);
    const [got, want] = [said(bunzip2, data), said(plainBunzip2, data)];
    if (got !== want) throw new Error(`${got.length} bytes, ${got.slice(0, 80)}\ninstead of ${want.length}, ${want.slice(0, 80)}`);
    return want;
  };

  it("gives the same bytes for real radar files", () => {
    const real = records(read("KTLX_cut1_V06"));
    expect(real.length).toBeGreaterThan(3);
    for (const r of real) expect(same(r)).not.toMatch(/^error/);
    expect(same(read("two-streams.bz2"))).not.toMatch(/^error/);
    for (const name of ["TLX_N0C_2026_10_19_15_52_10", "TLX_N1G_2026_10_19_15_52_10", "TLX_N0H_2026_10_19_15_58_54"]) {
      const file = Buffer.from(read(name));
      expect(same(new Uint8Array(file.subarray(file.indexOf("BZh"))))).not.toMatch(/^error/);
    }
  });

  it("unpacks what a packer can make", () => {
    const plain: Uint8Array[] = [
      new Uint8Array(0),
      Uint8Array.of(7),
      Uint8Array.of(7, 7),
      ...[3, 4, 5, 127, 128, 129, 258, 259, 260, 263, 264, 5000].map((n) => new Uint8Array(n).fill(200)),
      // The same few bytes over and over: the walk goes around a short circle many times.
      ...[2, 3, 64, 100].map((n) => Uint8Array.from({ length: n * 60 }, (_, i) => (i % n) * 2)),
      Uint8Array.from({ length: 1024 }, (_, i) => i),
      letters(6000, 2),
      letters(6000, 256),
      letters(3000, 5).map((x, i) => (i % 700 < 400 ? 9 : x)),
    ];
    for (const data of plain)
      for (const options of [{}, { groups: 6 }, { groups: 5, odd: true, level: 1 }]) {
        const packed = pack(data, options);
        expect(same(packed)).toBe(Buffer.from(data).toString("latin1"));
      }
    // More than one block, more than one stream, and padding behind them.
    const small = pack(plain[9]!);
    expect(same(twoBlocks)).toBe(Buffer.from(long).toString("latin1"));
    expect(same(Uint8Array.from([...small, ...small, 0, 0]))).toHaveLength(2 * plain[9]!.length);
    expect(same(Uint8Array.from([...small, 0x42, 0]))).toBe("error: bzip2: missing stream header");
  }, 20_000);

  it("finds room for an output of any size", () => {
    const zeros = new Uint8Array(6_000_000);
    zeros[5_999_999] = 1;
    runOn(engine);
    const packed = pack(zeros);
    expect(packed.length).toBeLessThan(2000);
    expect(Buffer.compare(bunzip2(packed), zeros)).toBe(0);
    expect(Buffer.compare(bunzip2(packed, 1e12), zeros)).toBe(0);
  }, 20_000);

  it("says the same about damaged files", () => {
    const text = Uint8Array.from({ length: 900 }, (_, i) => (i % 90 < 30 ? 5 : random(20)));
    const files = [pack(text, { level: 1 }), pack(text, { level: 1, groups: 6, odd: true }), pack(Uint8Array.from({ length: 300 }, (_, i) => i % 6), { level: 1 })];
    const errors = new Set<string>();
    const note = (data: Uint8Array) => {
      const s = same(data);
      if (s.startsWith("error")) errors.add(s.slice(14));
    };
    for (const file of files) {
      for (let n = 0; n < file.length; n += 1 + random(8)) note(file.subarray(0, n));
      for (let k = 0; k < 250; k++) {
        const bad = file.slice();
        // Mostly near the front, where the tables are.
        const at = random(random(2) ? Math.min(bad.length, 120) : bad.length);
        if (random(2)) bad[at]! ^= 1 << random(8);
        else for (let i = 0; i < 1 + random(6); i++) bad[(at + i) % bad.length] = random(256);
        note(bad);
      }
      for (let k = 0; k < 40; k++) note(Uint8Array.from({ length: 300 }, (_, i) => (i < 10 ? file[i]! : random(256))));
      // Behind the stream's and the block's header (112 bits): not random, the origin, which bytes are used, the groups.
      const groups = 112 + 1 + 24 + 16 + 16 * (file === files[2] ? 1 : 2);
      note(withBits(file, 112, 1, 1));
      note(withBits(file, 113, 24, 0xffffff));
      note(withBits(file, 137, 16, 0));
      for (const n of [0, 1, 7]) note(withBits(file, groups, 3, n));
      note(withBits(file, groups + 3, 15, 0));
      note(withBits(file, groups + 3, 15, 1));
      note(withBits(file, groups + 18, 7, 127));
    }
    const all = ["unexpected end of data", "missing stream header", "bad block size", "bad block signature", "randomised blocks are not supported", "empty symbol map", "bad group count", "no selectors", "bad selector", "bad code length", "bad Huffman code", "ran out of selectors", "bad origin pointer", "block CRC mismatch (corrupted data)"];
    expect(all.filter((e) => !errors.has(e))).toEqual([]);
  }, 20_000);

  it("stops at runs and blocks that are too long", () => {
    // A block that fills its 100,000 bytes, called level 1 instead of 9.
    const big = pack(Uint8Array.from({ length: 130_000 }, (_, i) => (i * i) >> 7));
    big[3] = 0x31;
    expect(same(big)).toBe("error: bzip2: block overflow");
  });
});
