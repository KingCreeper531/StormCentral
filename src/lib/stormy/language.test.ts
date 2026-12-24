import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { compile } from "./compiler/compile";
import { wrap } from "./compiler/wrap";
import { agree } from "./testing";

/** What the compiler says about a program that isn't right. */
function complaint(source: string): string {
  try {
    compile(source);
  } catch (e) {
    return (e as Error).message;
  }
  return "";
}
/** The same for the inside of a function. */
const inside = (body: string, inputs = "a: [f32], v: f64 mps, m: f64 kt?, i: i32, u: u32, q: f64") => complaint(`export fn f(${inputs}) {\n${body}\n}`);
/** One value from both engines, of whole numbers or of decimals. */
const work = (inputs: string) => (type: string, body: string, ...args: number[]) => agree(`export fn f(${args.map((_, i) => `x${i}: ${inputs}`).join(", ")}) -> ${type} {\n${body}\n}`, (p) => p.f!(...args));
const value = work("i32");
const decimal = work("f64");

describe("numbers", () => {
  it("wraps whole numbers around like the computer does", () => {
    expect(value("i32", "return x0 + 1", 2147483647)).toBe(-2147483648);
    expect(value("i32", "return x0 * x1", 123456789, 987654321)).toBe(Math.imul(123456789, 987654321));
    expect(value("i32", "return abs(x0)", -2147483648)).toBe(-2147483648);
    expect(value("i32", "return x0 // x1", -2147483648, -1)).toBe(-2147483648);
    expect(value("i32", "return x0 % x1", -2147483648, -1)).toBe(0);
  });
  it("divides the way it's written", () => {
    expect(value("f64", "return x0 / x1", 7, 2)).toBe(3.5);
    expect(value("i32", "return x0 // x1", -7, 2)).toBe(-3);
    expect(value("i32", "return x0 % x1", -7, 3)).toBe(-1);
    expect(decimal("f64", "return x0 % x1", -7.5, 2.25)).toBe(-7.5 % 2.25);
    expect(() => value("i32", "return x0 // x1", 1, 0)).toThrow("divided by zero");
  });
  it("rounds like JavaScript, zero's sign included", () => {
    for (const x of [-0, -0.2, -0.5, -0.50001, 0.49999999999999994, 0.5, 1.5, 2.5, -2.5, 1e300, NaN, -Infinity, 4503599627370495.5, 4503599627370497.5]) {
      expect(decimal("f64", "return round(x0)", x)).toBe(Math.round(x));
      expect(decimal("f64", "return floor(x0)", x)).toBe(Math.floor(x));
    }
    expect([0.5, 1.5, 2.5, -0.5, -1.5].map((x) => decimal("f64", "return nearest(x0)", x))).toEqual([0, 2, 2, -0, -2]);
  });
  it("keeps -0 and what isn't a number", () => {
    expect(decimal("f64", "return min(x0, 0.0)", -0)).toBe(-0);
    expect(decimal("f64", "return max(x0, 1.0)", NaN)).toBe(NaN);
    expect(decimal("f64", "return -(x0 + 0.0)", -0)).toBe(-0);
    expect(decimal("f64", "return x0 * 0.0", -1.5)).toBe(-0);
  });
  it("turns decimals into whole numbers without surprises", () => {
    expect([1e10, -1e10, NaN, -1.9, 3.99].map((x) => decimal("i32", "return i32(x0)", x))).toEqual([2147483647, -2147483648, 0, -1, 3]);
    expect([-1.5, 5e9, 3e9 + 0.5].map((x) => decimal("u32", "return u32(x0)", x))).toEqual([0, 4294967295, 3000000000]);
    expect([-3.5, 0.5, 1.5, 254.5, 255.5, 1e9, NaN].map((x) => decimal("i32", "return pixel(x0)", x))).toEqual(Array.from(Uint8ClampedArray.of(-3.5, 0.5, 1.5, 254.5, 255.5, 1e9, NaN)));
    expect(value("i32", "return u8(x0)", 300)).toBe(44);
    expect(value("i32", "return i8(x0)", 200)).toBe(-56);
    expect(value("i32", "return i16(x0)", 40000)).toBe(-25536);
  });
  it("don't take a written number that's too big for them", () => {
    for (const body of ["return i < 4000000000", "let x: i32 = 3000000000\n  return x > 0", "let x: i32 = 0xffffffff\n  return min(x, 5) > 0", "return i & 0x80000000 != 0", "for k in 0..3000000000 { if k == i { return true } }\n  return false", "for k in 0..9 by 3000000000 { if k == i { return true } }\n  return false"])
      expect(complaint(`export fn f(i: i32) -> bool {\n  ${body}\n}`)).toContain("too big for an i32");
    // Decimals and u32s have room, and `i32(...)` takes the bits.
    expect(value("bool", "return x0 / 1 < 4000000000", 5)).toBe(true);
    expect(value("i32", "return i32(0xffffffff)", 0)).toBe(-1);
    expect(value("i32", "return max(x0, -2147483648)", -2147483648)).toBe(-2147483648);
    expect(agree("export fn f(u: u32) -> bool { return u < 4000000000 }", (p) => p.f!(3999999999))).toBe(true);
  });
  it("divides by numbers close to a power of two like any other", () => {
    for (const by of [1024.0000000000002, 0.12500000000000003, 7.999999999999999, 1024, 0.125]) for (const x of [1, 3, 5, 7, 11, 13, 1e5]) expect(decimal("f64", `return x0 / ${by}`, x)).toBe(x / by);
  });
  it("does 32-bit decimals when asked", () => {
    expect(decimal("f64", "return f32(x0) * f32(x1)", 0.1, 0.7)).toBe(Math.fround(Math.fround(0.1) * Math.fround(0.7)));
    expect(decimal("u32", "return f32bits(f32(x0))", -1.5)).toBe(0xbfc00000);
    expect(decimal("f64", "return f32from(0x41200000)", 1.5)).toBe(10);
  });
  it("binds bits tighter than comparisons", () => {
    expect(value("bool", "return x0 & 4 == 4", 6)).toBe(true);
    expect(value("i32", "return ~x0 & 0xff", 1)).toBe(254);
    expect(value("i32", "return clz(x0)", 1)).toBe(31);
    expect(value("u32", "return u32(x0) >> 28", -1)).toBe(15);
    expect(value("i32", "return x0 >> 28", -1)).toBe(-1);
  });
});

describe("units", () => {
  it("converts and cancels", () => {
    expect(agree("export fn f(v: f64 mps) -> f64 kt { return v to kt }", (p) => p.f!(10))).toBeCloseTo(19.43844, 9);
    expect(agree("export fn f(d: f64 km, t: f64 min) -> f64 { return ((d / t) to km/h) as number }", (p) => p.f!(10, 20))).toBeCloseTo(30, 9);
    expect(agree("export fn f(a: f64 deg) -> f64 { return sin(a to rad) }", (p) => p.f!(30))).toBe(Math.sin((30 * Math.PI) / 180));
    expect(agree("unit gate = 250 m\nexport fn f(g: f64 gate) -> f64 km { return g to km }", (p) => p.f!(8))).toBe(2);
    expect(agree("export fn f(a: f64 m, b: f64 m) -> f64 m { return sqrt(a * a + b * b) }", (p) => p.f!(3, 4))).toBe(5);
  });
  it("converts without a rounding of its own where it can", () => {
    const f = agree("export fn f(x: f64 m, w: f64 mps/km) -> (f64, f64, f64) { return x to km as number, w to 1/s as number, x to km to m as number }", (p) => [0.3, 7, 123.456].map((x) => p.f!(x, x)));
    expect(f).toEqual([0.3, 7, 123.456].map((x) => [x / 1000, x / 1000, (x / 1000) * 1000]));
  });
  it("doesn't mix them", () => {
    expect(inside("let x = v + 5 kt")).toContain("adds kt to mps");
    expect(inside("let x = v + q")).toContain("A plain number has no unit");
    expect(inside("let x = v < 3 km")).toContain("One is a speed, the other a length");
    expect(inside("let x = sin(30 deg)")).toContain("to rad");
    expect(inside("let x = v to km")).toContain("can't be turned into");
    expect(inside("let x = v > 0")).toBe("");
  });
});

describe("missing values", () => {
  it("have to be settled before they're used", () => {
    expect(inside("let x = m + 1 kt")).toContain("can be missing");
    expect(inside("let x = (m else 0 kt) + 1 kt")).toBe("");
    expect(inside("let x = (m else return) + 1 kt")).toContain("Give it a line of its own: `let x = ... else return`");
    expect(inside("let x = v else 0 mps")).toContain("never missing");
    expect(inside("let x = m is missing\nlet y = v is missing")).toContain("never missing");
  });
  it("work out", () => {
    const f = "export fn f(x: f64?, i: i32?) -> (f64, i32, f64?) {\n var n = 0\n if let y = x { n += 1 } else { n += 10 }\n if i is not missing { n += 100 }\n let z = i else return -1.0, n, missing\n return x else 5.0, n + z, x\n}";
    expect(agree(f, (p) => [p.f!(2.5, 3), p.f!(NaN, 3), p.f!(NaN, -1)])).toEqual([[2.5, 104, 2.5], [5, 113, NaN], [-1, 10, NaN]]);
  });
  it("pass through a gap between radials", () => {
    const f = "export fn f(v: sweep[f32 mps?], r: i32, g: i32) -> f64 mps? { return v[v.next[r], g] }";
    const v = { data: Float32Array.of(1, 2, 3, 4), radials: 2, gates: 2, next: Int32Array.of(1, -1), prev: Int32Array.of(-1, 0) };
    expect(agree(f, (p) => [p.f!(v, 0, 1), p.f!(v, 1, 1)])).toEqual([4, NaN]);
    expect(() => agree(f, (p) => p.f!(v, 0, 2))).toThrow("outside the array");
    const row = "export fn f(v: sweep[f32], r: i32) -> f64 {\n let here = v[r]\n let next = v[v.next[r]] else here\n return next[0]\n}";
    expect(agree(row, (p) => [p.f!(v, 0), p.f!(v, 1)])).toEqual([3, 3]);
    const skip = "export fn f(v: sweep[f32]) -> f64 {\n var s = 0.0\n for r in 0..v.radials {\n let next = v[v.next[r]] else skip\n s += next[1]\n }\n return s\n}";
    expect(agree(skip, (p) => p.f!(v))).toBe(4);
  });
  it("are kept in new arrays", () => {
    expect(agree("export fn f() -> (i32, i32) {\n let a = new f32?[5]\n let b = new i32?[3]\n var n = 0\n for i in 0..5 { if a[i] is missing { n += 1 } }\n return n, b[2] else 7\n}", (p) => p.f!())).toEqual([5, 7]);
  });
});

describe("arrays", () => {
  it("are never read or written outside", () => {
    const read = "export fn f(a: [f32], i: i32) -> f64 { return a[i] }";
    expect(agree(read, (p) => p.f!(Float32Array.of(1, 2.5), 1))).toBe(2.5);
    for (const i of [2, -1, 2147483647, -2147483648]) expect(() => agree(read, (p) => p.f!(Float32Array.of(1, 2.5), i))).toThrow("line 1: outside the array");
    const loop = "export fn f(a: [f32], n: i32) -> f64 {\n sum s\n each i in 0..n { s += a[i] }\n return s\n}";
    expect(() => agree(loop, (p) => p.f!(new Float32Array(9), 10))).toThrow("line 3: outside the array");
    expect(agree(loop, (p) => p.f!(new Float32Array(9).fill(1), -5))).toBe(0);
    const cut = "export fn f(a: [f32], lo: i32, hi: i32) -> i32 { return a[lo..hi].length }";
    expect(agree(cut, (p) => p.f!(new Float32Array(9), 2, 9))).toBe(7);
    for (const [lo, hi] of [[5, 4], [-1, 3], [0, 10]]) expect(() => agree(cut, (p) => p.f!(new Float32Array(9), lo, hi))).toThrow("outside the array");
    const rows = "export fn f(g: grid[f32], y: i32, x: i32) -> f64 { return g[y, x] }";
    expect(() => agree(rows, (p) => p.f!({ data: new Float32Array(12), rows: 3, cols: 4 }, 0, 4))).toThrow("outside the array");
  });
  it("aren't given twice to a function that writes one, a sweep's own links included", () => {
    const program = (call: string) => `fn link(v: sweep[f32], out n: [i32?]) {
  for i in 1..n.length { n[i] = v.next[i - 1] }
}
fn list(next: [i32?], out n: [i32?]) {
  for i in 1..n.length { n[i] = next[i - 1] }
}
fn row(d: [f32], out n: [i32?]) {
  for i in 0..n.length { n[i] = i32(d[0]) }
}
fn itself(out v: sweep[i32?]) {
  for i in 1..v.radials { v[i, 0] = v.next[i - 1] }
}
export fn f(d: [f32], out nx: [i32?], out pv: [i32?], out more: [i32?]) {
  let s = sweep(d, nx.length, 1, nx, pv)
  ${call}
}`;
    for (const call of ["link(s, nx)", "link(s, pv)", "list(s.next, nx)", "list(s.prev, pv)"]) expect(complaint(program(call)), call).toContain("can't get the same array twice");
    expect(complaint(program("let own = sweep(nx, nx.length, 1, nx, pv)\n  itself(own)"))).toContain("can't get the same array twice");
    // The numbers of a sweep are not its links.
    for (const call of ["link(s, more)", "list(s.prev, nx)", "row(s[1], nx)", "let own = sweep(more, nx.length, 1, nx, pv)\n  itself(own)"]) expect(complaint(program(call)), call).toBe("");
  });
  it("only change when they're marked `out`", () => {
    expect(inside("a[0] = 1.0")).toContain("only for reading");
    expect(complaint("fn g(out x: [f32], y: [f32]) { x[0] = y[0] }\nexport fn f(out a: [f32]) { g(a, a[1..2]) }")).toContain("can't get the same array twice");
    const swap = "export fn f(out a: [u8], b: [u8]) { for i in 0..a.length { a[i] = b[b.length - 1 - i] } }";
    const a = new Uint8Array(4);
    agree(swap, (p) => p.f!(a, Uint8Array.of(1, 2, 3, 4)));
    expect(Array.from(a)).toEqual([4, 3, 2, 1]);
    expect(() => agree(swap, (p) => p.f!(a, a))).toThrow("can't be the same array");
  });
  it("take only what fits", () => {
    expect(complaint("export fn f(out a: [u8], i: i32) { a[0] = i }")).toContain("may not fit in a u8");
    expect(complaint("export fn f(out a: [u8], i: i32) { a[0] = i & 255 }")).toBe("");
  });
  it("can be made, filled and copied", () => {
    const f = `export fn f(n: i32, out to: [i32]) {
  let a = new i32[n]
  fill(a, 7)
  a[1] = 3
  let b = new f32[n]
  fill(b, 2.5)
  let c = a[1..n]
  copy(to[0..n - 1], c)
  copy(a[1..n], a[0..n - 1])
  to[n - 1] = a[2] * 100 + i32(b[n - 1] * 2.0) + a.length
}`;
    expect(agree(f, (p) => { const to = new Int32Array(20); p.f!(20, to); return Array.from(to); })).toEqual([3, ...new Array(18).fill(7), 325]);
    expect(() => agree("export fn f(n: i32) -> i32 { let a = new f64[n]\n return a.length }", (p) => p.f!(-1))).toThrow("doesn't fit");
    // Each call gives its arrays back, and gets them empty.
    expect(agree("fn g(n: i32) -> f64 {\n let a = new f64[n]\n let was = a[3]\n a[3] = 5.0\n return was\n}\nexport fn f() -> f64 {\n var s = 0.0\n for i in 0..3000 { s += g(1000) }\n return s\n}", (p) => p.f!())).toBe(0);
  });
});

describe("steps", () => {
  it("loops, leaves loops and goes on", () => {
    const f = `export fn f(n: i32) -> (i32, i32, i32) {
  var a = 0
  for i in 0..n by 3 { a = a * 10 + i % 10 }
  var b = 0
  var k = n
  while k != 1 {
    b += 1
    if k % 2 == 0 {
      k = k // 2
      skip
    }
    k = 3 * k + 1
  }
  var c = 0
  loop {
    c += 1
    for j in 0..=c { if j * j > n { stop } else if j == 3 { skip } }
    if c * c >= n { stop }
  }
  return a, b, c
}`;
    expect(agree(f, (p) => p.f!(27))).toEqual([36925814 + 0, 111, 6]);
  });
  it("counts in big steps without running over", () => {
    expect(agree("export fn f() -> i32 {\n var n = 0\n for i in 0..2147483647 by 1073741823 { n += 1 }\n return n\n}", (p) => p.f!())).toBe(3);
  });
  it("doesn't count past the largest whole number", () => {
    expect(inside("for k in 0..=2147483647 { if k == i { stop } }")).toContain("2147483647 is the last one there is");
    expect(agree("export fn f(n: i32) -> i32 {\n  var c = 0\n  for k in 2147483640..=n { c += 1 }\n  return c\n}", (p) => p.f!(2147483646))).toBe(7);
    expect(() => agree("export fn f(n: i32) -> i32 {\n  var c = 0\n  for k in 2147483640..=n { c += 1 }\n  return c\n}", (p) => p.f!(2147483647))).toThrow("line 3: this size doesn't fit");
  });
  it("calls itself", () => {
    expect(agree("fn fib(n: i32) -> i32 {\n if n < 2 { return n }\n return fib(n - 1) + fib(n - 2)\n}\nexport fn f(n: i32) -> i32 { return fib(n) }", (p) => p.f!(17))).toBe(1597);
  });
  it("keeps the order when a call changes a state", () => {
    const f = "state n = 1\nfn next() -> i32 {\n n = n * 2\n return n\n}\nexport fn f(out a: [i32]) -> i32 {\n a[n] = n + next() + n\n return a[1] * 100 + n\n}";
    expect(agree(f, (p) => [p.f!(new Int32Array(9)), p.f!(new Int32Array(9))])).toEqual([1 + 2 + 2 === 5 ? 502 : 0, 4]);
  });
  it("keeps the order when a value is read before the list changes", () => {
    const list = () => Uint8Array.of(1, 2, 3, 4, 5);
    expect(agree("export fn f(out l: [u8]) -> i32 { return l[0] * 100 + tofront(l, 3) }", (p) => p.f!(list()))).toBe(104);
    const add = "fn up(out l: [i32]) -> i32 {\n  l[0] += 10\n  return 100\n}\nexport fn f(out l: [i32]) { l[0] += up(l) }";
    expect(agree(add, (p) => { const l = Int32Array.of(1, 2); p.f!(l); return Array.from(l); })).toEqual([101, 2]);
  });
  it("needs an answer on every way out", () => {
    expect(complaint("export fn f(a: i32) -> i32 { if a > 0 { return 1 } }")).toContain("without giving anything back");
    expect(complaint("export fn f(a: i32) -> i32 { loop { if a > 0 { return 1 } } }")).toBe("");
  });
  it("has one meaning for each name", () => {
    for (const made of ["state x: i32 = 0", "const x = 5", "table x[k in 4]: i32 = k"]) expect(complaint(`${made}\nfn x() -> i32 { return 3 }\nexport fn f() -> i32 { return x() }`), made).toContain("There's already a function called `x`");
  });
  it("gives up with its own words", () => {
    expect(() => agree('export fn f(n: i32) -> i32 {\n if n > 3 { fail "bzip2: unexpected end of data" }\n return n\n}', (p) => p.f!(4))).toThrow(/^Error: bzip2: unexpected end of data$/);
  });
});

describe("the jobs ahead", () => {
  it("reads bits and codes", () => {
    const f = `
table CRC[i in 256]: u32 = entry(i)
fn entry(i: i32) -> u32 {
  var c = u32(i) << 24
  for k in 0..8 { c = if c & 0x80000000 != 0 { (c << 1) ^ 0x04c11db7 } else { c << 1 } }
  return c
}
export fn crc(bytes: [u8]) -> u32 {
  var c: u32 = 0xffffffff
  for i in 0..bytes.length { c = (c << 8) ^ CRC[i32(c >> 24) ^ bytes[i]] }
  return ~c
}
state pos = 0
state acc: u32 = 0
state have = 0
fn bits(src: [u8], n: i32) -> i32 {
  while have < n {
    if pos >= src.length { fail "unexpected end" }
    acc = (acc << 8) | u32(src[pos])
    pos += 1
    have += 8
  }
  have -= n
  return i32(acc >> have) & ((1 << n) - 1)
}
export fn unpack(src: [u8], widths: [u8], out to: [i32]) {
  for i in 0..widths.length { to[i] = bits(src, widths[i]) }
}`;
    expect(agree(f, (p) => p.crc!(new TextEncoder().encode("123456789")))).toBe(0xfc891918);
    const src = Uint8Array.of(0xab, 0xcd, 0xef, 0x12, 0x34);
    expect(agree(f, (p) => { const to = new Int32Array(6); p.unpack!(src, Uint8Array.of(3, 5, 12, 1, 0, 19), to); return Array.from(to); })).toEqual([5, 11, 0xcde, 1, 0, 0x71234]);
    expect(() => agree(f, (p) => p.unpack!(src, Uint8Array.of(20, 21), new Int32Array(2)))).toThrow("unexpected end");
  });
  it("undoes a block-sorted text", () => {
    // Burrows-Wheeler, the heart of bzip2: "banana" sorts to "nnbaaa", row 3.
    const f = `export fn undo(last: [u8], start: i32, out to: [u8]) {
  let n = last.length
  let count = new i32[257]
  for i in 0..n { count[last[i] + 1] += 1 }
  for b in 0..256 { count[b + 1] += count[b] }
  let next = new u32[n]
  for i in 0..n {
    let b = last[i]
    next[count[b]] = u32(i)
    count[b] += 1
  }
  var t = next[start]
  for i in 0..n {
    to[i] = last[t]
    t = next[t]
  }
}`;
    expect(agree(f, (p) => { const to = new Uint8Array(6); p.undo!(new TextEncoder().encode("nnbaaa"), 3, to); return new TextDecoder().decode(to); })).toBe("banana");
  });
  it("compares each gate with its neighbors, gaps left alone", () => {
    const f = `export fn shear(v: sweep[f32 mps?], out to: [f32?]) {
  for r in 0..v.radials {
    let here = v[r]
    let row = to[r * v.gates..(r + 1) * v.gates]
    let after = v[v.next[r]] else skip
    let before = v[v.prev[r]] else here
    each g in 0..v.gates {
      let a = after[g] else skip
      let b = before[g] else skip
      row[g] = (a - b) as number
    }
  }
}`;
    const [radials, gates] = [5, 37];
    const data = Float32Array.from({ length: radials * gates }, (_, i) => (i % 7 === 2 ? NaN : Math.sin(i) * 30));
    const next = Int32Array.of(1, 2, -1, 4, 0);
    const prev = Int32Array.of(4, 0, 1, -1, 3);
    const want = new Float32Array(radials * gates).fill(NaN);
    for (let r = 0; r < radials; r++)
      for (let g = 0; g < gates; g++) {
        if (next[r]! < 0) continue;
        const a = data[next[r]! * gates + g]!;
        const b = data[(prev[r]! < 0 ? r : prev[r]!) * gates + g]!;
        if (!Number.isNaN(a) && !Number.isNaN(b)) want[r * gates + g] = a - b;
      }
    expect(agree(f, (p) => { const to = new Float32Array(radials * gates).fill(NaN); p.shear!({ data, radials, gates, next, prev }, to); return Array.from(to); })).toEqual(Array.from(want));
  });
  it("draws pixels from where they came", () => {
    const f = `export fn draw(from: [u8], w: i32, h: i32, u: f64, fade: f64, out to: [u8]) {
  for y in 0..h {
    each x in 0..w {
      let sx = i32(floor(x - u * y))
      if sx < 0 or sx >= w { skip }
      let a = (y * w + sx) * 4
      let b = (y * w + x) * 4
      to[b] = from[a]
      to[b + 1] = from[a + 1]
      to[b + 2] = from[a + 2]
      to[b + 3] = pixel(from[a + 3] * fade)
    }
  }
}`;
    const [w, h] = [21, 6];
    const from = Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (i * 37) % 256);
    const want = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const sx = Math.floor(x - 0.7 * y);
        if (sx < 0 || sx >= w) continue;
        for (let k = 0; k < 4; k++) want[(y * w + x) * 4 + k] = from[(y * w + sx) * 4 + k]! * (k === 3 ? 0.62 : 1);
      }
    expect(agree(f, (p) => { const to = new Uint8ClampedArray(w * h * 4); p.draw!(from, w, h, 0.7, 0.62, to); return Array.from(to); })).toEqual(Array.from(want));
  });
});

describe("each", () => {
  it("adds up in piles, the same everywhere", () => {
    const a = Float32Array.from({ length: 61 }, (_, i) => Math.sin(i) * 10 ** (i % 9));
    for (const lanes of [4, 8, 16]) {
      const piles = new Array<number>(lanes).fill(0);
      a.forEach((x, i) => (piles[i % lanes]! += x));
      let p = piles;
      while (p.length > 1) p = p.slice(0, p.length / 2).map((x, i) => x + p[i + p.length / 2]!);
      expect(agree(`export fn f(a: [f32]) -> f64 {\n sum s by ${lanes}\n each i in 0..a.length { s += a[i] }\n return s\n}`, (q) => q.f!(a))).toBe(p[0]);
    }
  });
  it("says why a loop can't run side by side", () => {
    const each = (body: string) => complaint(`export fn f(a: [f32], out o: [f32], idx: [i32]) {\n var last = 0.0\n var n = 0\n each i in 1..a.length {\n${body}\n }\n}`);
    expect(each("o[i] = a[i]")).toBe("");
    expect(each("last = a[i]")).toContain("write `last` at once");
    expect(each("last += a[i]")).toContain("Make it a sum");
    expect(each("o[0] = a[i]")).toContain("writes the same place");
    expect(each("o[idx[i]] = a[i]")).toContain("could write the same place");
    expect(each("o[i] = o[i - 1]")).toContain("another round reads");
    expect(each("o[i] = sin(a[i] as rad)")).toContain("several numbers at a time");
    expect(each("stop")).toContain("can't stop early");
    expect(each("return")).toContain("can't return");
    expect(each("n += 1\n if n > 3 { skip }")).toContain("still being gathered");
    expect(each("for k in 0..idx[i] { o[i] = a[i] }")).toContain("different number of times");
  });
  it("writes small functions out in the loop, early returns included", () => {
    const f = `fn grade(x: f64) -> f64 {
  if x < 0.0 { return -1.0 }
  if x > 10.0 { return 10.0 }
  return x * x
}
export fn f(a: [f32], out o: [f32]) { each i in 0..a.length { o[i] = grade(a[i]) } }`;
    const a = Float32Array.from({ length: 19 }, (_, i) => (i - 4) * 1.5);
    expect(agree(f, (p) => { const o = new Float32Array(19); p.f!(a, o); return Array.from(o); })).toEqual(Array.from(a, (x) => (x < 0 ? -1 : x > 10 ? 10 : Math.fround(x * x))));
  });
  it("takes rows and parts that move with the loop", () => {
    const grid = () => ({ data: Float32Array.from({ length: 34 }, (_, i) => i + 1), rows: 17, cols: 2 });
    const go = (source: string, n: number, ...given: unknown[]) => agree(source, (p) => {
      const b = new Float32Array(n);
      p.f!(...given, b);
      return Array.from(b);
    });
    const every = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => f(i));
    expect(go("export fn f(g: grid[f32], out b: [f32]) {\n  each i in 0..g.rows {\n    let row = g[i]\n    b[i] = row[1]\n  }\n}", 17, grid())).toEqual(every(17, (i) => 2 * i + 2));
    expect(go("export fn f(g: grid[f32], out b: [f32]) {\n  each i in 0..g.rows { b[i] = g[i][1] }\n}", 17, grid())).toEqual(every(17, (i) => 2 * i + 2));
    expect(go("export fn f(a: [f32], out b: [f32]) {\n  each i in 0..b.length {\n    let p = a[i..i + 3]\n    b[i] = p[2]\n  }\n}", 13, grid().data)).toEqual(every(13, (i) => i + 3));
    const at = Int32Array.of(2, 0, 1, 16, 0, 7, 9, 9, 3);
    expect(go("export fn f(g: grid[f32], at: [i32], out b: [f32]) {\n  each i in 0..at.length { b[i] = g[at[i]][1] }\n}", 9, grid(), at)).toEqual(Array.from(at, (r) => 2 * r + 2));
    // A small function that gets a row, and the row beside a radial, or none.
    const best = "fn best(row: [f32], from: i32) -> f64 {\n  var m = 0.0\n  for k in 0..2 { m = max(m, row[from + k]) }\n  return m\n}\nexport fn f(g: grid[f32], out b: [f32]) {\n  each i in 0..g.rows { b[i] = best(g[i], 0) }\n}";
    expect(go(best, 17, grid())).toEqual(every(17, (i) => 2 * i + 2));
    const around = { data: grid().data, radials: 17, gates: 2, next: Int32Array.from({ length: 17 }, (_, i) => (i === 4 ? -1 : (i + 1) % 17)), prev: new Int32Array(17) };
    expect(go("export fn f(v: sweep[f32 mps?], out b: [f32]) {\n  each r in 0..v.radials {\n    let after = v[v.next[r]] else skip\n    let x = after[1] else skip\n    b[r] = x as number\n  }\n}", 17, around)).toEqual(every(17, (i) => (i === 4 ? 0 : 2 * ((i + 1) % 17) + 2)));
    // Written to as well, where the rounds surely stay apart.
    const rows = "export fn f(out a: [f32], n: i32, b: [f32]) {\n  let g = grid(a, n, 4)\n  each i in 0..g.rows {\n    let row = g[i]\n    row[2] = b[i]\n  }\n}";
    expect(agree(rows, (p) => { const a = new Float32Array(36); p.f!(a, 9, grid().data); return Array.from(a); })).toEqual(every(36, (i) => (i % 4 === 2 ? (i - 2) / 4 + 1 : 0)));
  });
  it("doesn't switch between arrays from round to round", () => {
    const source = "export fn f(a: [f32], c: [f32?], v: sweep[f32], out b: [f32]) {\n  each r in 0..v.radials {\n    let x = v[v.next[r]] else a\n    b[r] = x[0]\n  }\n}";
    expect(complaint(source)).toContain("reads another array in some rounds than in others");
  });
  it("adds up neighbors, the same everywhere", () => {
    const a = Float32Array.from({ length: 21 }, (_, i) => i + 1);
    const sum = (from: number, by: number, f: (i: number) => string) => agree(`export fn f(a: [f32]) -> f64 {\n  sum s: f64 by ${by}\n  each i in ${from}..a.length { s += ${f(0)} }\n  return s\n}`, (p) => p.f!(a));
    expect(sum(1, 4, () => "a[i] * a[i - 1]")).toBe(3080);
    expect(sum(3, 8, () => "abs(a[i] - a[i - 3])")).toBe(54);
    expect(sum(5, 16, () => "a[i - 5] + 2.0 * a[i - 1] - a[i - 2]")).toBe(a.slice(5).reduce((n, _, k) => n + a[k]! + 2 * a[k + 4]! - a[k + 3]!, 0));
  });
  it("decides once what an `if` does, also when it changes what it asked", () => {
    const a = Float32Array.of(1, -1, 2, -2, 3, -3, 4, -4, 5);
    const go = (body: string) => agree(`export fn f(a: [f32], out b: [i32]) {\n  each i in 0..a.length {\n    var on = a[i] > 0.0\n${body}\n  }\n}`, (p) => {
      const b = new Int32Array(9);
      p.f!(a, b);
      return Array.from(b);
    });
    expect(go("    if on {\n      on = false\n      b[i] = 1\n    }")).toEqual([1, 0, 1, 0, 1, 0, 1, 0, 1]);
    expect(go("    if on {\n      on = false\n      b[i] = 1\n    } else { b[i] = 2 }")).toEqual([1, 2, 1, 2, 1, 2, 1, 2, 1]);
    expect(go("    if on {\n      on = i > 3\n      b[i] = 1\n    } else {\n      on = true\n      b[i] = 2\n    }\n    if on { b[i] += 10 }")).toEqual([1, 12, 1, 12, 11, 12, 11, 12, 11]);
    expect(go("    var n = 0\n    while on {\n      n += 1\n      on = f64(n) < a[i]\n    }\n    b[i] = n")).toEqual([1, 0, 2, 0, 3, 0, 4, 0, 5]);
  });
  it("remembers which rounds gave their answer inside a loop", () => {
    const a = Int32Array.from({ length: 40 }, (_, i) => (i % 3 === 2 ? 9 : i % 7));
    const go = (fn: string) => agree(`${fn}\nexport fn f(a: [i32], out b: [i32]) {\n  each i in 0..b.length { b[i] = find(a, i) }\n}`, (p) => {
      const b = new Int32Array(17);
      p.f!(a, b);
      return Array.from(b);
    });
    const plain = (f: (i: number) => number) => Array.from({ length: 17 }, (_, i) => f(i));
    const first = (i: number) => { for (let j = 0; j < 8; j++) if (a[i + j]! > 5) return j; return -1; };
    expect(go("fn find(a: [i32], i: i32) -> i32 {\n  for j in 0..8 {\n    if a[i + j] > 5 { return j }\n  }\n  return -1\n}")).toEqual(plain(first));
    // Counts first, so that a loop that forgets still ends.
    expect(go("fn find(a: [i32], i: i32) -> i32 {\n  var j = 0\n  loop {\n    j += 1\n    if j > 8 { return -1 }\n    if a[i + j - 1] > 5 { return j - 1 }\n  }\n}")).toEqual(plain(first));
    // One way out, two loops deep.
    expect(go("fn find(a: [i32], i: i32) -> i32 {\n  for k in 0..3 {\n    for j in 0..4 {\n      if a[i + 4 * k + j] == k + 2 { return 10 * k + j }\n    }\n  }\n  fail \"none\"\n}".replace("  fail \"none\"\n", "  return -1\n"))).toEqual(plain((i) => { for (let k = 0; k < 3; k++) for (let j = 0; j < 4; j++) if (a[i + 4 * k + j] === k + 2) return 10 * k + j; return -1; }));
    // Some rounds stop the inner loop; the others return from it all at once.
    expect(go("fn find(a: [i32], i: i32) -> i32 {\n  for j in 0..8 {\n    if a[i + j] > 5 { stop }\n    if j == 1 { return 100 }\n  }\n  return 5\n}")).toEqual(plain((i) => { for (let j = 0; j < 8; j++) { if (a[i + j]! > 5) break; if (j === 1) return 100; } return 5; }));
  });
  it("skips only its own round, whatever is around the `skip`", () => {
    const source = `export fn f(on: bool, off: bool, out b: [i32]) -> i32 {
  each i in 0..b.length {
    if on {
      if off { skip }
      b[i] = 1
    }
    b[i] += 2
  }
  for i in 0..b.length { b[i] += 100 }
  return 5
}`;
    for (const [on, off, want] of [[true, true, 100], [true, false, 103], [false, true, 102]] as const)
      expect(agree(source, (p) => { const b = new Int32Array(11); return [p.f!(on, off, b), Array.from(b)]; })).toEqual([5, Array(11).fill(want)]);
  });
  it("divides by -1 without surprises", () => {
    const a = Int32Array.of(-2147483648, 5, -7, 2147483647, -2147483648);
    const go = (op: string) => agree(`export fn f(a: [i32], out b: [i32]) {\n  each i in 0..a.length { b[i] = a[i] ${op} -1 }\n}`, (p) => { const b = new Int32Array(5); p.f!(a, b); return Array.from(b); });
    expect(go("//")).toEqual([-2147483648, -5, 7, -2147483647, -2147483648]);
    expect(go("%")).toEqual([0, 0, 0, 0, 0]);
  });
  it("reads nothing for rounds that don't take part", () => {
    const f = `export fn f(a: [f32], b: [f32], idx: [i32], k: i32, out o: [f64]) {
  each i in 0..a.length {
    if a[i] > 0.0 {
      o[i] = b[k] * 2.0 + b[idx[k + 1]] + a[i]
      if b[k + 1] > 1.0 { o[i] = o[i] + b[i32(b[k])] }
    }
  }
}`;
    const run = (a: number[], k: number) => agree(f, (p) => { const o = new Float64Array(a.length); p.f!(Float32Array.from(a), Float32Array.of(1, 5, 7), Int32Array.of(0, 2, 1), k, o); return Array.from(o); });
    expect(run([1, 0, -1, 2, 0, 0, 0, 0, 0], 0)).toEqual([15, 0, 0, 16, 0, 0, 0, 0, 0]);
    const short = "export fn f(a: [f32], b: [f32], k: i32, s: i32, out o: [f64]) { each i in 0..a.length { if a[i] > 0.0 { o[i] = b[k] + b[k + 1] }\n if a[i] > 0.0 { o[i] = i32(o[i]) << i32(b[s]) } } }";
    const tiny = (a: number[], k: number, s: number) => agree(short, (p) => { const o = new Float64Array(a.length); p.f!(Float32Array.from(a), Float32Array.of(1, 5, 7), k, s, o); return Array.from(o); });
    expect(tiny([0, 3, 0, 0, 1], 1, 0)).toEqual([0, 24, 0, 0, 24]);
    for (const n of [5, 8, 19]) expect(tiny(new Array<number>(n).fill(0), 100_000_000, 100_000_000)).toEqual(new Array(n).fill(0));
    // Nobody asks for the place far outside, so nothing stops.
    for (const k of [100_000_000, -100_000_000]) expect(run([0, 0, -1, -2, 0, 0, 0, 0, 0], k)).toEqual(new Array(9).fill(0));
    expect(() => run([0, 0, -1, -2, 0, 0, 0, 0, 3], 100_000_000)).toThrow("outside the array");
  });
  it("keeps decimals of 32 bits small, so more fit side by side", () => {
    const source = `
export fn larger(a: [f32], b: [f32], out to: [f32]) {
  each i in 0..to.length {
    let x = a[i]
    let y = b[i]
    var best = x
    if x < y { best = y }
    to[i] = if best > 2 { best } else { 2 }
  }
}`;
    const numbers = [NaN, -0, 0, Infinity, -Infinity, 1.5, 3.25, -7, 1e-40];
    const a = Float32Array.from(numbers.flatMap((x) => numbers.map(() => x)));
    const b = Float32Array.from(numbers.flatMap(() => numbers));
    const got = agree(source, (p) => {
      const to = new Float32Array(a.length);
      p.larger!(a, b, to);
      return to;
    });
    expect(got).toEqual(a.map((x, i) => Math.max(2, x < b[i]! ? b[i]! : x === x ? x : 2)));
    // Compares four at a time (f32x4.lt), never two (f64x2.lt).
    const code = Array.from(compile(source).wasm, (x) => String.fromCharCode(x)).join("");
    expect([code.includes("\xfd\x43"), code.includes("\xfd\x49")]).toEqual([true, false]);
  });
  it("checks places that only some rounds read, also when the whole range fits", () => {
    const source = `
export fn f(a: [f32?], b: [f32], out to: [f32]) {
  each i in 0..a.length {
    let x = a[i] else skip
    to[i] = x + b[i]
  }
}`;
    const run = (missing: number, length: number) =>
      agree(source, (p) => {
        const to = new Float32Array(20);
        p.f!(Float32Array.from({ length: 20 }, (_, i) => (i >= missing ? NaN : i)), new Float32Array(length).fill(1), to);
        return Array.from(to);
      });
    expect(run(20, 20)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(run(13, 13)).toEqual(Array.from({ length: 20 }, (_, i) => (i < 13 ? i + 1 : 0)));
    expect(() => run(14, 13)).toThrow("line 5");
  });
  it("jumps over a division when no round of a group needs it", () => {
    const source = (math: string) => `
export fn f(a: [f32?], out to: [f32]) {
  each i in 0..a.length {
    let x = a[i] else skip
    to[i] = ${math}
  }
}`;
    // An `if` without a result, in the WebAssembly. Multiplying is done sooner than asking.
    const jumps = (math: string) => Array.from(compile(source(math)).wasm, (x) => String.fromCharCode(x)).join("").split("\x04\x40").length - 1;
    expect(jumps("(x - 1.5) / 0.7 / (x + 3.1)")).toBeGreaterThan(jumps("(x - 1.5) * 0.7 * (x + 3.1)"));
    const a = Float32Array.from({ length: 50 }, (_, i) => (i > 9 && i < 31 ? NaN : i));
    const got = agree(source("(x - 1.5) / 0.7 / (x + 3.1)"), (p) => {
      const to = new Float32Array(50).fill(-1);
      p.f!(a, to);
      return to;
    });
    expect(got).toEqual(a.map((x) => (x === x ? (x - 1.5) / 0.7 / (x + 3.1) : -1)));
  });
  it("doesn't look whether a list's own places are in it", () => {
    const source = (list: string) => `
export fn f(a: [f32?], out to: [f32]) {
  each i in 0..${list}.length {
    let x = a[i] else skip
    to[i] = x
  }
}`;
    // Only the other list may be too short, and that's one look before the loop.
    for (const list of ["a", "to"]) expect(compile(source(list)).js.match(/\$stop\("place"/g)).toHaveLength(1);
    expect(() => agree(source("a"), (p) => p.f!(new Float32Array(9), new Float32Array(8)))).toThrow("line 5");
  });
  it("stops the program from inside only when a round that counts says so", () => {
    const f = 'export fn f(a: [f32]) -> i32 {\n var n = 0\n each i in 0..a.length {\n if a[i] > 100.0 { fail "too strong" }\n n += 1\n }\n return n\n}';
    expect(agree(f, (p) => p.f!(new Float32Array(13)))).toBe(13);
    expect(() => agree(f, (p) => p.f!(Float32Array.from({ length: 13 }, (_, i) => (i === 12 ? 101 : 0))))).toThrow("too strong");
  });
});

describe("names", () => {
  // `public` and the like are only kept in strict JavaScript, which the output is.
  it.each("with class default static await arguments eval public interface package".split(" "))("can be JavaScript's own word `%s`", (word) => {
    const source = `export fn f(${word}: i32) -> i32 {\n  let next = ${word} + 1\n  return next\n}\n`;
    expect(agree(source, (p) => p.f!(4))).toBe(5);
    // The file for the app names it too, in its types.
    expect(ts.transpileModule(wrap("t", source), { reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).diagnostics).toEqual([]);
  });
});

describe("messages", () => {
  it("point at the place, and every mistake gets its own", () => {
    const text = complaint("export fn f(a: [f32]) -> f64 {\n  let x = a[0] + speed\n  let y = 5 km + 3 kt\n  return x\n}");
    expect(text).toContain("line 2:\n  let x = a[0] + speed\n                 ^^^^^");
    expect(text).toContain("Stormy doesn't know `speed`");
    expect(text).toContain("line 3:");
  });
  it("guess a name that was meant", () => {
    expect(inside("let total = 1\nlet x = totl + 1")).toContain("Did you mean `total`?");
  });
  it("never leave the reader with the compiler's own trouble", () => {
    for (const s of ["", "fn", "export fn f(", "export fn f() {", "export fn f() { let }", "export fn f() { x = }", "table T: u8 = [", 'fail "x', "export fn f(a: [f33]) {}", "export fn f() -> f64 { return new f32[3] }", "@", "export fn f() { each i in 0..3 { each j in 0..3 { } } }", "const A = A", "export fn f() -> i32 { return f }", "export fn f() { if 3 { } }", "export fn f(a: f32?) -> f32 { return a }"]) {
      let error: Error | null = null;
      try {
        compile(s);
      } catch (e) {
        error = e as Error;
      }
      if (error) expect(error.name, s).toBe("StormyErrors");
      else expect(s).toBe("");
    }
  });
});

describe("docs/STORMY.md", () => {
  const programs = [...readFileSync(path.join(process.cwd(), "docs/STORMY.md"), "utf8").matchAll(/```stormy\n([^]*?)```/g)].map((m) => m[1]!);
  it("has only examples that work", () => {
    expect(programs.length).toBeGreaterThan(6);
    for (const p of programs) expect(complaint(p)).toBe("");
  });
  it("finds the strongest wind", () => {
    const v = { data: Float32Array.of(NaN, 10, -20, NaN, 3, NaN), radials: 2, gates: 3, next: Int32Array.of(1, 0), prev: Int32Array.of(1, 0) };
    expect(agree(programs[0]!, (p) => p.strongest!(v))).toBeCloseTo(38.87688, 9);
    expect(agree(programs[0]!, (p) => p.strongest!({ ...v, data: new Float32Array(6).fill(NaN) }))).toBe(NaN);
  });
});

describe("moving to the front", () => {
  const f = `export fn f(places: [i32], skipped: i32, out list: [u8], out taken: [i32]) {
  let part = list[skipped..list.length]
  for i in 0..places.length { taken[i] = tofront(part, places[i]) }
}`;
  it("takes a byte out, moves the others up, and leaves what's around the list alone", () => {
    let seed = 7;
    const random = (n: number) => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) % n;
    for (const length of [1, 2, 15, 16, 17, 31, 33, 64, 127, 129, 255, 256, 257, 300, 700])
      for (const skipped of [0, 1, 7]) {
        const list = Uint8Array.from({ length: skipped + length }, () => random(256));
        const places = Int32Array.from([0, length - 1, length >> 1, ...Array.from({ length: 40 }, () => random(length)), ...Array.from({ length: 20 }, () => random(Math.min(length, 20)))]);
        const want = Array.from(list.subarray(skipped));
        const taken = Array.from(places, (i) => {
          const [x] = want.splice(i, 1);
          want.unshift(x!);
          return x!;
        });
        const got = agree(f, (p) => {
          const [mine, bytes] = [list.slice(), new Int32Array(places.length)];
          p.f!(places, skipped, mine, bytes);
          return [Array.from(mine), Array.from(bytes)];
        });
        expect(got).toEqual([[...list.subarray(0, skipped), ...want], taken]);
      }
  });
  it("works in a small function too", () => {
    const source = "fn front(out l: [u8], i: i32) -> i32 { return tofront(l, i) }\nexport fn f(out l: [u8]) -> (i32, i32, i32) {\n  let x = l[0] * 100\n  let y = front(l, 3)\n  return x, y, l[1] * 7\n}";
    expect(agree(source, (p) => { const l = Uint8Array.of(1, 2, 3, 4, 5); return [p.f!(l), Array.from(l)]; })).toEqual([[100, 4, 7], [4, 1, 2, 3, 5]]);
  });
  it("stops at places outside the list", () => {
    for (const i of [4, -1]) expect(() => agree(f, (p) => p.f!(Int32Array.of(i), 1, new Uint8Array(5), new Int32Array(1)))).toThrow("line 3: outside the array");
  });
  it("works on bytes, one after another", () => {
    expect(complaint("export fn f(out a: [i32]) -> i32 {\n  let x = tofront(a, 1)\n  return x\n}")).toContain("takes a list of bytes");
    expect(complaint("export fn f(a: [u8]) -> i32 {\n  let x = tofront(a, 1)\n  return x\n}")).toContain("only for reading");
    expect(complaint("export fn f(out a: [u8]) {\n  each i in 0..4 {\n    let x = tofront(a, i)\n  }\n}")).toContain("can't run inside an `each`");
  });
});

describe("checks in front of loops", () => {
  const f = `export fn f(a: [i32], from: i32, to: i32, more: i32) -> i32 {
  var n = 0
  for i in from..to by 3 { n = n * 7 + a[i + more] }
  return n
}`;
  it("looks at the places a loop with a step really reaches", () => {
    const a = Int32Array.from({ length: 20 }, (_, i) => i * i + 1);
    const plain = (from: number, to: number, more: number) => {
      let n = 0;
      for (let i = from; i < to; i += 3) {
        if (a[i + more] === undefined) throw new Error("outside");
        n = (Math.imul(n, 7) + a[i + more]!) | 0;
      }
      return n;
    };
    for (let from = -3; from < 5; from++)
      for (let to = 14; to < 24; to++)
        for (const more of [-1, 0, 2]) {
          let want: number | null = null;
          try {
            want = plain(from, to, more);
          } catch {}
          const go = () => agree(f, (p) => p.f!(a, from, to, more));
          if (want === null) expect(go).toThrow("outside the array");
          else expect(go()).toBe(want);
        }
  });
  it("leaves out what the loop itself proves, also when it can end early", () => {
    const made = compile("export fn f(a: [i32]) -> i32 {\n  for i in 0..a.length {\n    if a[i] > 5 { return i }\n  }\n  return -1\n}").js;
    expect(made).not.toContain("$stop(\"place\"");
    const other = compile("export fn f(a: [i32], n: i32) -> i32 {\n  for i in 0..n {\n    if a[i] > 5 { return i }\n  }\n  return -1\n}").js;
    expect(other).toContain("$stop(\"place\"");
  });
});
