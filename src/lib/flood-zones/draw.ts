import { MASK_SIZE, MASK_ZOOM, zonesIn } from "./mask";
import { type Look, type Zone, ZONE } from "./shown";

/**
 * The flood zones as patterns without a fill, so the radar's colors stay as they are underneath. Each kind differs in
 * shape, not only in color, and none is the "/" hatch of the severe weather outlook (outlook-layer.tsx, 8 px):
 * wide "\" stripes for high risk, level dashes behind a levee, dots where FEMA hasn't worked it out, crosses where it
 * has no digital map.
 */
export const LOOKS: Record<Look, { ink: readonly [number, number, number, number]; rim: readonly [number, number, number, number]; /** What a swatch in the key stands on: about the map's own ground. */ ground: string }> = {
  dark: { ink: [255, 255, 255, 0.92], rim: [0, 0, 0, 0.55] , ground: "#1b2230" },
  light: { ink: [13, 34, 92, 0.95], rim: [255, 255, 255, 0.7] , ground: "#e9e7e0" },
  // Photographs have light and dark ground side by side: the rim does more of the work.
  photo: { ink: [255, 255, 255, 1], rim: [0, 0, 0, 0.6] , ground: "#5a6650" },
};

/** A tile on screen, in CSS pixels, and the patterns' repeat: a whole part of the tile, so they go on across tiles. */
export const TILE = 512;
export const REPEAT = 32;
/** How wide the rim is beside the ink. */
const RIM = 0.8;

const wrap = (v: number, by: number) => Math.abs(((((v + by / 2) % by) + by) % by) - by / 2);
/** How far (CSS pixels) a point is outside the ink. */
const SHAPES: Record<Exclude<Zone, 0>, (x: number, y: number) => number> = {
  [ZONE.high]: (x, y) => wrap(x - y, 16) / Math.SQRT2 - 0.8,
  [ZONE.levee]: (x, y) => {
    const second = wrap(y - 24, REPEAT) < 8;
    return Math.hypot(Math.max(0, wrap(x - (second ? 12 : 4), 16) - 4), wrap(y - (second ? 24 : 8), REPEAT)) - 0.75;
  },
  [ZONE.unknown]: (x, y) => Math.min(Math.hypot(wrap(x - 4, 16), wrap(y - 4, 16)), Math.hypot(wrap(x - 12, 16), wrap(y - 12, 16))) - 1.6,
  [ZONE.none]: (x, y) => {
    const cross = (cx: number, cy: number) => {
      const dx = wrap(x - cx, REPEAT);
      const dy = wrap(y - cy, REPEAT);
      return Math.max(Math.abs(dx - dy) / Math.SQRT2, (dx + dy) / Math.SQRT2 - 4);
    };
    return Math.min(cross(8, 8), cross(24, 24)) - 0.8;
  },
};

/** One repeat of a zone's pattern as RGBA, `ratio` pixels to a CSS pixel. Also what the key's swatches are made of. */
export function patternCell(zone: Exclude<Zone, 0>, look: Look, ratio: number): Uint8ClampedArray<ArrayBuffer> {
  const { ink, rim } = LOOKS[look];
  const shape = SHAPES[zone];
  const size = REPEAT * ratio;
  const out = new Uint8ClampedArray(size * size * 4);
  const soft = 0.5 / ratio;
  const cover = (d: number) => Math.min(1, Math.max(0, 0.5 - d / (2 * soft)));
  for (let y = 0, p = 0; y < size; y++) {
    for (let x = 0; x < size; x++, p += 4) {
      const d = shape((x + 0.5) / ratio, (y + 0.5) / ratio);
      const top = cover(d) * ink[3];
      const under = cover(d - RIM) * rim[3] * (1 - top);
      const alpha = top + under;
      if (!alpha) continue;
      for (let c = 0; c < 3; c++) out[p + c] = (ink[c]! * top + rim[c]! * under) / alpha;
      out[p + 3] = alpha * 255;
    }
  }
  return out;
}

/** A pattern row by row: where something is drawn, and its color as one number. */
interface Rows {
  at: number[][];
  color: number[][];
}
const rows = new Map<string, Rows>();
function rowsOf(zone: Exclude<Zone, 0>, look: Look, ratio: number): Rows {
  const key = `${zone}${look}${ratio}`;
  let r = rows.get(key);
  if (!r) {
    const size = REPEAT * ratio;
    const colors = new Uint32Array(patternCell(zone, look, ratio).buffer);
    r = { at: [], color: [] };
    for (let y = 0; y < size; y++) {
      const row = [...colors.subarray(y * size, (y + 1) * size)];
      const at = row.flatMap((c, x) => (c ? [x] : []));
      r.at.push(at);
      r.color.push(at.map((x) => row[x]!));
    }
    rows.set(key, r);
  }
  return r;
}

/** Outlines from this zoom on: farther out, small areas would be all outline. */
const OUTLINE_ZOOM = 15;
const OUTLINE = 1.3;

export interface Square {
  zones: Uint8Array;
  cells: Uint8Array;
}

/** One map tile of `TILE` × `ratio` pixels, at the squares' own zoom or closer. Null when there's nothing to draw. */
export function drawTile(square: Square, z: number, x: number, y: number, look: Look, ratio: number): Uint8ClampedArray<ArrayBuffer> | null {
  const parts = 2 ** (z - MASK_ZOOM);
  const size = TILE * ratio;
  const west = (x % parts) / parts;
  const north = (y % parts) / parts;
  const bits = zonesIn(square.cells, west, north, west + 1 / parts, north + 1 / parts);
  if (!(bits & ~(1 << ZONE.other))) return null;
  const { zones } = square;
  const out = new Uint8ClampedArray(size * size * 4);
  const pixels = new Uint32Array(out.buffer);
  const step = MASK_SIZE / parts / size;
  const cols = axis(west, size, step);
  const lines = axis(north, size, step);
  const single = !(bits & (bits - 1));
  const kinds = single ? null : zoneOfPixels(zones, size, cols, lines);
  // Close in, borders run smoothly between the spots instead of around their corners.
  const borders = kinds && step < 1 ? bordersIn(zones, cols, lines) : [];
  for (const b of borders) smooth(b, kinds!, size, cols, lines);

  const repeat = REPEAT * ratio;
  for (const zone of [ZONE.high, ZONE.levee, ZONE.unknown, ZONE.none] as const) {
    if (!(bits & (1 << zone))) continue;
    const { at, color } = rowsOf(zone, look, ratio);
    for (let py = 0; py < size; py++) {
      const offsets = at[py % repeat]!;
      const colors = color[py % repeat]!;
      const row = py * size;
      for (let k = 0; k < offsets.length; k++) {
        for (let i = row + offsets[k]!; i < row + size; i += repeat) if (!kinds || kinds[i] === zone) pixels[i] = colors[k]!;
      }
    }
  }
  if (z >= OUTLINE_ZOOM) for (const b of borders) outline(b, out, size, cols, lines, step, look, ratio);
  return out;
}

/** For every pixel along one side: the nearest spot, and how much that one and its two neighbours count there (a quadratic spline), with how fast that changes. */
interface Axis {
  at: Int32Array;
  /** The pixels nearest to spot `at[0] + n` are from `starts[n]` to before `starts[n + 1]`. */
  starts: number[];
  weight: Float32Array;
  slope: Float32Array;
}
function axis(from: number, size: number, step: number): Axis {
  const at = new Int32Array(size);
  const weight = new Float32Array(size * 3);
  const slope = new Float32Array(size * 3);
  const starts = [0];
  for (let i = 0; i < size; i++) {
    const v = from * MASK_SIZE + (i + 0.5) * step - 0.5;
    const near = Math.min(MASK_SIZE - 1, Math.max(0, Math.round(v)));
    const t = Math.min(0.5, Math.max(-0.5, v - near));
    at[i] = near;
    if (i && near !== at[i - 1]) starts.push(i);
    const p = i * 3;
    weight[p] = (0.5 - t) ** 2 / 2;
    weight[p + 1] = 0.75 - t * t;
    weight[p + 2] = (0.5 + t) ** 2 / 2;
    slope[p] = t - 0.5;
    slope[p + 1] = -2 * t;
    slope[p + 2] = t + 0.5;
  }
  return { at, starts: [...starts, size], weight, slope };
}

/** The zone of every pixel: the nearest spot's. */
function zoneOfPixels(zones: Uint8Array, size: number, cols: Axis, lines: Axis): Uint8Array {
  const kinds = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    if (y && lines.at[y] === lines.at[y - 1]) {
      kinds.copyWithin(y * size, (y - 1) * size, y * size);
      continue;
    }
    const row = lines.at[y]! * MASK_SIZE;
    for (let x = 0; x < size; x++) kinds[y * size + x] = zones[row + cols.at[x]!]!;
  }
  return kinds;
}

/** A spot with a neighbour of another zone: its pixels, and the zones of it and the eight around it. */
interface Border {
  left: number;
  right: number;
  top: number;
  bottom: number;
  around: Uint8Array;
}
function bordersIn(zones: Uint8Array, cols: Axis, lines: Axis): Border[] {
  const found: Border[] = [];
  const last = MASK_SIZE - 1;
  for (let r = 0; r + 1 < lines.starts.length; r++) {
    const y = lines.at[0]! + r;
    // Past the square's edge it goes on as it was.
    const row = y * MASK_SIZE;
    const above = y ? row - MASK_SIZE : row;
    const below = y < last ? row + MASK_SIZE : row;
    for (let c = 0; c + 1 < cols.starts.length; c++) {
      const x = cols.at[0]! + c;
      const zone = zones[row + x]!;
      const w = x ? x - 1 : x;
      const e = x < last ? x + 1 : x;
      if (
        zones[row + e] === zone && zones[row + w] === zone && zones[above + x] === zone && zones[below + x] === zone &&
        zones[above + w] === zone && zones[above + e] === zone && zones[below + w] === zone && zones[below + e] === zone
      )
        continue;
      const around = Uint8Array.of(zones[above + w]!, zones[above + x]!, zones[above + e]!, zones[row + w]!, zone, zones[row + e]!, zones[below + w]!, zones[below + x]!, zones[below + e]!);
      found.push({ left: cols.starts[c]!, right: cols.starts[c + 1]!, top: lines.starts[r]!, bottom: lines.starts[r + 1]!, around });
    }
  }
  return found;
}

/** How much of a pixel's surroundings the zone has, 0 to 1 (or how fast that changes, with a slope in place of a weight). */
function share(around: Uint8Array, zone: number, x: Float32Array, px: number, y: Float32Array, py: number): number {
  const a = x[px * 3]!;
  const b = x[px * 3 + 1]!;
  const c = x[px * 3 + 2]!;
  let sum = 0;
  for (let r = 0; r < 3; r++) {
    const k = r * 3;
    sum += ((around[k] === zone ? a : 0) + (around[k + 1] === zone ? b : 0) + (around[k + 2] === zone ? c : 0)) * y[py * 3 + r]!;
  }
  return sum;
}

function smooth({ left, right, top, bottom, around }: Border, kinds: Uint8Array, size: number, cols: Axis, lines: Axis) {
  const here = [...new Set(around)];
  for (let py = top; py < bottom; py++) {
    for (let px = left; px < right; px++) {
      for (const zone of here) {
        if (share(around, zone, cols.weight, px, lines.weight, py) < 0.5) continue;
        kinds[py * size + px] = zone;
        break;
      }
    }
  }
}

/** The border of the high-risk zones as a thin line. */
function outline({ left, right, top, bottom, around }: Border, out: Uint8ClampedArray, size: number, cols: Axis, lines: Axis, step: number, look: Look, ratio: number) {
  if (!around.includes(ZONE.high) || around.every((z) => z === ZONE.high)) return;
  const ink = LOOKS[look].ink;
  const half = (OUTLINE * ratio) / 2;
  for (let py = top; py < bottom; py++) {
    for (let px = left; px < right; px++) {
      const value = share(around, ZONE.high, cols.weight, px, lines.weight, py) - 0.5;
      const slope = Math.hypot(share(around, ZONE.high, cols.slope, px, lines.weight, py), share(around, ZONE.high, cols.weight, px, lines.slope, py)) * step;
      const cover = Math.min(1, half + 0.5 - Math.abs(value) / (slope || 1e-6)) * ink[3];
      if (cover <= 0) continue;
      const p = (py * size + px) * 4;
      const under = (out[p + 3]! / 255) * (1 - cover);
      const alpha = cover + under;
      for (let k = 0; k < 3; k++) out[p + k] = (ink[k]! * cover + out[p + k]! * under) / alpha;
      out[p + 3] = alpha * 255;
    }
  }
}
