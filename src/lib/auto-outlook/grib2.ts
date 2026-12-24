/**
 * Reads the GRIB2 packings NOAA uses for the HRRR (simple, and complex with spatial differencing, each with or
 * without a bitmap) and for the radar mosaic MRMS (PNG). No native package: a field is a few hundred KB, and one
 * of the HRRR's 1.9 million points takes some 20 to 40 ms. Anything else throws, so a changed file is noticed.
 */

export interface GribField {
  nx: number;
  ny: number;
  /** Row by row as sent. A point without a value is NaN. */
  values: Float32Array;
}

/** GRIB writes a negative number as a sign bit and the size. */
const signed = (value: number, bits: number) => (value >= 2 ** (bits - 1) ? -(value - 2 ** (bits - 1)) : value);

const uint = (b: Uint8Array, at: number, bytes: number) => {
  let v = 0;
  for (let i = 0; i < bytes; i++) v = v * 256 + b[at + i]!;
  return v;
};

/** `count` whole numbers of `bits` bits each from byte `at` on. */
function readBits(b: Uint8Array, at: number, count: number, bits: number): Int32Array {
  const out = new Int32Array(count);
  if (bits === 0) return out;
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

type Inflate = (data: Uint8Array) => Uint8Array;

/** The numbers of a grayscale PNG of 8 or 16 bits, which is what GRIB2's PNG packing holds. */
function readPng(b: Uint8Array, inflate: Inflate): Int32Array {
  const width = uint(b, 16, 4);
  const height = uint(b, 20, 4);
  const depth = b[24]!;
  if ((depth !== 8 && depth !== 16) || b[25]! !== 0 || b[28]! !== 0) throw new Error("GRIB2: a PNG of another kind");
  const parts: Uint8Array[] = [];
  for (let at = 8; at + 8 <= b.length; ) {
    const size = uint(b, at, 4);
    const kind = String.fromCharCode(b[at + 4]!, b[at + 5]!, b[at + 6]!, b[at + 7]!);
    if (kind === "IDAT") parts.push(b.subarray(at + 8, at + 8 + size));
    if (kind === "IEND") break;
    at += size + 12;
  }
  const packed = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let end = 0;
  for (const part of parts) {
    packed.set(part, end);
    end += part.length;
  }
  const raw = inflate(packed);
  const step = depth / 8;
  const line = width * step;
  if (raw.length < (line + 1) * height) throw new Error("GRIB2: a PNG cut short");
  const out = new Int32Array(width * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (line + 1)]!;
    const at = y * (line + 1) + 1;
    const up = at - line - 1;
    if (filter === 1) for (let i = step; i < line; i++) raw[at + i]! += raw[at + i - step]!;
    else if (filter === 2 && y > 0) for (let i = 0; i < line; i++) raw[at + i]! += raw[up + i]!;
    else if (filter === 3) {
      for (let i = 0; i < line; i++) raw[at + i]! += ((i >= step ? raw[at + i - step]! : 0) + (y > 0 ? raw[up + i]! : 0)) >> 1;
    } else if (filter === 4) {
      for (let i = 0; i < line; i++) {
        const left = i >= step ? raw[at + i - step]! : 0;
        const above = y > 0 ? raw[up + i]! : 0;
        const corner = i >= step && y > 0 ? raw[up + i - step]! : 0;
        const guess = left + above - corner;
        const dl = Math.abs(guess - left);
        const da = Math.abs(guess - above);
        const dc = Math.abs(guess - corner);
        raw[at + i]! += dl <= da && dl <= dc ? left : da <= dc ? above : corner;
      }
    }
    if (step === 1) for (let x = 0; x < width; x++) out[y * width + x] = raw[at + x]!;
    else for (let x = 0; x < width; x++) out[y * width + x] = (raw[at + 2 * x]! << 8) | raw[at + 2 * x + 1]!;
  }
  return out;
}

/** Undoes complex packing with first or second order spatial differencing (template 5.3). `s5` and `s7` are where the sections start. */
function readComplex(b: Uint8Array, s5: number, s7: number, count: number, bits: number): Int32Array {
  if (b[s5 + 22]! !== 0) throw new Error("GRIB2: missing values inside the groups");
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

  const out = new Int32Array(count);
  let n = 0;
  let buffer = 0;
  let held = 0;
  for (let g = 0; g < groups; g++) {
    const width = widthBase + widths[g]!;
    const length = g === groups - 1 ? lastLength : lengthBase + lengths[g]! * lengthStep;
    const base = refs[g]! + least;
    if (n + length > count || width > 24) throw new Error("GRIB2: groups that don't fit");
    if (width === 0) {
      out.fill(base, n, n + length);
      n += length;
      continue;
    }
    const mask = 2 ** width - 1;
    for (const end = n + length; n < end; n++) {
      while (held < width) {
        buffer = ((buffer & 0xffffff) << 8) | b[at++]!;
        held += 8;
      }
      held -= width;
      out[n] = base + ((buffer >>> held) & mask);
    }
  }
  if (n !== count) throw new Error(`GRIB2: ${n} values instead of ${count}`);
  out[0] = first[0]!;
  if (order === 1) for (let i = 1; i < count; i++) out[i]! += out[i - 1]!;
  else {
    out[1] = first[1]!;
    for (let i = 2; i < count; i++) out[i]! += 2 * out[i - 1]! - out[i - 2]!;
  }
  return out;
}

/** The first field in `b`. `inflate` undoes zlib, needed for PNG packing only. */
export function readGrib2(b: Uint8Array, inflate?: Inflate): GribField {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 20 || view.getUint32(0) !== 0x47524942 || b[7]! !== 2) throw new Error("Not GRIB2");
  if (view.getUint32(12) > b.length) throw new Error("GRIB2: cut short");
  const at: number[] = [];
  for (let pos = 16; at[7]! === undefined; ) {
    const size = view.getUint32(pos);
    if (size < 5 || b[pos + 4]! > 7) throw new Error("GRIB2: sections out of order");
    at[b[pos + 4]!] = pos;
    pos += size;
  }
  const [, , , s3, , s5, s6, s7] = at as [number, number, number, number, number, number, number, number];
  const nx = view.getUint32(s3 + 30);
  const ny = view.getUint32(s3 + 34);
  const count = view.getUint32(s5 + 5);
  const template = view.getUint16(s5 + 9);
  const base = view.getFloat32(s5 + 11);
  const binary = 2 ** signed(view.getUint16(s5 + 15), 16);
  const decimal = 10 ** -signed(view.getUint16(s5 + 17), 16);
  const bits = b[s5 + 19]!;

  let packed: Int32Array;
  if (bits === 0) packed = new Int32Array(count);
  else if (template === 0) packed = readBits(b, s7 + 5, count, bits);
  else if (template === 3) packed = readComplex(b, s5, s7, count, bits);
  else if (template === 41 && inflate) packed = readPng(b.subarray(s7 + 5, s7 + view.getUint32(s7)), inflate);
  else throw new Error(`GRIB2: packing ${template}`);

  const values = new Float32Array(nx * ny);
  if (b[s6 + 5]! === 255) {
    if (count !== values.length) throw new Error("GRIB2: another number of points than the grid's");
    for (let i = 0; i < count; i++) values[i] = (base + packed[i]! * binary) * decimal;
  } else if (b[s6 + 5]! === 0) {
    let n = 0;
    for (let i = 0; i < values.length; i++) {
      values[i] = b[s6 + 6 + (i >> 3)]! & (128 >> (i & 7)) ? (base + packed[n++]! * binary) * decimal : NaN;
    }
  } else throw new Error("GRIB2: a bitmap from elsewhere");
  return { nx, ny, values };
}
