/**
 * How deep a place lies below the land around it. On dry, calm nights cold air runs down and collects there, and every
 * forecast's low is too warm (lib/us-mix `valleyCold`). The height around a place is the mean within 10 km, from small
 * files of our own (scripts/make-valleys.mjs), one for each two degrees and only where the land isn't flat.
 */

/** A row for each two degrees from 24° N up, a letter for each two from 126° W on: whether there's a file. */
const BLOCKS = [
  "..............................", // 24
  "..............................", // 26
  "..........xxxx................", // 28
  "......xxxxxxxxxx.xxxx.........", // 30
  "...xxxxxxxx.xxxx..xxxx........", // 32
  "..xxxxxxxxxxxxxxxxxxxxxx......", // 34
  ".xxxxxxxxxxxxxxxxxxxxxxx......", // 36
  ".xxxxxxxxxxxxxxxxx.xxxxxx.....", // 38
  "xxxxxxxxxxxxxxxxxx...xxxxxxx..", // 40
  "xxxxxxxxxxxxxxx..xx....xxxxxx.", // 42
  "xxxxxxxxxxxxxxx.xxx.x...xxxxxx", // 44
  "xxxxxxxxxxxxxx..xxxxxx.....xxx", // 46
  "xxxxxxxxxxxx....xxx...........", // 48
];
const SOUTH = 24;
const WEST = -126;
const BLOCK = 2;
const STEP = 0.05;
const SIDE = 41;
/** Metres in one step of the packed heights. */
const UNIT = 5;

/** From 0 (30 m above the land around it, or more) to 1 (60 m below it, or more); on flat land a third. */
export const valleyShare = (above: number) => Math.min(1, Math.max(0, (30 - above) / 90));

/** Differences of 5 m steps, five bits to a character: each to the one west of it, a row's first to the row's south of it. */
export function unpackHeights(text: string): number[] {
  const out: number[] = [];
  let n = 0;
  let shift = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i) - 63;
    n |= (c & 0x1f) << shift;
    shift += 5;
    if (c >= 0x20) continue;
    const at = out.length;
    const before = at % SIDE ? out[at - 1]! : at ? out[at - SIDE]! : 0;
    out.push(before + (n & 1 ? ~(n >> 1) : n >> 1));
    n = shift = 0;
  }
  return out;
}

const loaded = new Map<string, Promise<number[]>>();
const fromServer = async (name: string) => {
  const res = await fetch(`/valleys/${name}.txt`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`${res.status} for the heights around here`);
  return res.text();
};

/** The mean height (m) of the land within 10 km; "flat" where that makes no difference, null outside the 48 states' box. */
export async function heightAround(lat: number, lon: number, load: (name: string) => Promise<string> = fromServer): Promise<number | "flat" | null> {
  const [row, col] = [Math.floor((lat - SOUTH) / BLOCK), Math.floor((lon - WEST) / BLOCK)];
  const there = BLOCKS[row]?.[col];
  if (!there) return null;
  if (there === ".") return "flat";
  const [south, west] = [SOUTH + row * BLOCK, WEST + col * BLOCK];
  const name = `${south}_${west}`;
  let block = loaded.get(name);
  if (!block) {
    block = load(name).then((text) => {
      const heights = unpackHeights(text);
      if (heights.length !== SIDE * SIDE) throw new Error("the heights around here can't be read");
      return heights;
    });
    loaded.set(name, block);
    // Asked for again next time.
    block.catch(() => loaded.delete(name));
  }
  const heights = await block;
  const [f, g] = [(lat - south) / STEP, (lon - west) / STEP];
  const [i, j] = [Math.min(SIDE - 2, Math.floor(f)), Math.min(SIDE - 2, Math.floor(g))];
  const [u, v] = [f - i, g - j];
  const at = (y: number, x: number) => heights[y * SIDE + x]!;
  return UNIT * ((1 - u) * ((1 - v) * at(i, j) + v * at(i, j + 1)) + u * ((1 - v) * at(i + 1, j) + v * at(i + 1, j + 1)));
}

/** `valleyShare` of a place `elevation` metres high; 0 when nobody can say. */
export const valleyDepth = (elevation: number, around: number | "flat" | null) =>
  around == null || !Number.isFinite(elevation) ? 0 : valleyShare(around === "flat" ? 0 : elevation - around);
