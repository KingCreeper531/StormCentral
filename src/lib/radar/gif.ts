/**
 * An animated GIF from pictures of one size: the 256 colors they share, the
 * closest of them for every pixel, and the packing (LZW).
 *
 * Byte for byte the file the package gifenc made of them before (gif.test.ts
 * compares the two), in a fraction of the time. Its three steps are written
 * out here because it can't be told to look less:
 *  - Colors: merging alike ones, it went through all that are left to find
 *    each one's nearest. They're in order of red, so a look can end where red
 *    alone is too far off.
 *  - Closest color: the palette is in order of green and searched outward from
 *    the pixel's own. An answer is kept for the pictures after it.
 *  - Packing: the same codes with less around them.
 *
 * The method of the colors is PnnQuant (Mark Tyler, Dmitry Groshev, Miller Cy
 * Chan) as in gifenc (Matt DesLauriers), both under the MIT license.
 *
 * Every export starts a worker of its own, so only a first run counts. Written
 * in Stormy that is 1.1 to 1.4 times as fast as this from page to file, so it
 * stays TypeScript.
 */

export interface GifJob {
  /** RGBA, all `width` by `height`. */
  pictures: Uint8ClampedArray[];
  width: number;
  height: number;
  /** How long each one shows, ms. */
  delays: number[];
}

export type Rgb = number[];
/** Finds the best `most` colors for these pixels. */
export type PickColors = (rgba: Uint8ClampedArray, most: number) => Rgb[];

// ── Colors ──────────────────────────────────────────────────────────────────

/** Pixels whose channels spread at least this far apart (max − min) count as "data" color: radar, warnings. */
const CHROMA_SPLIT = 48;
/** Palette entries reserved for data colors; the dark basemap and caption share the rest. */
const DATA_COLORS = 168;

/** Up to `count` evenly spaced indices into `length` items, always including the first and last. */
export function sampleIndices(length: number, count: number): number[] {
  if (length <= 0 || count <= 0) return [];
  if (count === 1) return [length - 1];
  const out = new Set<number>();
  for (let k = 0; k < count; k++) out.add(Math.round((k * (length - 1)) / (count - 1)));
  return [...out];
}

/**
 * One global 256-color GIF palette from a few sample frames. A single
 * quantisation would spend most entries on the dark basemap, which covers far
 * more pixels than the echoes, and band the radar scale. So saturated pixels
 * are quantised separately into their own share of the palette, the neutral
 * remainder fills what's left, and pure black and white are always present
 * for the caption text.
 */
export function buildPalette(samples: readonly Uint8ClampedArray[], pick: PickColors = pickColors, maxPixels = 400_000): Rgb[] {
  let total = 0;
  for (const s of samples) total += Math.floor(s.length / 4);
  const stride = Math.max(1, Math.ceil(total / maxPixels));
  // Whatever one of them doesn't fill stays black and counts as black pixels, as it always did.
  const cap = (Math.ceil(total / stride) + samples.length) * 4;
  const vivid = new Uint8ClampedArray(cap);
  const neutral = new Uint8ClampedArray(cap);
  let nv = 0;
  let nn = 0;
  for (const s of samples) {
    for (let p = 0; p + 3 < s.length; p += 4 * stride) {
      const r = s[p]!;
      const g = s[p + 1]!;
      const b = s[p + 2]!;
      const isVivid = Math.max(r, g, b) - Math.min(r, g, b) >= CHROMA_SPLIT;
      const dst = isVivid ? vivid : neutral;
      const o = isVivid ? nv : nn;
      dst[o] = r;
      dst[o + 1] = g;
      dst[o + 2] = b;
      dst[o + 3] = 255;
      if (isVivid) nv += 4;
      else nn += 4;
    }
  }
  const fixed: Rgb[] = [
    [0, 0, 0],
    [255, 255, 255],
  ];
  const budget = 256 - fixed.length;
  const vividColors = nv ? pick(vivid, nn ? DATA_COLORS : budget).slice(0, budget) : [];
  const room = budget - vividColors.length;
  const neutralColors = nn && room > 0 ? pick(neutral, room).slice(0, room) : [];
  return [...fixed, ...neutralColors, ...vividColors];
}

/** Colors alike to 5 bits a channel are a group; its number, red first. `c` is a pixel as one number, blue in the high bits. */
const GROUPS = 32768;
const groupOf = (c: number) => ((c << 7) & 0x7c00) | ((c >> 6) & 0x3e0) | ((c >> 19) & 0x1f);
const pixels = (rgba: Uint8ClampedArray) => new Uint32Array(rgba.buffer, rgba.byteOffset, rgba.length >> 2);

/** The groups of these pixels, in order: how many are in each, and their mean color. */
function groupsOf(rgba: Uint8ClampedArray) {
  const px = pixels(rgba);
  const [n, r, g, b] = [0, 1, 2, 3].map(() => new Float64Array(GROUPS)) as [Float64Array, Float64Array, Float64Array, Float64Array];
  for (let i = 0; i < px.length; i++) {
    const c = px[i]!;
    const k = groupOf(c);
    n[k]!++;
    r[k]! += c & 255;
    g[k]! += (c >> 8) & 255;
    b[k]! += (c >> 16) & 255;
  }
  let count = 0;
  for (let k = 0; k < GROUPS; k++) {
    if (!n[k]) continue;
    const d = 1 / n[k]!;
    r[count] = r[k]! * d;
    g[count] = g[k]! * d;
    b[count] = b[k]! * d;
    n[count++] = n[k]!;
  }
  return { count, n, r, g, b };
}

/** When a group was merged into another. */
const GONE = 1 << 30;

/**
 * The best `most` colors for these pixels: groups of alike ones are merged two
 * by two, always the pair that changes the picture least, until that many are
 * left.
 */
export function pickColors(rgba: Uint8ClampedArray, most: number): Rgb[] {
  const { count, n, r, g, b } = groupsOf(rgba);
  // Large areas count for less than their size, unless there are very many groups for few colors.
  if ((most * most) / count >= 0.022) for (let i = 0; i < count; i++) n[i] = Math.sqrt(n[i]!);

  // The groups that are left, as a chain in order of red. 0 ends it.
  const after = new Int32Array(count);
  const before = new Int32Array(count);
  for (let i = 1; i < count; i++) {
    after[i - 1] = i;
    before[i] = i - 1;
  }
  // The lowest red from here on. A merged red is between two that are at least this, so it stays true.
  const lowest = new Float64Array(count + 1).fill(Infinity);
  for (let i = count - 1; i >= 0; i--) lowest[i] = Math.min(lowest[i + 1]!, r[i]!);

  // The nearest group after each one, what merging the two costs, and after which merge that was found out.
  const nearest = new Int32Array(count);
  const cost = new Float64Array(count);
  const found = new Int32Array(count);
  const merged = new Int32Array(count);
  const find = (i: number) => {
    const ni = n[i]!;
    const ri = r[i]!;
    const gi = g[i]!;
    const bi = b[i]!;
    let best = 1e100;
    let at = 0;
    // No group counts for less than 1, so a difference of 1 costs at least this (a hair less, for rounding).
    const least = (ni / (ni + 1)) * 0.999999;
    for (let j = after[i]!; j !== 0; j = after[j]!) {
      const far = lowest[j]! - ri;
      if (far > 0 && far * far * least >= best) break;
      const nj = n[j]!;
      const w = (ni * nj) / (ni + nj);
      if (w >= best) continue;
      const x = r[j]! - ri;
      let c = w * (x * x);
      if (c >= best) continue;
      const y = g[j]! - gi;
      c += w * (y * y);
      if (c >= best) continue;
      const z = b[j]! - bi;
      c += w * (z * z);
      if (c >= best) continue;
      best = c;
      at = j;
    }
    cost[i] = best;
    nearest[i] = at;
  };

  // A heap with the cheapest merge on top, from place 1.
  const heap = new Int32Array(count + 2);
  let size = 0;
  for (let i = 0; i < count; i++) {
    find(i);
    const c = cost[i]!;
    let l = ++size;
    for (let up = l >> 1; l > 1 && cost[heap[up]!]! > c; l = up, up = l >> 1) heap[l] = heap[up]!;
    heap[l] = i;
  }
  for (let done = 0; done < count - most; ) {
    let i: number;
    for (;;) {
      i = heap[1]!;
      // Still true when neither of the two was merged since.
      if (found[i]! >= merged[i]! && merged[nearest[i]!]! <= found[i]!) break;
      if (merged[i] === GONE) i = heap[size--]!;
      else {
        find(i);
        found[i] = done;
      }
      const c = cost[i]!;
      let l = 1;
      for (let down = 2; down <= size; l = down, down = l + l) {
        if (down < size && cost[heap[down]!]! > cost[heap[down + 1]!]!) down++;
        if (c <= cost[heap[down]!]!) break;
        heap[l] = heap[down]!;
      }
      heap[l] = i;
    }
    const j = nearest[i]!;
    const ni = n[i]!;
    const nj = n[j]!;
    const d = 1 / (ni + nj);
    r[i] = d * (ni * r[i]! + nj * r[j]!);
    g[i] = d * (ni * g[i]! + nj * g[j]!);
    b[i] = d * (ni * b[i]! + nj * b[j]!);
    n[i]! += nj;
    merged[i] = ++done;
    merged[j] = GONE;
    after[before[j]!] = after[j]!;
    before[after[j]!] = before[j]!;
  }

  // Two that round to the same color are one.
  const colors = new Map<number, Rgb>();
  let i = 0;
  do {
    const color = [Math.round(r[i]!), Math.round(g[i]!), Math.round(b[i]!)];
    const key = (color[0]! << 16) | (color[1]! << 8) | color[2]!;
    if (!colors.has(key)) colors.set(key, color);
    i = after[i]!;
  } while (i !== 0);
  return [...colors.values()];
}

// ── The closest color ───────────────────────────────────────────────────────

/** Gives every pixel its place in the palette. Those alike to 5 bits a channel share the answer of the first of them in the picture. */
class Matcher {
  /** The palette in order of green, each color's place in it, and where to start for a green. */
  private readonly r: Int32Array;
  private readonly g: Int32Array;
  private readonly b: Int32Array;
  private readonly place: Int32Array;
  private readonly start = new Int32Array(256);
  /** For each group: the last color asked for, its answer, and the picture it was asked in. */
  private readonly asked = new Int32Array(GROUPS).fill(-1);
  private readonly answer = new Uint8Array(GROUPS);
  private readonly asof = new Int32Array(GROUPS);
  private picture = 0;

  constructor(palette: readonly Rgb[]) {
    this.place = Int32Array.from(palette.keys()).sort((i, j) => palette[i]![1]! - palette[j]![1]!);
    const channel = (k: number) => Int32Array.from(this.place, (i) => palette[i]![k]!);
    this.r = channel(0);
    this.g = channel(1);
    this.b = channel(2);
    for (let green = 0, i = 0; green < 256; green++) {
      while (i < palette.length && this.g[i]! < green) i++;
      this.start[green] = i;
    }
  }

  /** The closest color; of two that are as near, the later one in the palette. Outward from its own green, until green alone is too far off. */
  private closest(c: number): number {
    const { r, g, b, place } = this;
    const red = c & 255;
    const green = (c >> 8) & 255;
    const blue = c >> 16;
    const start = this.start[green]!;
    let best = 1 << 20;
    let at = 0;
    for (let step = 1; step >= -1; step -= 2) {
      for (let i = step > 0 ? start : start - 1; i >= 0 && i < g.length; i += step) {
        const y = g[i]! - green;
        if (y * y > best) break;
        const x = r[i]! - red;
        const z = b[i]! - blue;
        const d = x * x + y * y + z * z;
        if (d < best || (d === best && place[i]! > at)) {
          best = d;
          at = place[i]!;
        }
      }
    }
    return at;
  }

  match(rgba: Uint8ClampedArray, to: Uint8Array) {
    const px = pixels(rgba);
    const { asked, answer, asof } = this;
    const picture = ++this.picture;
    let last = -1;
    let place = 0;
    for (let i = 0; i < to.length; i++) {
      const c = px[i]! & 0xffffff;
      if (c !== last) {
        last = c;
        const k = groupOf(c);
        if (asof[k] !== picture) {
          asof[k] = picture;
          if (asked[k] !== c) {
            asked[k] = c;
            answer[k] = this.closest(c);
          }
        }
        place = answer[k]!;
      }
      to[i] = place;
    }
  }
}

// ── Packing ─────────────────────────────────────────────────────────────────

const CLEAR = 256;
const END = 257;
const FIRST = 258;
/** A code has 12 bits at most. */
const MOST = 4096;
/** Twice as many places as codes, so that a look rarely finds another pair's. */
const PAIRS = 8192;

/**
 * Packs a picture's pixels into `to` (LZW: a code stands for a row of pixels
 * seen before) and says how many bytes that took. `pairs` is room for PAIRS
 * numbers: the pixel after a code, that code, and the code for both, in 8, 12
 * and 12 bits.
 */
function pack(px: Uint8Array, pairs: Int32Array, to: Uint8Array): number {
  let at = 0;
  let wide = 9;
  let bits = CLEAR;
  let have = wide;
  let next = FIRST;
  let code = px[0]!;
  pairs.fill(0);
  for (let i = 1; i < px.length; i++) {
    const pixel = px[i]!;
    const pair = (pixel << 12) | code;
    let p = Math.imul(pair, 0x9e3779b1) >>> 19;
    let e = pairs[p]!;
    while (e !== 0 && e >>> 12 !== pair) e = pairs[(p = (p + 1) & (PAIRS - 1))]!;
    if (e !== 0) {
      code = e & (MOST - 1);
      continue;
    }
    bits |= code << have;
    for (have += wide; have >= 8; have -= 8, bits >>>= 8) to[at++] = bits;
    // The next code may need one more bit.
    if (next >= 1 << wide && wide < 12) wide++;
    code = pixel;
    if (next < MOST) {
      pairs[p] = (pair << 12) | next++;
      continue;
    }
    // All codes are taken: start over.
    pairs.fill(0);
    next = FIRST;
    bits |= CLEAR << have;
    for (have += wide; have >= 8; have -= 8, bits >>>= 8) to[at++] = bits;
    wide = 9;
  }
  bits |= code << have;
  for (have += wide; have >= 8; have -= 8, bits >>>= 8) to[at++] = bits;
  if (next >= 1 << wide && wide < 12) wide++;
  bits |= END << have;
  for (have += wide; have > 0; have -= 8, bits >>>= 8) to[at++] = bits;
  return at;
}

// ── The file ────────────────────────────────────────────────────────────────

const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
const two = (n: number) => [n & 255, (n >> 8) & 255];

/** The start of the file: its size, the colors, and that it plays forever. */
function opening(width: number, height: number, palette: readonly Rgb[]): Uint8Array {
  const bits = Math.max(1, Math.ceil(Math.log2(palette.length)));
  const table = Array.from({ length: 1 << bits }, (_, i) => palette[i] ?? [0, 0, 0]).flat();
  return Uint8Array.from([...text("GIF89a"), ...two(width), ...two(height), 0xf0 | (bits - 1), 0, 0, ...table, 0x21, 0xff, 11, ...text("NETSCAPE2.0"), 3, 1, 0, 0, 0]);
}

/** A picture: how long it shows, its size, and its codes in blocks of up to 254 bytes with their length in front. */
function picture(width: number, height: number, delay: number, codes: Uint8Array): Uint8Array {
  const head = [0x21, 0xf9, 4, 0, ...two(Math.round(delay / 10)), 0, 0, 0x2c, 0, 0, 0, 0, ...two(width), ...two(height), 0, 8];
  const out = new Uint8Array(head.length + codes.length + Math.ceil(codes.length / 254) + 1);
  out.set(head);
  let at = head.length;
  for (let i = 0; i < codes.length; i += 254) {
    const block = codes.subarray(i, i + 254);
    out[at++] = block.length;
    out.set(block, at);
    at += block.length;
  }
  return out;
}

/** Makes the file. Gives back how many pictures are done after the colors (0) and after each one, so the caller can say so, pause or stop. */
export function* encodeGif({ pictures, width, height, delays }: GifJob): Generator<number, Uint8Array<ArrayBuffer>> {
  const palette = buildPalette(sampleIndices(pictures.length, 4).map((i) => pictures[i]!));
  yield 0;
  const n = width * height;
  const matcher = new Matcher(palette);
  const places = new Uint8Array(n);
  const pairs = new Int32Array(PAIRS);
  // At most 12 bits a pixel, and now and then a code to start over.
  const codes = new Uint8Array(2 * n + 64);
  const parts = [opening(width, height, palette)];
  for (let k = 0; k < pictures.length; k++) {
    matcher.match(pictures[k]!, places);
    parts.push(picture(width, height, delays[k]!, codes.subarray(0, pack(places, pairs, codes))));
    yield k + 1;
  }
  const file = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 1));
  let at = 0;
  for (const p of parts) {
    file.set(p, at);
    at += p.length;
  }
  file[at] = 0x3b;
  return file;
}
