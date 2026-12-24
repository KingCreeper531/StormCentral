/**
 * Reads the GRIB2 packings NOAA uses for the National Blend, the HRRR and the GFS: simple, and complex with spatial
 * differencing, with or without a bitmap or missing values inside the groups. No native package. Anything else throws,
 * so a changed file is noticed instead of misread.
 */

/** What a point without a value holds in `Packed.numbers`. */
export const MISSING = -2147483648;

/** A field as packed: a point's value is (`base` + number × `step`) × `scale`. */
export interface Packed {
  nx: number;
  ny: number;
  numbers: Int32Array;
  base: number;
  step: number;
  scale: number;
}

/** GRIB writes a negative number as a sign bit and the size. */
const signed = (value: number, bits: number) => (value >= 2 ** (bits - 1) ? -(value - 2 ** (bits - 1)) : value);

const uint = (b: Uint8Array, at: number, bytes: number) => {
  let v = 0;
  for (let i = 0; i < bytes; i++) v = v * 256 + b[at + i]!;
  return v;
};

/** `count` whole numbers of `bits` bits each from byte `at` on. */
function readBits(b: Uint8Array, at: number, count: number, bits: number, out: Int32Array = new Int32Array(count)): Int32Array {
  if (bits === 0) return out.fill(0);
  if (bits > 24) throw new Error(`GRIB2: ${bits} bits a value`);
  const mask = 2 ** bits - 1;
  let buffer = 0;
  let held = 0;
  for (let i = 0; i < count; i++) {
    while (held < bits) {
      buffer = ((buffer & 0xffffff) << 8) | b[at++]!;
      held += 8;
    }
    held -= bits;
    out[i] = (buffer >>> held) & mask;
  }
  return out;
}

/** Undoes complex packing with first or second order spatial differencing (template 5.3). `s5` and `s7` are where the sections start. */
function readComplex(b: Uint8Array, s5: number, s7: number, count: number, bits: number, out: Int32Array): Int32Array {
  const missing = b[s5 + 22]!;
  if (missing > 1) throw new Error("GRIB2: two kinds of missing values");
  const groups = uint(b, s5 + 31, 4);
  const widthBase = b[s5 + 35]!;
  const widthBits = b[s5 + 36]!;
  const lengthBase = uint(b, s5 + 37, 4);
  const lengthStep = b[s5 + 41]!;
  const lastLength = uint(b, s5 + 42, 4);
  const lengthBits = b[s5 + 46]!;
  const order = b[s5 + 47]!;
  const extra = b[s5 + 48]!;
  if (order !== 1 && order !== 2) throw new Error(`GRIB2: differencing of order ${order}`);

  let at = s7 + 5;
  const first: number[] = [];
  for (let i = 0; i < order; i++, at += extra) first.push(signed(uint(b, at, extra), extra * 8));
  const least = signed(uint(b, at, extra), extra * 8);
  at += extra;
  const refs = readBits(b, at, groups, bits);
  at += Math.ceil((groups * bits) / 8);
  const widths = readBits(b, at, groups, widthBits);
  at += Math.ceil((groups * widthBits) / 8);
  const lengths = readBits(b, at, groups, lengthBits);
  at += Math.ceil((groups * lengthBits) / 8);

  /** In a group without spread, this reference says that all of it is missing. */
  const noRef = missing ? 2 ** bits - 1 : -1;
  let n = 0;
  let gaps = false;
  let buffer = 0;
  let held = 0;
  for (let g = 0; g < groups; g++) {
    const width = widthBase + widths[g]!;
    const length = g === groups - 1 ? lastLength : lengthBase + lengths[g]! * lengthStep;
    const base = refs[g]! + least;
    if (n + length > count || width > 24) throw new Error("GRIB2: groups that don't fit");
    if (width === 0) {
      const none = refs[g] === noRef;
      gaps ||= none;
      out.fill(none ? MISSING : base, n, n + length);
      n += length;
      continue;
    }
    const mask = 2 ** width - 1;
    const no = missing ? mask : -1;
    for (const end = n + length; n < end; n++) {
      while (held < width) {
        buffer = ((buffer & 0xffffff) << 8) | b[at++]!;
        held += 8;
      }
      held -= width;
      const v = (buffer >>> held) & mask;
      if (v === no) {
        out[n] = MISSING;
        gaps = true;
      } else out[n] = base + v;
    }
  }
  if (n !== count) throw new Error(`GRIB2: ${n} values instead of ${count}`);

  // The differences run over the points that have a value.
  let one = first[0]!;
  let two = first[1] ?? 0;
  if (!gaps && order === 2) {
    out[0] = one;
    out[1] = two;
    for (let i = 2; i < count; i++) {
      const v = out[i]! + 2 * two - one;
      out[i] = v;
      one = two;
      two = v;
    }
    return out;
  }
  let seen = 0;
  for (let i = 0; i < count; i++) {
    const d = out[i]!;
    if (d === MISSING) continue;
    if (seen < order) {
      out[i] = first[seen++]!;
      continue;
    }
    if (order === 1) one = out[i] = d + one;
    else {
      const v = d + 2 * two - one;
      out[i] = v;
      one = two;
      two = v;
    }
  }
  return out;
}

/**
 * The first field in `b`, each row from west to east. The first row is the southernmost for the Blend, the northernmost
 * for the GFS. `into` is used for its numbers when it has the right size, so a loader needs only one of them.
 */
export function readGrib2(b: Uint8Array, into?: Int32Array): Packed {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 20 || view.getUint32(0) !== 0x47524942 || b[7] !== 2) throw new Error("Not GRIB2");
  if (view.getUint32(12) > b.length) throw new Error("GRIB2: cut short");
  // It ends with 7777.
  if (view.getUint32(view.getUint32(12) - 4) !== 0x37373737) throw new Error("GRIB2: no end");
  const at: number[] = [];
  for (let pos = 16; at[7] === undefined; ) {
    const size = view.getUint32(pos);
    if (size < 5 || b[pos + 4]! > 7) throw new Error("GRIB2: sections out of order");
    at[b[pos + 4]!] = pos;
    pos += size;
  }
  const s3 = at[3]!;
  const s5 = at[5]!;
  const s6 = at[6]!;
  const s7 = at[7]!;
  const nx = view.getUint32(s3 + 30);
  const ny = view.getUint32(s3 + 34);
  const count = view.getUint32(s5 + 5);
  const template = view.getUint16(s5 + 9);
  const base = view.getFloat32(s5 + 11);
  const step = 2 ** signed(view.getUint16(s5 + 15), 16);
  const scale = 10 ** -signed(view.getUint16(s5 + 17), 16);
  const bits = b[s5 + 19]!;

  let numbers = into?.length === count ? into : new Int32Array(count);
  if (template === 3) readComplex(b, s5, s7, count, bits, numbers);
  else if (template === 0) readBits(b, s7 + 5, count, bits, numbers);
  else throw new Error(`GRIB2: packing ${template}`);

  if (b[s6 + 5] === 0) {
    const all = new Int32Array(nx * ny);
    for (let i = 0, n = 0; i < all.length; i++) all[i] = b[s6 + 6 + (i >> 3)]! & (128 >> (i & 7)) ? numbers[n++]! : MISSING;
    numbers = all;
  } else if (b[s6 + 5] !== 255) throw new Error("GRIB2: a bitmap from elsewhere");
  if (numbers.length !== nx * ny) throw new Error("GRIB2: another number of points than the grid's");

  // How the points are laid out: on a latitude and longitude grid (template 0) or a Lambert one (30).
  const grid = view.getUint16(s3 + 12);
  if (grid !== 0 && grid !== 30) throw new Error(`GRIB2: grid ${grid}`);
  const scan = b[s3 + (grid === 0 ? 71 : 64)]!;
  if (scan & 0b10101111) throw new Error(`GRIB2: points in the order ${scan}`);
  // The Blend sends every second row from east to west.
  if (scan & 0b00010000) for (let j = 1; j < ny; j += 2) numbers.subarray(j * nx, (j + 1) * nx).reverse();
  return { nx, ny, numbers, base, step, scale };
}
