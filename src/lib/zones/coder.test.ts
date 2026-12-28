import { describe, expect, it } from "vitest";
import { packer, unpacker } from "./coder";

/** Always the same numbers, so a failure can be looked at. */
function dice(seed: number) {
  let s = seed;
  return () => (s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
}

describe("numbers in few bits", () => {
  it("come back, of every size and kind", () => {
    for (let seed = 1; seed < 60; seed++) {
      const roll = dice(seed);
      const largest = 2 ** (1 + Math.floor(roll() * 28));
      const all = Array.from({ length: 1 + Math.floor(roll() * 3000) }, () => ({ kind: Math.floor(roll() * 5), signed: roll() < 0.5, n: Math.floor(roll() ** 4 * largest) * (roll() < 0.5 ? 1 : -1) }));
      const w = packer();
      for (const { kind, signed, n } of all) {
        if (signed) w.step(n, kind);
        else w.count(Math.abs(n), kind);
      }
      const r = unpacker(Uint8Array.from(w.bytes()));
      expect(all.map(({ kind, signed }) => (signed ? r.step(kind) : r.count(kind)))).toEqual(all.map(({ signed, n }) => (signed ? n + 0 : Math.abs(n))));
    }
  });

  it("come back after long rows of the same, and where a sum carries over many bytes", () => {
    for (const row of [Array(50_000).fill(0), Array(5_000).fill(2 ** 30), [...Array(9_000).fill(1), 2 ** 29, ...Array(9_000).fill(0)]] as number[][]) {
      const w = packer();
      for (const n of row) w.count(n);
      const bytes = Uint8Array.from(w.bytes());
      const r = unpacker(bytes);
      expect(row.every((n) => r.count() === n)).toBe(true);
    }
  });

  it("fail when there aren't enough bytes", () => {
    expect(() => unpacker(new Uint8Array(3))).toThrow();
    const w = packer();
    for (let i = 0; i < 500; i++) w.step(i * 7919);
    const r = unpacker(Uint8Array.from(w.bytes().slice(0, 200)));
    expect(() => Array.from({ length: 500 }, () => r.step())).toThrow();
  });
});
