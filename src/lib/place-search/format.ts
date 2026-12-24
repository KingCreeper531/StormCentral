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

export interface PlaceList {
  head: Head;
  /** Places, sorted by one-degree square (`cells`: the first place of each), then the most important first. */
  count: number;
  cells: Uint32Array;
  /** Where in its square, in 65536ths of a degree. */
  lat: Uint16Array;
  lon: Uint16Array;
  /** 30 for every tenfold in people: 100 people are 60, a million 180. Lakes, parks and airports by how well known they are. */
  weight: Uint8Array;
  kind: Uint8Array;
  region: Uint16Array;
  county: Uint16Array;
  /** Where each name begins in `names` (UTF-8), and one more for the end. */
  nameAt: Uint32Array;
  names: Uint8Array;
  /** The words places are found by, sorted by their bytes. */
  words: number;
  wordAt: Uint32Array;
  text: Uint8Array;
  /** How many letters each has in common with the one before, up to 255. */
  wordShare: Uint8Array;
  /** The place each word leads to, and how (WORD). */
  wordPlace: Uint32Array;
  wordHow: Uint8Array;
  /** ZIP codes in order, with their place and the town the post office names. */
  zip: Uint32Array;
  zipCell: Uint16Array;
  zipLat: Uint16Array;
  zipLon: Uint16Array;
  zipRegion: Uint16Array;
  zipName: Uint32Array;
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
const others = () => new Promise<void>((go) => setTimeout(go));

/** The columns by name. Offsets are kept as lengths in the file (`…Len`) and added up here. */
export async function unpack(file: Uint8Array): Promise<{ head: Head; columns: Record<string, Uint8Array | Uint16Array | Uint32Array> }> {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const size = view.getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(file.subarray(4, 4 + size))) as Head;
  let at = 4 + size;
  const columns: Record<string, Uint8Array | Uint16Array | Uint32Array> = {};
  for (const { name, type, length } of head.columns) {
    await others();
    if (type === "u8") columns[name] = file.slice(at, at + length);
    else {
      const out = type === "u16" ? new Uint16Array(length) : new Uint32Array(length);
      for (let b = 0; b < SIZES[type]; b++) {
        const from = at + b * length;
        for (let i = 0; i < length; i++) out[i] = (out[i]! | (file[from + i]! << (8 * b))) >>> 0;
      }
      columns[name] = out;
    }
    at += length * SIZES[type];
  }
  return { head, columns };
}

function sums(lengths: ArrayLike<number>): Uint32Array {
  const out = new Uint32Array(lengths.length + 1);
  for (let i = 0; i < lengths.length; i++) out[i + 1] = out[i]! + lengths[i]!;
  return out;
}

/** Reads the list a few milliseconds at a time: the server answers everybody else meanwhile. */
export async function readList(file: Uint8Array): Promise<PlaceList> {
  const { head, columns: c } = await unpack(file);
  // Each word is written as how much it shares with the one before, and the rest.
  const share = c.wordShare as Uint8Array;
  const rest = c.wordRest as Uint8Array;
  const tails = c.text as Uint8Array;
  const words = share.length;
  const wordAt = new Uint32Array(words + 1);
  for (let i = 0; i < words; i++) wordAt[i + 1] = wordAt[i]! + share[i]! + rest[i]!;
  const text = new Uint8Array(wordAt[words]!);
  for (let i = 0, from = 0; i < words; i++) {
    if (i % 100_000 === 0) await others();
    const at = wordAt[i]!;
    if (share[i]) text.copyWithin(at, wordAt[i - 1]!, wordAt[i - 1]! + share[i]!);
    text.set(tails.subarray(from, from + rest[i]!), at + share[i]!);
    from += rest[i]!;
  }
  const zip = new Uint32Array(c.zipStep!.length);
  for (let i = 0, z = 0; i < zip.length; i++) zip[i] = z += c.zipStep![i]!;
  return {
    head,
    count: c.weight!.length,
    cells: sums(c.cellCount!),
    lat: c.lat as Uint16Array,
    lon: c.lon as Uint16Array,
    weight: c.weight as Uint8Array,
    kind: c.kind as Uint8Array,
    region: c.region as Uint16Array,
    county: c.county as Uint16Array,
    nameAt: sums(c.nameLen!),
    names: c.names as Uint8Array,
    words,
    wordAt,
    text,
    wordShare: share,
    wordPlace: c.wordPlace as Uint32Array,
    wordHow: c.wordHow as Uint8Array,
    zip,
    zipCell: c.zipCell as Uint16Array,
    zipLat: c.zipLat as Uint16Array,
    zipLon: c.zipLon as Uint16Array,
    zipRegion: c.zipRegion as Uint16Array,
    zipName: c.zipName as Uint32Array,
  };
}
