/**
 * For tests: bzip2 both ways without Stormy. The unpacker is the app's old
 * one, kept as the reference: the new one has to give the same bytes and the
 * same errors. The packer is slow and simple, and can make files that real
 * packers rarely do. The app never loads this.
 */

class BitReader {
  private pos = 0;
  /** Up to 31 buffered bits, most significant first. */
  private acc = 0;
  private n = 0;
  constructor(private readonly buf: Uint8Array) {}

  /** Read `count` ≤ 24 bits. */
  bits(count: number): number {
    while (this.n < count) {
      const byte = this.buf[this.pos++];
      if (byte === undefined) throw new Error("bzip2: unexpected end of data");
      this.acc = ((this.acc << 8) | byte) >>> 0;
      this.n += 8;
    }
    this.n -= count;
    const v = (this.acc >>> this.n) & ((1 << count) - 1);
    this.acc &= (1 << this.n) - 1;
    return v;
  }

  bits32(): number {
    return ((this.bits(16) << 16) | this.bits(16)) >>> 0;
  }

  /** Skip to the next byte boundary (between streams). */
  align() {
    this.n -= this.n % 8;
    this.acc &= (1 << this.n) - 1;
  }

  get done() {
    return this.pos >= this.buf.length && this.n < 8;
  }
}

/** bzip2's CRC-32 (big-endian, polynomial 0x04c11db7). */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i << 24;
    for (let k = 0; k < 8; k++) c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function bzipCrc(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let crc = 0xffffffff;
  for (let i = start; i < end; i++) crc = ((crc << 8) ^ CRC_TABLE[((crc >>> 24) ^ bytes[i]!) & 0xff]!) >>> 0;
  return ~crc >>> 0;
}

class Output {
  buf: Uint8Array;
  len = 0;
  constructor(size: number) {
    this.buf = new Uint8Array(Math.max(1024, size));
  }
  push(b: number) {
    if (this.len === this.buf.length) {
      const next = new Uint8Array(this.buf.length * 2);
      next.set(this.buf);
      this.buf = next;
    }
    this.buf[this.len++] = b;
  }
  result() {
    return this.buf.subarray(0, this.len);
  }
}

const MAX_GROUPS = 6;
const MAX_CODE_LEN = 20;
const GROUP_SIZE = 50;

interface Table {
  limit: Int32Array;
  base: Int32Array;
  perm: Int32Array;
  minLen: number;
  maxLen: number;
}

function buildTable(lengths: Uint8Array, symCount: number): Table {
  let minLen = 32;
  let maxLen = 0;
  for (let i = 0; i < symCount; i++) {
    minLen = Math.min(minLen, lengths[i]!);
    maxLen = Math.max(maxLen, lengths[i]!);
  }
  const perm = new Int32Array(symCount);
  let p = 0;
  for (let len = minLen; len <= maxLen; len++) for (let s = 0; s < symCount; s++) if (lengths[s] === len) perm[p++] = s;
  const count = new Int32Array(MAX_CODE_LEN + 2);
  for (let i = 0; i < symCount; i++) count[lengths[i]!]!++;
  const limit = new Int32Array(MAX_CODE_LEN + 2).fill(-1);
  const base = new Int32Array(MAX_CODE_LEN + 2);
  let code = 0;
  let idx = 0;
  for (let len = minLen; len <= maxLen; len++) {
    base[len] = idx - code;
    code += count[len]!;
    idx += count[len]!;
    limit[len] = code - 1;
    code <<= 1;
  }
  return { limit, base, perm, minLen, maxLen };
}

function decodeSymbol(r: BitReader, t: Table): number {
  let len = t.minLen;
  let code = r.bits(len);
  while (len <= t.maxLen) {
    if (code <= t.limit[len]!) return t.perm[code + t.base[len]!]!;
    code = (code << 1) | r.bits(1);
    len++;
  }
  throw new Error("bzip2: bad Huffman code");
}

/**
 * Decode one block's symbols, then undo BWT and RLE1 into `out`, and check the
 * block's CRC: a corrupted download that still parses must not come out as
 * plausible-looking radar.
 */
function readBlock(r: BitReader, blockSize: number, out: Output) {
  const expected = r.bits32() >>> 0;
  const from = out.len;
  if (r.bits(1)) throw new Error("bzip2: randomised blocks are not supported");
  const origPtr = r.bits(24);

  // Symbol map.
  const used = r.bits(16);
  const symToByte = new Uint8Array(256);
  let symTotal = 0;
  for (let i = 0; i < 16; i++) {
    if (!(used & (0x8000 >> i))) continue;
    const bits = r.bits(16);
    for (let j = 0; j < 16; j++) if (bits & (0x8000 >> j)) symToByte[symTotal++] = i * 16 + j;
  }
  if (!symTotal) throw new Error("bzip2: empty symbol map");
  const symCount = symTotal + 2;

  // Huffman groups and selectors (MTF-coded).
  const nGroups = r.bits(3);
  if (nGroups < 2 || nGroups > MAX_GROUPS) throw new Error("bzip2: bad group count");
  const nSelectors = r.bits(15);
  if (!nSelectors) throw new Error("bzip2: no selectors");
  const mtfGroups = Array.from({ length: nGroups }, (_, i) => i);
  const selectors = new Uint8Array(nSelectors);
  for (let i = 0; i < nSelectors; i++) {
    let j = 0;
    while (r.bits(1)) if (++j >= nGroups) throw new Error("bzip2: bad selector");
    const v = mtfGroups[j]!;
    mtfGroups.splice(j, 1);
    mtfGroups.unshift(v);
    selectors[i] = v;
  }
  const tables: Table[] = [];
  for (let g = 0; g < nGroups; g++) {
    const lengths = new Uint8Array(symCount);
    let len = r.bits(5);
    for (let s = 0; s < symCount; s++) {
      for (;;) {
        if (len < 1 || len > MAX_CODE_LEN) throw new Error("bzip2: bad code length");
        if (!r.bits(1)) break;
        len += r.bits(1) ? -1 : 1;
      }
      lengths[s] = len;
    }
    tables.push(buildTable(lengths, symCount));
  }

  // Symbols → bytes (MTF + RUNA/RUNB run lengths).
  const mtf = new Uint8Array(256);
  for (let i = 0; i < 256; i++) mtf[i] = i;
  const tt = new Uint32Array(blockSize);
  const byteCount = new Int32Array(256);
  let count = 0;
  let selector = 0;
  let groupLeft = 0;
  let table = tables[0]!;
  let run = 0;
  let runBit = 1;
  const flushRun = () => {
    if (!run) return;
    const b = symToByte[mtf[0]!]!;
    if (run < 0 || count + run > blockSize) throw new Error("bzip2: block overflow");
    byteCount[b]! += run;
    while (run--) tt[count++] = b;
    run = 0;
    runBit = 1;
  };
  for (;;) {
    if (!groupLeft) {
      if (selector >= nSelectors) throw new Error("bzip2: ran out of selectors");
      table = tables[selectors[selector++]!]!;
      groupLeft = GROUP_SIZE;
    }
    groupLeft--;
    const sym = decodeSymbol(r, table);
    if (sym <= 1) {
      // RUNA = +1·bit, RUNB = +2·bit, in bijective base 2.
      run += (sym + 1) * runBit;
      // No run is longer than a block: corrupt data stops here, before the bit overflows (as bzip2 itself does).
      if (run > blockSize) throw new Error("bzip2: run too long");
      runBit <<= 1;
      continue;
    }
    flushRun();
    if (sym === symCount - 1) break;
    const idx = sym - 1;
    const v = mtf[idx]!;
    mtf.copyWithin(1, 0, idx);
    mtf[0] = v;
    const b = symToByte[v]!;
    if (count >= blockSize) throw new Error("bzip2: block overflow");
    byteCount[b]!++;
    tt[count++] = b;
  }
  if (origPtr >= count) throw new Error("bzip2: bad origin pointer");

  // Inverse BWT: tt[i] low byte = character, high bits = next index.
  const start = new Int32Array(256);
  for (let i = 0, sum = 0; i < 256; i++) {
    start[i] = sum;
    sum += byteCount[i]!;
  }
  for (let i = 0; i < count; i++) {
    const b = tt[i]! & 0xff;
    tt[start[b]!]! |= i << 8;
    start[b]!++;
  }

  // Walk the chain, undoing RLE1 (4 equal bytes then a repeat count).
  let pos = tt[origPtr]! >>> 8;
  let last = -1;
  let same = 0;
  for (let i = 0; i < count; i++) {
    const entry = tt[pos]!;
    const b = entry & 0xff;
    pos = entry >>> 8;
    if (same === 4) {
      for (let k = 0; k < b; k++) out.push(last);
      same = 0;
      last = -1;
      continue;
    }
    out.push(b);
    if (b === last) same++;
    else {
      last = b;
      same = 1;
    }
  }
  if (bzipCrc(out.buf, from, out.len) !== expected) throw new Error("bzip2: block CRC mismatch (corrupted data)");
}

/** Unpacks bzip2 the plain way, one symbol at a time. */
export function plainBunzip2(data: Uint8Array, sizeHint = data.length * 6): Uint8Array {
  const r = new BitReader(data);
  const out = new Output(sizeHint);
  let streams = 0;
  while (!r.done) {
    // "BZh" + block size digit.
    const b = r.bits(8);
    if (b !== 0x42) {
      if (streams) break; // trailing padding after the last stream
      throw new Error("bzip2: missing stream header");
    }
    if (r.bits(8) !== 0x5a || r.bits(8) !== 0x68) throw new Error("bzip2: missing stream header");
    const level = r.bits(8) - 0x30;
    if (level < 1 || level > 9) throw new Error("bzip2: bad block size");
    const blockSize = level * 100_000;
    for (;;) {
      const hi = r.bits(24);
      const lo = r.bits(24);
      if (hi === 0x314159 && lo === 0x265359) readBlock(r, blockSize, out);
      else if (hi === 0x177245 && lo === 0x385090) {
        r.bits32(); // stream CRC
        r.align();
        break;
      } else throw new Error("bzip2: bad block signature");
    }
    streams++;
  }
  return out.result();
}

class BitWriter {
  private readonly bytes: number[] = [];
  private acc = 0;
  private n = 0;
  bits(count: number, value: number) {
    for (let i = count - 1; i >= 0; i--) {
      this.acc = (this.acc << 1) | (Math.floor(value / 2 ** i) & 1);
      if (++this.n === 8) {
        this.bytes.push(this.acc);
        this.acc = this.n = 0;
      }
    }
  }
  result() {
    if (this.n) this.bits(8 - this.n, 0);
    return Uint8Array.from(this.bytes);
  }
}

/** The order of all rotations of `a`, sorted (by twice as many bytes each round). */
function rotations(a: Uint8Array): number[] {
  const n = a.length;
  let rank = Array.from(a);
  const order = Array.from(a, (_, i) => i);
  for (let k = 0; ; k = k ? k * 2 : 1) {
    const r = rank;
    const compare = (x: number, y: number) => r[x]! - r[y]! || (k ? r[(x + k) % n]! - r[(y + k) % n]! : 0);
    order.sort(compare);
    const next = new Array<number>(n);
    order.forEach((x, i) => (next[x] = i && !compare(order[i - 1]!, x) ? next[order[i - 1]!]! : i));
    rank = next;
    if (k >= n) return order;
  }
}

/** Huffman code lengths, none over `most`. */
function codeLengths(worth: number[], most: number): number[] {
  let w = worth.map((x) => Math.max(1, x));
  for (;;) {
    const nodes = w.map((x, i) => ({ x, of: [i] }));
    const lengths = w.map(() => 0);
    while (nodes.length > 1) {
      nodes.sort((p, q) => q.x - p.x);
      const [p, q] = [nodes.pop()!, nodes.pop()!];
      for (const i of [...p.of, ...q.of]) lengths[i]!++;
      nodes.push({ x: p.x + q.x, of: [...p.of, ...q.of] });
    }
    if (Math.max(...lengths) <= most) return lengths;
    w = w.map((x) => 1 + Math.floor(x / 2));
  }
}

export interface PackOptions {
  /** 1 to 9: blocks of so many times 100,000 bytes. */
  level?: number;
  /** 2 to 6 Huffman groups, used in turn. */
  groups?: number;
  /** Codes that hardly fit the data: up to 20 bits long. */
  odd?: boolean;
}

/** Packs `data` as one bzip2 stream. */
export function bzip2(data: Uint8Array, { level = 9, groups = 2, odd = false }: PackOptions = {}): Uint8Array {
  const w = new BitWriter();
  for (const c of [0x42, 0x5a, 0x68, 0x30 + level]) w.bits(8, c);
  let sum = 0;
  for (let at = 0; at < data.length; ) {
    // Four equal bytes, then how many more.
    const from = at;
    const bytes: number[] = [];
    while (at < data.length && bytes.length < level * 100_000 - 19) {
      let same = 1;
      while (same < 259 && data[at + same] === data[at]) same++;
      for (let i = 0; i < Math.min(4, same); i++) bytes.push(data[at]!);
      if (same > 3) bytes.push(same - 4);
      at += same;
    }
    const block = Uint8Array.from(bytes);
    const order = rotations(block);
    const crc = bzipCrc(data, from, at);
    sum = (((sum << 1) | (sum >>> 31)) ^ crc) >>> 0;
    w.bits(24, 0x314159);
    w.bits(24, 0x265359);
    w.bits(32, crc);
    w.bits(1, 0);
    w.bits(24, order.indexOf(0));
    const used = [...new Set(block)].sort((x, y) => x - y);
    const rows = Array.from({ length: 16 }, (_, i) => used.filter((b) => b >> 4 === i).reduce((m, b) => m | (0x8000 >> (b & 15)), 0));
    w.bits(16, rows.reduce((m, r, i) => (r ? m | (0x8000 >> i) : m), 0));
    for (const r of rows) if (r) w.bits(16, r);
    // Move to front, and runs of the first place as numbers of 1s and 2s.
    const symbols: number[] = [];
    const front = used.slice();
    let run = 0;
    const flush = () => {
      for (; run > 0; run = (run - 1) >> 1) symbols.push(run & 1 ? 0 : 1);
    };
    for (const x of order) {
      const i = front.indexOf(block[(x + block.length - 1) % block.length]!);
      if (!i) {
        run++;
        continue;
      }
      flush();
      symbols.push(i + 1);
      front.unshift(front.splice(i, 1)[0]!);
    }
    flush();
    symbols.push(used.length + 1);
    const count = new Array<number>(used.length + 2).fill(0);
    for (const s of symbols) count[s]!++;
    const lengths = Array.from({ length: groups }, (_, g) => codeLengths(odd ? count.map((_, s) => 1.7 ** ((s * (2 * g + 1) + g) % count.length)) : count.map((c, s) => (g ? c + (s % (g + 1)) * 3 : c)), odd ? 20 : 17));
    const codes = lengths.map((all) => {
      const code = new Array<number>(all.length);
      let next = 0;
      for (let len = 1; len <= 20; len++, next *= 2) all.forEach((l, s) => l === len && (code[s] = next++));
      return code;
    });
    const many = Math.ceil(symbols.length / 50);
    w.bits(3, groups);
    w.bits(15, many);
    const last = Array.from({ length: groups }, (_, g) => g);
    for (let i = 0; i < many; i++) {
      const j = last.indexOf(i % groups);
      last.unshift(last.splice(j, 1)[0]!);
      w.bits(j + 1, 2 ** (j + 1) - 2);
    }
    for (const all of lengths) {
      let len = all[0]!;
      w.bits(5, len);
      for (const l of all) {
        for (; len < l; len++) w.bits(2, 2);
        for (; len > l; len--) w.bits(2, 3);
        w.bits(1, 0);
      }
    }
    symbols.forEach((s, i) => {
      const g = Math.floor(i / 50) % groups;
      w.bits(lengths[g]![s]!, codes[g]![s]!);
    });
  }
  w.bits(24, 0x177245);
  w.bits(24, 0x385090);
  w.bits(32, sum);
  return w.result();
}
