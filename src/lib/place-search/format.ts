/**
 * The list of places as it lies in data/search.br and in memory: columns of numbers and one long text each for the
 * names and the words they are found by, not an object per place (see ARCHITECTURE.md, "Finding places").
 */
export const KIND = { place: 0, part: 1, county: 2, state: 3, country: 4, airport: 5, water: 6, landmark: 7 } as const;
export type Kind = (typeof KIND)[keyof typeof KIND];

/** How a word leads to its place. */
export const WORD = {
  /** Its name. */
  name: 0,
  /** Another name ("NYC", "Nueva York"). */
  other: 1,
  /** All of a landmark's name but the words that say what it is ("Grand Canyon" of the National Park, "Heathrow"). */
  core: 3,
  /** The end of its name ("Tahoe" of "Lake Tahoe"). */
  end: 2,
} as const;

export interface Region {
  /** "Oklahoma", "Ontario". */
  name: string;
  /** Two letters of the country. */
  cc: string;
  /** "OK", "ON"; empty where nobody writes one. */
  short: string;
  /** Folded names it is typed by. */
  words: string[];
}

export interface Head {
  /** When each list was made, by source. */
  sources: Record<string, string>;
  /** Region 0 is "none". */
  regions: Region[];
  /** County 0 is "none". */
  counties: string[];
  countries: Record<string, { name: string; words: string[] }>;
  columns: { name: string; type: "u8" | "u16" | "u32"; length: number }[];
}

/** A column of whole numbers, read where it lies in the file. */
export type Column = (i: number) => number;

/** The list as it is used. The columns are read from the unpacked file itself, not copied: all of it takes some 27 MB. */
export interface PlaceList {
  head: Head;
  /** Places, sorted by one-degree square (`cells`: the first place of each), then the most important first. */
  count: number;
  cells: Uint32Array;
  /** Where in its square, in 65536ths of a degree. */
  lat: Column;
  lon: Column;
  /** 30 for every tenfold in people: 100 people are 60, a million 180. Lakes, parks and airports by how well known they are. */
  weight: Uint8Array;
  kind: Uint8Array;
  region: Column;
  county: Column;
  /** The name of a place, or of the town of a ZIP code (`zipName`). */
  name: (i: number) => string;
  /** How many words places are found by. They are sorted by their bytes. */
  words: number;
  /** A reader of the words, one after the other. */
  reader: () => WordReader;
  /** How many letters each has in common with the one before, up to 255. */
  wordShare: Uint8Array;
  /** The place each word leads to, and how (WORD). */
  wordPlace: Column;
  wordHow: Uint8Array;
  /** ZIP codes in order, with their place and the town the post office names. */
  zip: Uint32Array;
  zipCell: Column;
  zipLat: Column;
  zipLon: Column;
  zipRegion: Column;
  zipName: Column;
}

export const CELLS = 180 * 360;
export const cellOf = (lat: number, lon: number) => Math.min(179, Math.max(0, Math.floor(lat + 90))) * 360 + Math.min(359, Math.max(0, Math.floor(lon + 180)));

const SIZES = { u8: 1, u16: 2, u32: 4 } as const;

/** The columns one after the other behind a JSON head, each number's bytes kept together, which packs better. */
export function pack(head: Omit<Head, "columns">, columns: Record<string, Uint8Array | Uint16Array | Uint32Array>): Uint8Array {
  const list = Object.entries(columns).map(([name, data]) => ({ name, type: (data.BYTES_PER_ELEMENT === 1 ? "u8" : data.BYTES_PER_ELEMENT === 2 ? "u16" : "u32") as "u8" | "u16" | "u32", length: data.length, data }));
  const json = new TextEncoder().encode(JSON.stringify({ ...head, columns: list.map(({ name, type, length }) => ({ name, type, length })) }));
  const out = new Uint8Array(4 + json.length + list.reduce((n, c) => n + c.data.byteLength, 0));
  new DataView(out.buffer).setUint32(0, json.length, true);
  out.set(json, 4);
  let at = 4 + json.length;
  for (const { data } of list) {
    const size = data.BYTES_PER_ELEMENT;
    for (let b = 0; b < size; b++) for (let i = 0; i < data.length; i++) out[at++] = (data[i]! >>> (8 * b)) & 255;
  }
  return out;
}

/** Lets whatever else is waiting go first. */
const others = () => new Promise<void>((go) => setImmediate(go));

/** Every so many names and words it is noted where they begin; between them, lengths are added up. */
const NAMES_APART = 32;
const WORDS_APART = 64;

/**
 * Reads the words, which are written as how much each shares with the one before, and the rest. After `open(i)`, `word`
 * begins with the `length` bytes of word i; `next()` goes on to the one after it.
 */
export class WordReader {
  readonly word = new Uint8Array(512);
  length = 0;
  private i = -1;
  private from = 0;
  constructor(
    private readonly share: Uint8Array,
    private readonly rest: Uint8Array,
    private readonly tails: Uint8Array,
    /** Of every 64th word: where its rest is, and its shared letters, `SHARED` bytes for each. */
    private readonly starts: Uint32Array,
    private readonly shared: Uint8Array,
  ) {}
  open(i: number) {
    const block = Math.floor(i / WORDS_APART);
    this.i = block * WORDS_APART - 1;
    this.from = this.starts[block]!;
    const at = block * SHARED;
    for (let k = 0; k < SHARED; k++) this.word[k] = this.shared[at + k]!;
    while (this.i < i) this.next();
  }
  next() {
    const i = ++this.i;
    const { word, tails } = this;
    const share = this.share[i]!;
    const rest = this.rest[i]!;
    let from = this.from;
    const end = share + rest;
    for (let k = share; k < end; k++) word[k] = tails[from++]!;
    this.from = from;
    this.length = end;
  }
  /** Passes over the words that share `letters` or more with the one before, and gives the number of the next, for next() to read. */
  skip(letters: number, end: number): number {
    const { share, rest } = this;
    let { i, from } = this;
    for (i++; i < end && share[i]! >= letters; i++) from += rest[i]!;
    // The letters it shares are still there: all those passed over had them too.
    this.from = from;
    this.i = i - 1;
    return i;
  }
  /** The last word that is first of its 64 and for which `before` holds, or 0: from there on it is looked for one by one. */
  near(before: () => boolean): number {
    let lo = 0;
    let hi = this.starts.length;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      this.open(mid * WORDS_APART);
      if (before()) lo = mid;
      else hi = mid;
    }
    return lo * WORDS_APART;
  }
}
/** No word shares more with the one before it at the places noted (checked below). */
const SHARED = 96;

function sums(lengths: Column, count: number): Uint32Array {
  const out = new Uint32Array(count + 1);
  for (let i = 0; i < count; i++) out[i + 1] = out[i]! + lengths(i);
  return out;
}

/** Makes the unpacked file ready for use, a few milliseconds at a time: the server answers everybody else meanwhile. */
export async function readList(file: Uint8Array): Promise<PlaceList> {
  const end = 4 + new DataView(file.buffer, file.byteOffset, 4).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(file.subarray(4, end))) as Head;
  const at = new Map<string, { from: number; type: keyof typeof SIZES; length: number }>();
  let from = end;
  for (const { name, type, length } of head.columns) {
    at.set(name, { from, type, length });
    from += length * SIZES[type];
  }
  if (from !== file.length) throw new Error("The list of places is cut short");
  const bytes = (name: string) => file.subarray(at.get(name)!.from, at.get(name)!.from + at.get(name)!.length);
  /** Each number's low bytes lie together, then the next ones. */
  const numbers = (name: string): Column => {
    const { from: a, length: n, type } = at.get(name)!;
    const [b, c, d] = [a + n, a + 2 * n, a + 3 * n];
    return type === "u16" ? (i) => file[a + i]! | (file[b + i]! << 8) : (i) => (file[a + i]! | (file[b + i]! << 8) | (file[c + i]! << 16) | (file[d + i]! << 24)) >>> 0;
  };

  const names = bytes("names");
  const nameLen = bytes("nameLen");
  const nameStart = new Uint32Array(Math.ceil(nameLen.length / NAMES_APART));
  for (let i = 0, sum = 0; i < nameLen.length; i++) {
    if (i % NAMES_APART === 0) nameStart[i / NAMES_APART] = sum;
    sum += nameLen[i]!;
  }
  await others();

  const wordShare = bytes("wordShare");
  const wordRest = bytes("wordRest");
  const tails = bytes("text");
  const words = wordShare.length;
  const starts = new Uint32Array(Math.ceil(words / WORDS_APART));
  const shared = new Uint8Array(starts.length * SHARED);
  const word = new Uint8Array(512);
  for (let i = 0, sum = 0; i < words; i++) {
    if (i % 200_000 === 0) await others();
    const share = wordShare[i]!;
    if (i % WORDS_APART === 0) {
      if (share > SHARED) throw new Error("A word shares too much with the one before");
      starts[i / WORDS_APART] = sum;
      shared.set(word.subarray(0, share), (i / WORDS_APART) * SHARED);
    }
    for (let k = 0; k < wordRest[i]!; k++) word[share + k] = tails[sum + k]!;
    sum += wordRest[i]!;
  }
  const step = numbers("zipStep");
  const zip = new Uint32Array(at.get("zipStep")!.length);
  for (let i = 0, z = 0; i < zip.length; i++) zip[i] = z += step(i);
  const text = new TextDecoder();
  return {
    head,
    count: at.get("weight")!.length,
    cells: sums(numbers("cellCount"), at.get("cellCount")!.length),
    lat: numbers("lat"),
    lon: numbers("lon"),
    weight: bytes("weight"),
    kind: bytes("kind"),
    region: numbers("region"),
    county: numbers("county"),
    name: (i) => {
      const block = Math.floor(i / NAMES_APART);
      let start = nameStart[block]!;
      for (let k = block * NAMES_APART; k < i; k++) start += nameLen[k]!;
      return text.decode(names.subarray(start, start + nameLen[i]!));
    },
    words,
    reader: () => new WordReader(wordShare, wordRest, tails, starts, shared),
    wordShare,
    wordPlace: numbers("wordPlace"),
    wordHow: bytes("wordHow"),
    zip,
    zipCell: numbers("zipCell"),
    zipLat: numbers("zipLat"),
    zipLon: numbers("zipLon"),
    zipRegion: numbers("zipRegion"),
    zipName: numbers("zipName"),
  };
}
