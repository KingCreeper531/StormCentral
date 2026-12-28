/**
 * Unzips a small gzip file in one go. The browser's own way (DecompressionStream) hands it over in several turns of the
 * page's event loop, and on a phone that is busy with its first seconds each of them can wait a quarter of a second: tiles
 * that were in the browser's cache took nearly three to get to the map. Large files stay with the browser (./tiles).
 */
const LENGTHS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const BACK = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/** A Huffman code: how many codes there are of each length, and the symbols in the order of their codes. */
interface Code {
  count: Uint16Array;
  symbol: Uint16Array;
}
function codeOf(lengths: ArrayLike<number>): Code {
  const count = new Uint16Array(16);
  for (let i = 0; i < lengths.length; i++) count[lengths[i]!]!++;
  count[0] = 0;
  const at = new Uint16Array(16);
  for (let i = 1; i < 16; i++) at[i] = at[i - 1]! + count[i - 1]!;
  const symbol = new Uint16Array(lengths.length);
  for (let i = 0; i < lengths.length; i++) if (lengths[i]) symbol[at[lengths[i]!]!++] = i;
  return { count, symbol };
}

let fixed: [Code, Code] | null = null;
const fixedCodes = () => (fixed ??= [codeOf(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8))), codeOf(new Array<number>(30).fill(5))]);

/** The file's contents. Throws when it isn't whole, or holds more than `most` bytes. */
export function gunzipSmall(file: Uint8Array, most: number): Uint8Array<ArrayBuffer> {
  if (file.length < 18 || file[0] !== 0x1f || file[1] !== 0x8b || file[2] !== 8) throw new Error("Not a gzip file");
  const flags = file[3]!;
  let at = 10;
  if (flags & 4) at += 2 + file[at]! + 256 * file[at + 1]!;
  for (const named of [8, 16]) if (flags & named) while (file[at++]);
  if (flags & 2) at += 2;
  const end = file.length - 8;
  // The size stands at the end: as much is made ready, and not a byte more may come.
  const size = new DataView(file.buffer, file.byteOffset + file.length - 4, 4).getUint32(0, true);
  if (size > most) throw new Error("Too large");
  const out = new Uint8Array(size);
  let n = 0;
  let hold = 0;
  let held = 0;
  const bits = (need: number): number => {
    while (held < need) {
      if (at >= end) throw new Error("Cut off");
      hold |= file[at++]! << held;
      held += 8;
    }
    const v = hold & ((1 << need) - 1);
    hold >>>= need;
    held -= need;
    return v;
  };
  const read = ({ count, symbol }: Code): number => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let length = 1; length < 16; length++) {
      code |= bits(1);
      const c = count[length]!;
      if (code - c < first) return symbol[index + code - first]!;
      index += c;
      first = (first + c) << 1;
      code <<= 1;
    }
    throw new Error("Not a code");
  };
  for (let last = 0; !last; ) {
    last = bits(1);
    const type = bits(2);
    if (type === 3) throw new Error("Not a block");
    if (!type) {
      hold = held = 0;
      const length = file[at]! + 256 * file[at + 1]!;
      at += 4;
      if (at + length > end || n + length > size) throw new Error("Cut off");
      out.set(file.subarray(at, at + length), n);
      at += length;
      n += length;
      continue;
    }
    let codes = fixedCodes();
    if (type === 2) {
      const [literals, backs, listed] = [bits(5) + 257, bits(5) + 1, bits(4) + 4];
      const lengths = new Uint8Array(literals + backs);
      const own = new Uint8Array(19);
      for (let i = 0; i < listed; i++) own[ORDER[i]!] = bits(3);
      const code = codeOf(own);
      for (let i = 0; i < lengths.length; ) {
        const s = read(code);
        if (s < 16) lengths[i++] = s;
        else {
          const value = s === 16 ? lengths[i - 1]! : 0;
          const times = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7);
          lengths.fill(value, i, i + times);
          i += times;
        }
      }
      codes = [codeOf(lengths.subarray(0, literals)), codeOf(lengths.subarray(literals))];
    }
    for (;;) {
      const s = read(codes[0]);
      if (s < 256) {
        if (n >= size) throw new Error("More than it says");
        out[n++] = s;
      } else if (s === 256) break;
      else {
        const length = LENGTHS[s - 257]! + bits(LENGTH_BITS[s - 257]!);
        const b = read(codes[1]);
        const back = BACK[b]! + bits(b < 2 ? 0 : (b >> 1) - 1);
        if (!(back <= n) || !(n + length <= size)) throw new Error("Out of place");
        for (let i = 0; i < length; i++, n++) out[n] = out[n - back]!;
      }
    }
  }
  if (n !== size) throw new Error("Cut off");
  return out;
}
