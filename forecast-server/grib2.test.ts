import { describe, expect, it } from "vitest";
import { MISSING, readGrib2 } from "./grib2";

/** Whole numbers of any width, one after the other. */
class Bits {
  private bits: number[] = [];
  put(value: number, width: number) {
    for (let i = width - 1; i >= 0; i--) this.bits.push(Math.floor(value / 2 ** i) % 2);
    return this;
  }
  /** Filled up to a whole byte. */
  bytes(): number[] {
    while (this.bits.length % 8) this.bits.push(0);
    return Array.from({ length: this.bits.length / 8 }, (_, i) => this.bits.slice(i * 8, i * 8 + 8).reduce((n, b) => n * 2 + b, 0));
  }
}

const be = (v: number, n: number) => Array.from({ length: n }, (_, i) => Math.floor(v / 256 ** (n - 1 - i)) % 256);
const signed = (v: number, n: number) => be(v < 0 ? 2 ** (n * 8 - 1) - v : v, n);
const section = (id: number, body: number[]) => [...be(body.length + 5, 4), id, ...body];

/** A Lambert field with complex packing, second-order differences and missing values, in groups of `size` points. */
function field(values: (number | null)[], nx: number, scan: number, size = 5): Uint8Array {
  const has = values.filter((v): v is number => v != null);
  const second = has.map((v, i) => (i < 2 ? 0 : v - 2 * has[i - 1]! + has[i - 2]!));
  const least = Math.min(...second.slice(2));
  let n = 0;
  const rest = values.map((v) => (v == null ? null : n < 2 ? (n++, 0) : second[n++]! - least));
  const groups = Array.from({ length: Math.ceil(rest.length / size) }, (_, g) => rest.slice(g * size, (g + 1) * size));
  const refs = groups.map((g) => (g.every((v) => v == null) ? 255 : Math.min(...g.filter((v) => v != null))));
  // One more value than the largest: all ones means missing.
  const widths = groups.map((g, k) => (g.every((v) => v === g[0]) ? 0 : Math.ceil(Math.log2(Math.max(...g.map((v) => (v ?? 0) - refs[k]!)) + 2))));
  const put = (all: number[], width: number) => all.reduce((b, v) => b.put(v, width), new Bits()).bytes();
  const data = new Bits();
  groups.forEach((g, k) => widths[k] && g.forEach((v) => data.put(v == null ? 2 ** widths[k]! - 1 : v - refs[k]!, widths[k]!)));
  const s3 = new Array<number>(76).fill(0);
  s3.splice(1, 4, ...be(values.length, 4));
  s3.splice(7, 2, ...be(30, 2));
  s3.splice(25, 4, ...be(nx, 4));
  s3.splice(29, 4, ...be(values.length / nx, 4));
  s3[59] = scan;
  const s5 = [...be(values.length, 4), ...be(3, 2), 0, 0, 0, 0, ...signed(0, 2), ...signed(1, 2), 8, 0, 1, 1, ...be(0, 4), ...be(0, 4), ...be(groups.length, 4), 0, 4, ...be(size, 4), 1, ...be(groups.at(-1)!.length, 4), 0, 2, 2];
  const s7 = [...signed(has[0]!, 2), ...signed(has[1]!, 2), ...signed(least, 2), ...put(refs, 8), ...put(widths, 4), ...data.bytes()];
  const body = [...section(1, new Array<number>(16).fill(0)), ...section(3, s3), ...section(4, new Array<number>(29).fill(0)), ...section(5, s5), ...section(6, [255]), ...section(7, s7), 55, 55, 55, 55];
  return Uint8Array.from([71, 82, 73, 66, 0, 0, 0, 2, ...be(body.length + 16, 8), ...body]);
}

const wave = Array.from({ length: 48 }, (_, i) => Math.round(200 + 40 * Math.sin(i / 3)));

describe("the Blend's packing", () => {
  it("gives every point back", () => {
    const { nx, ny, numbers, scale } = readGrib2(field(wave, 8, 0x40));
    expect([nx, ny, scale]).toEqual([8, 6, 0.1]);
    expect([...numbers]).toEqual(wave);
  });
  it("refuses a file without its end", () => {
    const b = field(wave, 8, 0x40);
    expect(() => readGrib2(b.slice(0, -1))).toThrow("cut short");
    b.fill(0, b.length - 4);
    expect(() => readGrib2(b)).toThrow("no end");
  });
  it("turns round the rows sent from east to west", () => {
    const { numbers } = readGrib2(field(wave, 8, 0x50));
    expect([...numbers.subarray(0, 8)]).toEqual(wave.slice(0, 8));
    expect([...numbers.subarray(8, 16)]).toEqual(wave.slice(8, 16).reverse());
  });
  it("keeps points without a value apart, alone and in whole groups", () => {
    const some = wave.map((v, i) => (i === 7 || (i >= 20 && i < 30) ? null : v));
    expect([...readGrib2(field(some, 8, 0x40)).numbers]).toEqual(some.map((v) => v ?? MISSING));
  });
  it("uses the array it's given", () => {
    const into = new Int32Array(48);
    expect(readGrib2(field(wave, 8, 0x40), into).numbers).toBe(into);
  });
  it("refuses what it doesn't know", () => {
    expect(() => readGrib2(field(wave, 8, 0xc0))).toThrow("order");
    expect(() => readGrib2(field(wave, 8, 0x40).subarray(0, 150))).toThrow("cut short");
    expect(() => readGrib2(new TextEncoder().encode("<html>not a weather file at all</html>"))).toThrow("Not GRIB2");
  });
});
