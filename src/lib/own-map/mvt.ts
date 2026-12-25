/**
 * Vector tiles (Mapbox Vector Tile 2) taken apart and put together again without touching the shapes: a shape's bytes
 * are copied as they are, only what is written about it is read. That makes going through millions of tiles quick.
 */

export type Value = string | number | boolean;
export type Props = Record<string, Value>;
/** 1 point, 2 line, 3 area */
export type Kind = 0 | 1 | 2 | 3;

export interface Feature {
  type: Kind;
  props: Props;
  /** The shape, as it is in the tile. */
  shape: Uint8Array;
}

export interface Layer {
  name: string;
  extent: number;
  features: Feature[];
}

const text = new TextDecoder();
const utf8 = new TextEncoder();

class Reader {
  at = 0;
  constructor(readonly b: Uint8Array) {}
  int(): number {
    let n = 0;
    let k = 1;
    for (;;) {
      const c = this.b[this.at++];
      if (c === undefined) throw new Error("The tile is cut off");
      n += (c & 127) * k;
      if (c < 128) return n;
      k *= 128;
    }
  }
  bytes(): Uint8Array {
    const n = this.int();
    const end = this.at + n;
    if (end > this.b.length) throw new Error("The tile is cut off");
    const out = this.b.subarray(this.at, end);
    this.at = end;
    return out;
  }
  skip(wire: number) {
    if (wire === 0) this.int();
    else if (wire === 1) this.at += 8;
    else if (wire === 2) this.bytes();
    else if (wire === 5) this.at += 4;
    else throw new Error(`Not a vector tile (wire type ${wire})`);
  }
}

function readValue(b: Uint8Array): Value {
  const r = new Reader(b);
  let out: Value = "";
  while (r.at < b.length) {
    const tag = r.int();
    const v = () => new DataView(b.buffer, b.byteOffset + r.at);
    switch (tag >> 3) {
      case 1: out = text.decode(r.bytes()); break;
      case 2: out = v().getFloat32(0, true); r.at += 4; break;
      case 3: out = v().getFloat64(0, true); r.at += 8; break;
      case 4: {
        // Below zero these take ten bytes, more than a number here holds exactly.
        const from = r.at;
        let big = 0n;
        for (let s = 0n, c = 128; c > 127; s += 7n) {
          c = b[r.at++]!;
          big |= BigInt(c & 127) << s;
        }
        out = r.at - from < 8 ? Number(big) : Number(BigInt.asIntN(64, big));
        break;
      }
      case 5: out = r.int(); break;
      case 6: { const n = r.int(); out = n % 2 ? -(n + 1) / 2 : n / 2; break; }
      case 7: out = r.int() !== 0; break;
      default: r.skip(tag & 7);
    }
  }
  return out;
}

/** The layers of an unpacked tile. `want` says which are worth reading. */
export function readTile(b: Uint8Array, want: (layer: string) => boolean = () => true): Layer[] {
  const out: Layer[] = [];
  const tile = new Reader(b);
  while (tile.at < b.length) {
    const tag = tile.int();
    if (tag >> 3 !== 3) { tile.skip(tag & 7); continue; }
    const bytes = tile.bytes();
    let name = "";
    let extent = 4096;
    const keys: string[] = [];
    const values: Uint8Array[] = [];
    const features: Uint8Array[] = [];
    const r = new Reader(bytes);
    while (r.at < bytes.length) {
      const t = r.int();
      switch (t >> 3) {
        case 1: name = text.decode(r.bytes()); break;
        case 2: features.push(r.bytes()); break;
        case 3: keys.push(text.decode(r.bytes())); break;
        case 4: values.push(r.bytes()); break;
        case 5: extent = r.int(); break;
        default: r.skip(t & 7);
      }
    }
    if (!want(name)) continue;
    const read: Value[] = new Array(values.length);
    out.push({
      name,
      extent,
      features: features.map((f) => {
        const q = new Reader(f);
        const props: Props = {};
        let type: Kind = 0;
        let shape = new Uint8Array();
        while (q.at < f.length) {
          const t = q.int();
          if (t >> 3 === 2) {
            const tags = new Reader(q.bytes());
            while (tags.at < tags.b.length) {
              const k = tags.int();
              const v = tags.int();
              props[keys[k]!] = read[v] ??= readValue(values[v]!);
            }
          } else if (t >> 3 === 3) type = q.int() as Kind;
          else if (t >> 3 === 4) shape = q.bytes() as Uint8Array<ArrayBuffer>;
          else q.skip(t & 7);
        }
        return { type, props, shape };
      }),
    });
  }
  return out;
}

/** Where a feature of a single point is, or null for any other shape. */
export function pointOf(shape: Uint8Array): [x: number, y: number] | null {
  const r = new Reader(shape);
  if (r.int() !== 9) return null;
  const zigzag = () => {
    const n = r.int();
    return n % 2 ? -(n + 1) / 2 : n / 2;
  };
  return [zigzag(), zigzag()];
}

export function pointAt(x: number, y: number): Uint8Array {
  const w = new Writer();
  w.int(9);
  for (const n of [x, y]) w.int(n < 0 ? -n * 2 - 1 : n * 2);
  return w.done();
}

class Writer {
  b = new Uint8Array(1024);
  n = 0;
  private room(more: number) {
    if (this.n + more <= this.b.length) return;
    const next = new Uint8Array(Math.max(this.b.length * 2, this.n + more));
    next.set(this.b.subarray(0, this.n));
    this.b = next;
  }
  int(n: number) {
    this.room(10);
    while (n > 127) {
      this.b[this.n++] = (n % 128) | 128;
      n = Math.floor(n / 128);
    }
    this.b[this.n++] = n;
  }
  bytes(field: number, bytes: Uint8Array) {
    this.int(field * 8 + 2);
    this.int(bytes.length);
    this.room(bytes.length);
    this.b.set(bytes, this.n);
    this.n += bytes.length;
  }
  double(field: number, v: number) {
    this.int(field * 8 + 1);
    this.room(8);
    new DataView(this.b.buffer).setFloat64(this.n, v, true);
    this.n += 8;
  }
  done = () => this.b.slice(0, this.n);
}

function writeValue(v: Value): Uint8Array {
  const w = new Writer();
  if (typeof v === "string") w.bytes(1, utf8.encode(v));
  else if (typeof v === "boolean") { w.int(7 * 8); w.int(v ? 1 : 0); }
  else if (Number.isInteger(v) && Math.abs(v) < 2 ** 40) { w.int(6 * 8); w.int(v < 0 ? -v * 2 - 1 : v * 2); }
  else w.double(3, v);
  return w.done();
}

/** The unpacked tile. Layers without a feature are left out; no layers at all give an empty tile. */
export function writeTile(layers: readonly Layer[]): Uint8Array {
  const tile = new Writer();
  for (const { name, extent, features } of layers) {
    if (!features.length) continue;
    const layer = new Writer();
    layer.int(15 * 8);
    layer.int(2);
    layer.bytes(1, utf8.encode(name));
    const keys = new Map<string, number>();
    const values = new Map<Value, number>();
    for (const f of features) {
      const tags = new Writer();
      for (const [k, v] of Object.entries(f.props)) {
        if (!keys.has(k)) keys.set(k, keys.size);
        if (!values.has(v)) values.set(v, values.size);
        tags.int(keys.get(k)!);
        tags.int(values.get(v)!);
      }
      const w = new Writer();
      if (tags.n) w.bytes(2, tags.done());
      w.int(3 * 8);
      w.int(f.type);
      w.bytes(4, f.shape);
      layer.bytes(2, w.done());
    }
    for (const k of keys.keys()) layer.bytes(3, utf8.encode(k));
    for (const v of values.keys()) layer.bytes(4, writeValue(v));
    layer.int(5 * 8);
    layer.int(extent);
    tile.bytes(3, layer.done());
  }
  return tile.done();
}

/** The shape twice as large, seen from the quarter (`dx`, `dy`) of its tile; null when nothing of it is near that quarter. */
function larger(shape: Uint8Array, dx: number, dy: number, extent: number): Uint8Array | null {
  const out = new Writer();
  let [i, x, y] = [0, 0, 0];
  let [west, east, north, south] = [Infinity, -Infinity, Infinity, -Infinity];
  const int = () => {
    let [v, k] = [0, 1];
    for (;;) {
      const b = shape[i++]!;
      v += (b & 127) * k;
      if (b < 128) return v;
      k *= 128;
    }
  };
  const step = () => {
    const n = int();
    return n % 2 ? -(n + 1) / 2 : n / 2;
  };
  const zigzag = (n: number) => out.int(n < 0 ? -n * 2 - 1 : n * 2);
  // Only the first point is told from the corner, all others from the one before.
  let first = true;
  while (i < shape.length) {
    const command = int();
    out.int(command);
    if ((command & 7) === 7) continue;
    for (let n = command >> 3; n > 0; n--) {
      const [a, b] = [step(), step()];
      x += a;
      y += b;
      zigzag(a * 2 - (first ? dx * extent : 0));
      zigzag(b * 2 - (first ? dy * extent : 0));
      first = false;
      [west, east, north, south] = [Math.min(west, x), Math.max(east, x), Math.min(north, y), Math.max(south, y)];
    }
  }
  const near = extent / 32;
  const [left, top] = [(dx * extent) / 2, (dy * extent) / 2];
  return east < left - near || west > left + extent / 2 + near || south < top - near || north > top + extent / 2 + near ? null : out.done();
}

/** A quarter of a tile as a tile of the next zoom, for where that zoom isn't stored. */
export function closer(tile: Uint8Array, dx: 0 | 1, dy: 0 | 1): Uint8Array {
  return writeTile(readTile(tile).map((l) => ({ ...l, features: l.features.flatMap((f) => { const shape = larger(f.shape, dx, dy, l.extent); return shape ? [{ ...f, shape }] : []; }) })));
}
