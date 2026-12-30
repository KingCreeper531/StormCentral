/**
 * Reads a map tile (Mapbox Vector Tile 2, in protocol buffers) for the picture Radar opens with. Only that: the usual
 * libraries for it also write tiles and make GeoJSON of them, 3 KB more before the first picture. tile-reader.test.ts
 * holds it against them.
 */

export interface TileFeature {
  /** 1: points, 2: lines, 3: areas; 0 isn't said. */
  type: number;
  props: Record<string, unknown>;
  /** The layer's units along a tile's side. */
  extent: number;
  /** x and y in turn. A ring ends where it began. */
  lines: number[][];
}

const text = new TextDecoder();

/** The tile's layers by name, of those in `wanted`; one without anything in it isn't there. */
export function readTile(data: ArrayBuffer, wanted: ReadonlySet<string>): Map<string, TileFeature[]> {
  const buf = new Uint8Array(data);
  const view = new DataView(data);
  let pos = 0;
  const varint = (): number => {
    let b = buf[pos++]!;
    // Nearly all of a line's steps.
    if (b < 128) return b;
    let v = b & 127;
    for (let by = 128; b > 127; by *= 128) {
      b = buf[pos++]!;
      v += (b & 127) * by;
    }
    // No tile, or half of one.
    if (pos > buf.length) throw new RangeError("tile ends early");
    return v;
  };
  /** Zigzag: 0, -1, 1, -2... */
  const signed = () => {
    const v = varint();
    return v < 2 ** 32 ? (v >>> 1) ^ -(v & 1) : v % 2 ? (v + 1) / -2 : v / 2;
  };
  /** Moves past what follows and gives where that began. */
  const past = (by: number) => (pos += by) - by;
  const string = () => {
    const n = varint();
    return text.decode(buf.subarray(past(n), pos));
  };
  /** Each field of a message: `read` gets its tag, and leaves with true what it doesn't take. */
  const fields = (end: number, read: (tag: number) => unknown) => {
    while (pos < end) {
      const tag = varint();
      if (read(tag) !== true) continue;
      const kind = tag & 7;
      if (kind === 0) varint();
      else if (kind === 2) past(varint());
      else if (kind === 5) past(4);
      else if (kind === 1) past(8);
      else throw new RangeError("no tile");
    }
  };
  const message = (read: (tag: number) => unknown) => fields(varint() + pos, read);
  /** A whole number below zero has all its 64 bits set to say so. */
  const whole = () => {
    const from = pos;
    const v = varint();
    if (v < 2 ** 53) return v;
    let bits = BigInt(0);
    for (let i = pos; i-- > from; ) bits = bits * BigInt(128) + BigInt(buf[i]! & 127);
    return Number(BigInt.asIntN(64, bits));
  };
  const value = () => {
    let v: unknown;
    message((tag) => {
      if (tag === 10) v = string();
      else if (tag === 21) v = view.getFloat32(past(4), true);
      else if (tag === 25) v = view.getFloat64(past(8), true);
      else if (tag === 32) v = whole();
      else if (tag === 40) v = varint();
      else if (tag === 48) v = signed();
      else if (tag === 56) v = !!varint();
      else return true;
    });
    return v;
  };

  const geometry = () => {
    const lines: number[][] = [];
    let line: number[] = [];
    let [x, y] = [0, 0];
    for (const end = varint() + pos; pos < end; ) {
      const head = varint();
      const what = head & 7;
      // Closed once, however often it says so: a broken tile said it 500 million times.
      if (what === 7) line.push(line[0]!, line[1]!);
      else if (what !== 1 && what !== 2) throw new RangeError("no tile");
      else
        for (let n = head >> 3; n-- > 0; ) {
          if (what === 1) lines.push((line = []));
          line.push((x += signed()), (y += signed()));
        }
    }
    return lines;
  };
  const out = new Map<string, TileFeature[]>();
  fields(buf.length, (tag) => {
    if (tag !== 26) return true;
    let name = "";
    let extent = 4096;
    // Where they stand. Most layers aren't drawn: their words and numbers needn't be read.
    const [at, keysAt, valuesAt]: [number[], number[], number[]] = [[], [], []];
    const note = (places: number[]) => {
      places.push(pos);
      past(varint());
    };
    message((tag) => {
      if (tag === 10) name = string();
      else if (tag === 18) note(at);
      else if (tag === 26) note(keysAt);
      else if (tag === 34) note(valuesAt);
      else if (tag === 40) extent = varint();
      else return true;
    });
    const next = pos;
    const each = <T>(places: number[], read: () => T) => places.map((from) => ((pos = from), read()));
    if (at.length && wanted.has(name)) {
      const [keys, values] = [each(keysAt, string), each(valuesAt, value)];
      out.set(
        name,
        each(at, () => {
          const f: TileFeature = { type: 0, props: Object.create(null) as Record<string, unknown>, extent, lines: [] };
          message((tag) => {
            if (tag === 18) for (const end = varint() + pos; pos < end; ) f.props[keys[varint()]!] = values[varint()];
            else if (tag === 24) f.type = varint();
            else if (tag === 34) f.lines = geometry();
            else return true;
          });
          return f;
        }),
      );
    }
    pos = next;
  });
  return out;
}
