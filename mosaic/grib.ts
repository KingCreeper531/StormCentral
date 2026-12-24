/**
 * Reads the one kind of GRIB file NOAA's short forecast comes in: one message, its values packed in groups ("complex
 * packing", 5.2, or with differences between neighbours as well, 5.3), no gaps. Anything else throws.
 */
export interface Field {
  values: Float32Array;
  width: number;
  height: number;
}

/** GRIB's own negative numbers: the first bit is the sign. */
const signed = (v: number) => (v & 0x8000 ? -(v & 0x7fff) : v);

export function readGrib(b: Uint8Array): Field {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 32 || dv.getUint32(0) !== 0x47524942) throw new Error("Not a GRIB file");
  const at: Record<number, number> = {};
  for (let p = 16; p < b.length - 5; ) {
    const length = dv.getUint32(p);
    at[b[p + 4]!] = p;
    if (b[p + 4] === 7 || length < 5) break;
    p += length;
  }
  const [grid, rep, gaps, data] = [at[3], at[5], at[6], at[7]];
  if (!grid || !rep || !gaps || !data || b[gaps + 5] !== 255) throw new Error("Not the kind of GRIB file the forecast has");
  const kind = dv.getUint16(rep + 9);
  if (kind !== 2 && kind !== 3) throw new Error(`GRIB packing ${kind} isn't supported`);
  const width = dv.getUint32(grid + 30);
  const height = dv.getUint32(grid + 34);
  const n = dv.getUint32(rep + 5);
  if (n !== width * height || n > 4_000_000) throw new Error("A GRIB file with the wrong size");

  const lowest = dv.getFloat32(rep + 11);
  const binary = 2 ** signed(dv.getUint16(rep + 15));
  const decimal = 10 ** -signed(dv.getUint16(rep + 17));
  const bits = b[rep + 19]!;
  const groups = dv.getUint32(rep + 31);
  const widthFrom = b[rep + 35]!;
  const widthBits = b[rep + 36]!;
  const lengthFrom = dv.getUint32(rep + 37);
  const lengthStep = b[rep + 41]!;
  const lastLength = dv.getUint32(rep + 42);
  const lengthBits = b[rep + 46]!;
  const order = kind === 3 ? b[rep + 47]! : 0;
  const extra = kind === 3 ? b[rep + 48]! : 0;
  if (groups > n || order > 2) throw new Error("A GRIB file that makes no sense");

  let p = data + 5;
  const whole = () => {
    let v = b[p]! & 0x7f;
    for (let i = 1; i < extra; i++) v = v * 256 + b[p + i]!;
    if (b[p]! & 0x80) v = -v;
    p += extra;
    return v;
  };
  const first = order > 0 ? whole() : 0;
  const second = order > 1 ? whole() : 0;
  const least = order > 0 ? whole() : 0;

  let held = 0;
  let have = 0;
  const take = (count: number) => {
    let v = 0;
    while (count > 0) {
      if (!have) {
        held = b[p++]!;
        have = 8;
      }
      const t = Math.min(count, have);
      v = v * (1 << t) + ((held >> (have - t)) & ((1 << t) - 1));
      have -= t;
      count -= t;
    }
    return v;
  };
  // Each list starts on a new byte.
  const many = (count: number) => {
    const v = Float64Array.from({ length: groups }, () => take(count));
    have = 0;
    return v;
  };
  const from = many(bits);
  const wide = many(widthBits);
  const long = many(lengthBits);

  const values = new Float32Array(n);
  let k = 0;
  let one = first;
  let two = second;
  for (let g = 0; g < groups; g++) {
    const w = widthFrom + wide[g]!;
    const length = g === groups - 1 ? lastLength : lengthFrom + lengthStep * long[g]!;
    if (k + length > n) throw new Error("A GRIB file that makes no sense");
    for (let i = 0; i < length; i++, k++) {
      let v = from[g]! + (w ? take(w) : 0);
      if (order === 1) {
        v = k === 0 ? first : v + least + one;
        one = v;
      } else if (order === 2) {
        if (k === 0) v = first;
        else if (k === 1) v = second;
        else {
          v = v + least + 2 * two - one;
          one = two;
          two = v;
        }
      }
      values[k] = (lowest + v * binary) * decimal;
    }
  }
  if (k !== n || p > b.length) throw new Error("A GRIB file that is cut off");
  return { values, width, height };
}
