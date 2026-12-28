/**
 * Whole numbers in as few bits as their neighbors make likely: what gzip and Brotli do for text, for numbers that say how
 * far it is to the next corner. Each kind of number (`kind`) learns while it's read which sizes are common in it, on both
 * sides alike, so nothing of that is sent. (Binary range coding, as in LZMA.) Used for the shapes in a pack
 * (lib/zones/pack.ts), a tenth smaller than Brotli alone gets them.
 */
const TOP = 2 ** 24;
/** How sure it is of a bit being 0, of 4096; and how fast it learns: quickly and slowly, taken together. */
const HALF = 2048;
const FAST = 4;
const SLOW = 7;

class Odds {
  private readonly kinds = new Map<number, Uint16Array>();
  /** Two for each place in a number of a kind. */
  of(kind: number): Uint16Array {
    let p = this.kinds.get(kind);
    if (!p) this.kinds.set(kind, (p = new Uint16Array(PLACES * 2).fill(HALF)));
    return p;
  }
  static at = (p: Uint16Array, place: number) => (p[place * 2]! + p[place * 2 + 1]!) >> 1;
  static learn(p: Uint16Array, place: number, bit: number) {
    const [i, j] = [place * 2, place * 2 + 1];
    if (bit) {
      p[i]! -= p[i]! >> FAST;
      p[j]! -= p[j]! >> SLOW;
    } else {
      p[i]! += (4096 - p[i]!) >> FAST;
      p[j]! += (4096 - p[j]!) >> SLOW;
    }
  }
}

/** A number is its length in bits, one by one, then its bits: the first three of them, by its length, are worth learning. */
const LONGEST = 32;
const PLACES = LONGEST + LONGEST * 8 + 1;
const NEGATIVE = PLACES - 1;

type Bit = (odds: Uint16Array, place: number, bit: number) => number;
/** Reads a number, or writes `n`: the same steps either way. `plain`: a bit that isn't learned. */
function pass(bit: Bit, plain: (bit: number) => number, odds: Uint16Array, n: number): number {
  const size = 32 - Math.clz32(n + 1);
  let long = 1;
  while (bit(odds, long - 1, size > long ? 1 : 0)) if (++long > LONGEST - 1) throw new Error("A number is too long");
  let value = 1;
  for (let i = long - 2, first = 1; i >= 0; i--) {
    const b = ((n + 1) >>> i) & 1;
    const got = first < 8 ? bit(odds, LONGEST + long * 8 + first, b) : plain(b);
    first = first * 2 + got;
    value = value * 2 + got;
  }
  return value - 1;
}

export function packer() {
  const odds = new Odds();
  const out: number[] = [];
  let [low, range, held, more] = [0, 2 ** 32 - 1, 0, 0];
  const shift = () => {
    if (low < 0xff000000 || low >= 2 ** 32) {
      const carry = low >= 2 ** 32 ? 1 : 0;
      for (let b = held; more >= 0; more--, b = 0xff) out.push((b + carry) & 0xff);
      held = Math.floor(low / TOP) & 0xff;
      more = -1;
    }
    more++;
    low = (low % TOP) * 256;
  };
  const step = () => {
    while (range < TOP) {
      range = (range * 256) >>> 0;
      shift();
    }
  };
  const bit: Bit = (p, place, b) => {
    const bound = Math.floor(range / 4096) * Math.max(32, Math.min(4064, Odds.at(p, place)));
    if (b) {
      low += bound;
      range -= bound;
    } else range = bound;
    Odds.learn(p, place, b);
    step();
    return b;
  };
  const plain = (b: number) => {
    range = Math.floor(range / 2);
    if (b) low += range;
    step();
    return b;
  };
  const count = (n: number, kind = 0) => void pass(bit, plain, odds.of(kind), n);
  return {
    count,
    step: (n: number, kind = 0) => {
      count(Math.abs(n), kind);
      if (n) bit(odds.of(kind), NEGATIVE, n < 0 ? 1 : 0);
    },
    bytes: () => {
      for (let i = 0; i < 5; i++) shift();
      return out;
    },
  };
}

export function unpacker(bytes: Uint8Array) {
  const odds = new Odds();
  let [at, range, code] = [0, 2 ** 32 - 1, 0];
  const next = () => {
    if (at >= bytes.length) throw new Error("The shapes end too early");
    return bytes[at++]!;
  };
  for (let i = 0; i < 5; i++) code = ((code * 256) % 2 ** 32) + next();
  const step = () => {
    while (range < TOP) {
      range = (range * 256) >>> 0;
      code = (code % TOP) * 256 + next();
    }
  };
  const bit: Bit = (p, place) => {
    const bound = Math.floor(range / 4096) * Math.max(32, Math.min(4064, Odds.at(p, place)));
    const b = code < bound ? 0 : 1;
    if (b) {
      code -= bound;
      range -= bound;
    } else range = bound;
    Odds.learn(p, place, b);
    step();
    return b;
  };
  const plain = () => {
    range = Math.floor(range / 2);
    const b = code < range ? 0 : 1;
    if (b) code -= range;
    step();
    return b;
  };
  const count = (kind = 0) => pass(bit, plain, odds.of(kind), 0);
  return {
    count,
    step: (kind = 0) => {
      const n = count(kind);
      return n && bit(odds.of(kind), NEGATIVE, 0) ? -n : n;
    },
  };
}
