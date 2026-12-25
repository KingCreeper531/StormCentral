import type { Feature, FeatureCollection, MultiLineString, Point, Polygon, Position } from "geojson";
import type { BBox, LatLon } from "../geo";
import { GRID, THERE, UNKNOWN_FROM, half, type NextHourKind } from "./next-hour";

/**
 * The edges of "likely" and "very likely" as lines for the map. The chance is a value for each 2 km that jumps from one to
 * the next; the lines follow it evened out over a few of them, and leave out what's too small to read at this zoom.
 */

type Ring = [number, number][];
/** A frame of values, row by row. */
interface Field {
  w: number;
  h: number;
  v: Float32Array;
}

/** At most this many values to a side: the lines get no better with more. */
const MOST = 190;
/** Islands and holes narrower than this part of what's on screen are left out: they'd only tangle the lines. */
const SMALLEST = 0.1;
/** The lines are evened out over about this part of it. */
const EVEN = 0.05;

/** Evens out by means over squares, three times over, which comes close to a bell curve. */
function smooth({ w, h, v }: Field, reach: number): Field {
  let from = v;
  for (let pass = 0; pass < 3; pass++)
    for (const [step, length, lines, next] of [[1, w, h, w], [w, h, w, 1]] as const) {
      const to = new Float32Array(w * h);
      for (let line = 0; line < lines; line++) {
        let sum = 0;
        let n = 0;
        for (let i = -reach; i < length; i++) {
          if (i + reach < length) {
            sum += from[line * next + (i + reach) * step]!;
            n++;
          }
          if (i - reach - 1 >= 0) {
            sum -= from[line * next + (i - reach - 1) * step]!;
            n--;
          }
          if (i >= 0) to[line * next + i * step] = sum / n;
        }
      }
      from = to;
    }
  return { w, h, v: from };
}

/** Closed rings around everything from `level` up (marching squares), in places of the frame. What's inside lies to the right. */
export function rings({ w, h, v }: Field, level: number): Ring[] {
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : v[y * w + x]!);
  const next = new Map<string, { to: string; point: [number, number] }>();
  const cross = (x0: number, y0: number, x1: number, y1: number): [string, [number, number]] => {
    const [a, b] = [at(x0, y0), at(x1, y1)];
    const p = Math.max(0.001, Math.min(0.999, (level - a) / (b - a)));
    const first = x0 < x1 || y0 < y1;
    return [first ? `${x0},${y0},${x1},${y1}` : `${x1},${y1},${x0},${y0}`, [x0 + (x1 - x0) * p, y0 + (y1 - y0) * p]];
  };
  for (let y = -1; y < h; y++)
    for (let x = -1; x < w; x++) {
      const corners = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]] as const;
      const inside = corners.map(([i, j]) => at(i, j) >= level);
      if (inside.every((s) => s === inside[0])) continue;
      // Going round the square: where it comes in, and where it leaves next.
      const turns = corners.flatMap((c, k) => {
        const d = corners[(k + 1) % 4]!;
        return inside[k] === inside[(k + 1) % 4] ? [] : [{ enters: !inside[k], cross: cross(c[0], c[1], d[0], d[1]) }];
      });
      turns.forEach((t, k) => {
        if (!t.enters) return;
        const out = turns[(k + 1) % turns.length]!;
        next.set(out.cross[0], { to: t.cross[0], point: out.cross[1] });
      });
    }
  const found: Ring[] = [];
  for (const start of [...next.keys()]) {
    if (!next.has(start)) continue;
    const ring: Ring = [];
    let key = start;
    for (let step = next.get(key); step; step = next.get(key)) {
      next.delete(key);
      ring.push(step.point);
      key = step.to;
    }
    if (ring.length > 3) found.push([...ring, ring[0]!]);
  }
  return found;
}

const area = (r: Ring) => r.reduce((sum, p, i) => sum + (i ? r[i - 1]![0] * p[1] - p[0] * r[i - 1]![1] : 0), 0) / 2;

/** Whether a ring goes around a place. */
function within(r: Ring, x: number, y: number): boolean {
  let inside = false;
  for (let i = 1; i < r.length; i++) {
    const [[ax, ay], [bx, by]] = [r[i - 1]!, r[i]!];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

/** What lies in any of these rings, value by value: row by row, as asking `within` for each would take a second on a full map. */
function filled(list: readonly Ring[], w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (const r of list) {
    const rows = new Map<number, number[]>();
    for (let k = 1; k < r.length; k++) {
      const [[ax, ay], [bx, by]] = [r[k - 1]!, r[k]!];
      // The same edges as `within`: from the lower end on, without the upper.
      for (let y = Math.max(0, Math.ceil(Math.min(ay, by))); y < Math.min(h, Math.max(ay, by)); y++) {
        const x = ((bx - ax) * (y - ay)) / (by - ay) + ax;
        const row = rows.get(y);
        if (row) row.push(x);
        else rows.set(y, [x]);
      }
    }
    for (const [y, xs] of rows) {
      xs.sort((a, b) => a - b);
      for (let k = 1; k < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k - 1]!)); x < Math.min(w, xs[k]!); x++) out[y * w + x] = 1;
    }
  }
  return out;
}

/**
 * `likely` and `very` are lines with what they mean on their right. Where it's likely nearly everywhere there are none of
 * these but `dry`: a line around what is less likely, and its inside. `unknown` is where not enough radar looks.
 */
export type EdgeKind = "likely" | "very" | "dry" | "unknown";
const LEVELS = { likely: 4.5, very: 7.5 } as const;

/** Lines, what they fill, points for the words, middles of lone storms (`lone`), and what no radar sees. */
export type Edges = FeatureCollection<MultiLineString | Polygon | Point, { kind: EdgeKind | "lone"; /** At an official warning, which has to stand out: drawn faintly. */ soft?: boolean }>;
export const NO_EDGES: Edges = { type: "FeatureCollection", features: [] };

/** Drawn beyond the view on every side, in views. */
const ROOM = 0.3;
/** What to draw for a view: some room on every side of it. */
export function around({ west, south, east, north }: BBox, room = ROOM): BBox {
  const [w, h] = [(east - west) * room, (north - south) * room];
  return { west: west - w, south: south - h, east: east + w, north: north + h };
}
export const reaches = (drawn: BBox, view: BBox) => drawn.west <= view.west && drawn.east >= view.east && drawn.south <= view.south && drawn.north >= view.north;

/** What the forecast covers. */
const REACH: BBox = { west: GRID.west, north: GRID.north, east: GRID.west + GRID.cols * GRID.cell, south: GRID.north - GRID.rows * GRID.cell };
/** The parts of a box beyond it, hatched like the ones without radar: left bare they'd pass for dry. */
function beyond(box: BBox): Feature<Polygon, { kind: EdgeKind }>[] {
  const [south, north] = [Math.max(box.south, REACH.south), Math.min(box.north, REACH.north)];
  const parts: BBox[] = [
    { ...box, south: Math.max(box.south, REACH.north) },
    { ...box, north: Math.min(box.north, REACH.south) },
    { south, north, west: box.west, east: Math.min(box.east, REACH.west) },
    { south, north, west: Math.max(box.west, REACH.east), east: box.east },
  ];
  return parts
    .filter((p) => p.east > p.west && p.north > p.south)
    .map(({ west, south, east, north }) => ({ type: "Feature", properties: { kind: "unknown" }, geometry: { type: "Polygon", coordinates: [[[west, north], [east, north], [east, south], [west, south], [west, north]]] } }));
}

/** Words need this much ground around their middle, and are this far apart, as parts of what's on screen. */
const WORD_ROOM = 0.07;
const WORDS_APART = 0.3;
const WORDS = 6;

/** How far it is from each place to the nearest where it doesn't hold, in values: at most `most`. */
function depth(w: number, h: number, holds: (i: number) => boolean, most: number): Float32Array {
  const far = new Float32Array(w * h);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) far[i] = holds(i) ? Math.min(most, x ? far[i - 1]! + 1 : most, y ? far[i - w]! + 1 : most, x && y ? far[i - w - 1]! + 1.4 : most, y && x < w - 1 ? far[i - w + 1]! + 1.4 : most) : 0;
  for (let y = h - 1, i = w * h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--, i--) far[i] = Math.min(far[i]!, x < w - 1 ? far[i + 1]! + 1 : most, y < h - 1 ? far[i + w]! + 1 : most, x < w - 1 && y < h - 1 ? far[i + w + 1]! + 1.4 : most, y < h - 1 && x ? far[i + w - 1]! + 1.4 : most);
  return far;
}

/** Two lines nearer than this become one, the thick one. */
const CLOSE_PX = 14;

/** The parts of a box of the map in cells, `every` of them to a value. */
function frame(box: BBox) {
  const cut = (v: number, to: number) => Math.max(0, Math.min(to, v));
  const x0 = cut(Math.floor((box.west - GRID.west) / GRID.cell), GRID.cols);
  const x1 = cut(Math.ceil((box.east - GRID.west) / GRID.cell), GRID.cols);
  const y0 = cut(Math.floor((GRID.north - box.north) / GRID.cell), GRID.rows);
  const y1 = cut(Math.ceil((GRID.north - box.south) / GRID.cell), GRID.rows);
  const every = Math.max(1, Math.ceil(Math.max(x1 - x0, y1 - y0) / MOST));
  return { x0, y0, every, w: Math.floor((x1 - x0) / every), h: Math.floor((y1 - y0) / every) };
}

/**
 * A likely storm that is smaller than this on the screen, in pixels, has no line but a circle: one alone is still seen. The
 * circle is wider than what it stands for, so inside it a storm comes only 3 to 4 times in 10: its key says "maybe".
 */
const LINE_PX = 20;
/** How wide that circle is. As wide as the largest it stands for, it would promise too much for the small ones. */
export const CIRCLE_PX = 14;
/** Fewer cells than this don't make a storm. */
const STORM_CELLS = 4;
/** With more cells to a value than this (several states on a phone) single storms are lost between them. */
const STORMS_UP_TO = 4;

/** Storms aren't drawn on a map that shows this much: the words say to zoom in. */
export const tooWideForStorms = (view: BBox): boolean => frame(around(view)).every > STORMS_UP_TO;

/**
 * Where storms are likely, as a field that is 0.5 at its edge, and the middles of those too small for an edge (less than
 * `least` values across). `part`: the share of a value's cells where it's likely, `cells`: how many those are.
 */
function ringed(w: number, h: number, part: Float32Array, cells: Uint8Array, least: number): { field: Field; lone: [number, number][] } {
  // What hangs together counts as one storm.
  const seen = new Uint8Array(w * h);
  const lone: [number, number][] = [];
  const large = new Float32Array(w * h);
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || !cells[start]) continue;
    const open = [start];
    const all: number[] = [];
    let n = 0;
    let size = 0;
    seen[start] = 1;
    while (open.length) {
      const i = open.pop()!;
      all.push(i);
      n += cells[i]!;
      size += part[i]!;
      for (let y = Math.max(0, Math.floor(i / w) - 1); y <= Math.min(h - 1, Math.floor(i / w) + 1); y++)
        for (let x = Math.max(0, (i % w) - 1); x <= Math.min(w - 1, (i % w) + 1); x++) {
          const j = y * w + x;
          if (seen[j] || !cells[j]) continue;
          seen[j] = 1;
          open.push(j);
        }
    }
    if (n < STORM_CELLS) continue;
    if (size < (Math.PI / 4) * least ** 2) {
      const mean = (of: (i: number) => number) => all.reduce((sum, i) => sum + of(i), 0) / all.length;
      lone.push([mean((i) => i % w), mean((i) => Math.floor(i / w))]);
    } else for (const i of all) large[i] = part[i]!;
  }
  return { field: smooth({ w, h, v: large }, 1), lone };
}

/** What the lines go around in a box: rings with what they mean on their right, and the fields they were drawn from. */
export function areasFor(cells: Uint8Array, kind: NextHourKind, box: BBox, width = 400) {
  const f = frame(box);
  const { x0, y0, every, w, h } = f;
  const storms = kind === "storms";
  const chance = new Float32Array(w * h);
  const sure = new Uint8Array(w * h);
  const some = new Uint8Array(w * h);
  const unknown = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let sum = 0;
      let known = 0;
      for (let b = 0; b < every; b++)
        for (let a = 0; a < every; a++) {
          let v = half(cells[(y0 + y * every + b) * GRID.cols + x0 + x * every + a]!, kind);
          if (v >= UNKNOWN_FROM) continue;
          if (v === THERE) v = 10;
          sum += v;
          known++;
          if (v >= 5) some[i]!++;
          if (v >= 8) sure[i]!++;
        }
      chance[i] = known ? sum / known : 0;
      unknown[i] = known * 2 < every * every ? 1 : 0;
    }
  // The view's own width, in values: the box has room around it. What reaches past the map's end is as wide all the same.
  const across = (box.east - box.west) / (1 + 2 * ROOM) / GRID.cell / every;
  const field: Field = { w, h, v: chance };
  const none = w < 2 || h < 2 || (storms && every > STORMS_UP_TO);
  const least = Math.max(2, (LINE_PX / width) * across);
  const share = (n: Uint8Array) => Float32Array.from(n, (x) => x / every ** 2);
  const found = storms && !none ? ringed(w, h, share(some), some, least) : null;
  const fields = none ? null : found ? { likely: found.field, very: ringed(w, h, share(sure), sure, least).field } : { likely: smooth(field, Math.max(1, Math.round((across * EVEN) / 2))), very: null };
  // Islands and holes in rain that are too small to read only tangle the lines. A storm is what people look for: none is left out.
  const big = (r: Ring) => Math.abs(area(r)) >= (across * SMALLEST) ** 2 || (storms && area(r) > 0);
  const levels = storms ? { likely: 0.5, very: 0.5 } : LEVELS;
  const inside = {
    likely: (i: number) => !!fields && fields.likely.v[i]! >= levels.likely,
    very: (i: number) => !!fields && (fields.very ?? fields.likely).v[i]! >= levels.very,
  };
  return {
    ...f,
    unknown,
    across,
    inside,
    /** Storms too small for a line, and how wide the circle around each is, in values. */
    lone: found?.lone ?? [],
    circle: (CIRCLE_PX / width) * across,
    likely: fields ? rings(fields.likely, levels.likely).filter(big) : [],
    very: fields ? rings(fields.very ?? fields.likely, levels.very).filter(big) : [],
  };
}

/** From this share on, lines around "likely" say little: then only where it's less likely is marked. */
const NEARLY_ALL = 0.6;
/** Whether the map marks what is less likely instead: by the areas as they're drawn, in the view inside the box. */
function turned({ x0, y0, every, w, h, unknown, inside }: ReturnType<typeof areasFor>, kind: NextHourKind, box: BBox): boolean {
  if (kind === "storms") return false;
  const [mx, my] = [((box.east - box.west) * ROOM) / (1 + 2 * ROOM), ((box.north - box.south) * ROOM) / (1 + 2 * ROOM)];
  let [known, likely] = [0, 0];
  for (let y = 0, i = 0; y < h; y++) {
    const lat = GRID.north - (y0 + (y + 0.5) * every) * GRID.cell;
    for (let x = 0; x < w; x++, i++) {
      const lon = GRID.west + (x0 + (x + 0.5) * every) * GRID.cell;
      if (unknown[i] || lat <= box.south + my || lat >= box.north - my || lon <= box.west + mx || lon >= box.east - mx) continue;
      known++;
      if (inside.likely(i)) likely++;
    }
  }
  return known > 0 && likely / known > NEARLY_ALL;
}
/** For the key, which has to say what the map does: whether it marks what is less likely, and whether a part or all of it is without an estimate. */
export function keyFor(cells: Uint8Array, kind: NextHourKind, view: BBox): { less: boolean; blind: boolean; all: boolean } {
  const areas = areasFor(cells, kind, around(view));
  const { x0, y0, every, w, h, unknown } = areas;
  let [blind, seen] = [0, 0];
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      if (!inside(view, GRID.west + (x0 + (x + 0.5) * every) * GRID.cell, GRID.north - (y0 + (y + 0.5) * every) * GRID.cell)) continue;
      if (unknown[i]) blind++;
      else seen++;
    }
  return { less: turned(areas, kind, around(view)), blind: blind > 4 || beyond(view).length > 0, all: !seen };
}
const inside = (b: BBox, lon: number, lat: number) => lon > b.west && lon < b.east && lat > b.south && lat < b.north;

/** Lines this near to an official warning are drawn faintly, in pixels. */
const BY_WARNING_PX = 14;

/** What a word on the map has to keep off, and how large each is, in pixels. */
export interface WordRoom {
  sizes: Partial<Record<EdgeKind, readonly [w: number, h: number]>>;
  /** Parts of the view under cards, buttons and names. */
  covered: readonly BBox[];
  /** The official warnings' outlines. */
  warnings: readonly (readonly Position[])[];
  /** Other outlines: kept off where there's room elsewhere. */
  outlines: readonly (readonly Position[])[];
}
const NO_ROOM_TAKEN: WordRoom = { sizes: {}, covered: [], warnings: [], outlines: [] };
/** From a small storm area's middle to its word, beside the edge, in pixels. */
const BESIDE_PX = 12;

/**
 * What to draw in a box around the view. Only the drawing is simpler than the map: the sentence for a place reads the map
 * itself. `width`: the view's, in pixels. `avoid`: marks on the map that no word should lie on. A word that doesn't fit
 * whole goes elsewhere or away: the sentence says it anyway.
 */
export function edgesFor(cells: Uint8Array, kind: NextHourKind, box: BBox, width = 400, avoid: readonly LatLon[] = [], words: WordRoom = NO_ROOM_TAKEN): Edges {
  const areas = areasFor(cells, kind, box, width);
  const { x0, y0, every, w, h, unknown, across, inside } = areas;
  if (w < 2 || h < 2) return { type: "FeatureCollection", features: beyond(box) };
  const place = ([x, y]: [number, number]): Position => [GRID.west + (x0 + (x + 0.5) * every) * GRID.cell, GRID.north - (y0 + (y + 0.5) * every) * GRID.cell];
  const at = (lon: number, lat: number): [number, number] => [((lon - GRID.west) / GRID.cell - x0) / every - 0.5, ((GRID.north - lat) / GRID.cell - y0) / every - 0.5];
  const [mx, my] = [((box.east - box.west) * ROOM) / (1 + 2 * ROOM), ((box.north - box.south) * ROOM) / (1 + 2 * ROOM)];
  const [left, top] = at(box.west + mx, box.north - my);
  const [right, bottom] = at(box.east - mx, box.south + my);
  const inView = (i: number) => i % w > left && i % w < right && Math.floor(i / w) > top && Math.floor(i / w) < bottom;

  const nearlyAll = turned(areas, kind, box);

  // Two lines close together read as one: there only the thick one stays.
  const very = nearlyAll ? [] : areas.very;
  const reach = (CLOSE_PX / width) * across;
  const toVery = depth(w, h, (i) => nearlyAll || !inside.very(i), reach + 2);
  const apart = ([x, y]: [number, number]) => {
    const i = Math.max(0, Math.min(h - 1, Math.round(y))) * w + Math.max(0, Math.min(w - 1, Math.round(x)));
    return !very.length || toVery[i]! >= reach;
  };
  const pieces = (r: Ring): Ring[] => {
    const start = r.findIndex((p) => !apart(p));
    if (start < 0) return [r];
    const out: Ring[] = [[]];
    for (const p of [...r.slice(start, -1), ...r.slice(0, start + 1)]) if (apart(p)) out.at(-1)!.push(p);
      else if (out.at(-1)!.length) out.push([]);
    // Too short to be read as a line.
    return out.filter((piece) => piece.length > across * SMALLEST * 2);
  };

  /** Where no word may lie: 1 on a mark, a card or a warning's outline, 2 on another outline. */
  const taken = new Uint8Array(w * h);
  const take = (x: number, y: number, as: 1 | 2) => {
    const [a, b] = [Math.round(x), Math.round(y)];
    if (a >= 0 && a < w && b >= 0 && b < h && taken[b * w + a] !== 1) taken[b * w + a] = as;
  };
  for (const { lat, lon } of avoid) take(...at(lon, lat), 1);
  for (const [x, y] of areas.lone) take(x, y, 1);
  for (const c of words.covered) {
    const [[a, b], [c1, d]] = [at(c.west, c.north), at(c.east, c.south)];
    for (let y = Math.max(0, Math.floor(b)); y <= Math.min(h - 1, d); y++) for (let x = Math.max(0, Math.floor(a)); x <= Math.min(w - 1, c1); x++) take(x, y, 1);
  }
  for (const [list, as] of [[words.warnings, 1], [words.outlines, 2]] as const)
    for (const ring of list)
      for (let k = 1; k < ring.length; k++) {
        const [a, b] = [at(ring[k - 1]![0]!, ring[k - 1]![1]!), at(ring[k]![0]!, ring[k]![1]!)];
        if (Math.max(a[0], b[0]) < 0 || Math.min(a[0], b[0]) > w || Math.max(a[1], b[1]) < 0 || Math.min(a[1], b[1]) > h) continue;
        const steps = Math.min(4 * (w + h), Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])))) || 1;
        for (let s = 0; s <= steps; s++) take(a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps, as);
      }
  const px = across / width;
  // Inside a warning and beside its outline.
  const close = BY_WARNING_PX * px;
  const official = words.warnings.flatMap((ring) => {
    const r = ring.map(([lon, lat]) => at(lon!, lat!));
    const [x0, y0, x1, y1] = r.reduce(([a, b, c, d], [x, y]) => [Math.min(a, x), Math.min(b, y), Math.max(c, x), Math.max(d, y)] as const, [Infinity, Infinity, -Infinity, -Infinity] as readonly [number, number, number, number]);
    return x1 + close < 0 || x0 - close > w || y1 + close < 0 || y0 - close > h ? [] : [{ r, x0: x0 - close, y0: y0 - close, x1: x1 + close, y1: y1 + close }];
  });
  const byWarning = ([x, y]: [number, number]) =>
    official.some(
      ({ r, ...b }) =>
        x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1 &&
        (within(r, x, y) ||
        r.some(([bx, by], k) => {
          if (!k) return false;
          const [ax, ay] = r[k - 1]!;
          const along = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
          return Math.hypot(x - ax - along * (bx - ax), y - ay - along * (by - ay)) < close;
        })),
    );
  /** Lines, cut where they come to a warning. */
  const line = (kind: EdgeKind, lines: Ring[]): Edges["features"] => {
    const parts: [clear: Ring[], soft: Ring[]] = [[], []];
    for (const r of lines) {
      let was = -1;
      for (const [k, p] of r.entries()) {
        const now = byWarning(p) ? 1 : 0;
        if (now !== was) parts[now].push(k ? [r[k - 1]!] : []);
        parts[now].at(-1)!.push(p);
        was = now;
      }
    }
    return parts.map((rings, soft) => ({ type: "Feature", properties: { kind, soft: !!soft }, geometry: { type: "MultiLineString", coordinates: rings.filter((r) => r.length > 1).map((r) => r.map(place)) } }));
  };
  const narrow = Math.cos((((box.north + box.south) / 2) * Math.PI) / 180);
  /** Half a word's size, in values. */
  const halfSize = (of: EdgeKind): [number, number] => [((words.sizes[of]?.[0] ?? 0) / 2) * px, ((words.sizes[of]?.[1] ?? 0) / 2) * px * narrow];
  const written: { x: number; y: number; a: number; b: number }[] = [];
  const fits = (x: number, y: number, [a, b]: [number, number], strict: boolean): boolean => {
    if (x - a < left || x + a > right || y - b < top || y + b > bottom) return false;
    if (written.some((o) => Math.abs(o.x - x) < o.a + a && Math.abs(o.y - y) < o.b + b)) return false;
    for (let j = Math.max(0, Math.floor(y - b)); j <= Math.min(h - 1, Math.ceil(y + b)); j++) for (let i = Math.max(0, Math.floor(x - a)); i <= Math.min(w - 1, Math.ceil(x + a)); i++) if (taken[j * w + i] === 1 || (strict && taken[j * w + i])) return false;
    return true;
  };
  /** Words in the middle of what they say, or beside it where that is small (storms). */
  const say = (kind: EdgeKind, holds: (i: number) => boolean, room = WORD_ROOM, beside = false): Feature<Point, { kind: EdgeKind }>[] => {
    const deep = depth(w, h, (i) => holds(i) && (kind === "unknown" || !unknown[i]) && inView(i), across);
    const size = halfSize(kind);
    const spots = [...deep.keys()].filter((i) => deep[i]! >= across * room).sort((a, b) => deep[b]! - deep[a]!);
    const found: { from: number; x: number; y: number }[] = [];
    for (const strict of [true, false]) {
      if (found.length) break;
      for (const i of spots) {
        if (found.length >= WORDS) break;
        const [x, y] = [i % w, Math.floor(i / w)];
        if (!found.every((f) => Math.hypot(x - (f.from % w), y - Math.floor(f.from / w)) >= across * WORDS_APART)) continue;
        const [dx, dy] = [size[0] + deep[i]! + BESIDE_PX * px, size[1] + (deep[i]! + BESIDE_PX * px)];
        const spot = (beside ? [[x, y - dy], [x, y + dy], [x - dx, y], [x + dx, y]] : [[x, y]]).find(([a, b]) => fits(a!, b!, size, strict));
        if (!spot) continue;
        found.push({ from: i, x: spot[0]!, y: spot[1]! });
        written.push({ x: spot[0]!, y: spot[1]!, a: size[0], b: size[1] });
      }
    }
    return found.map(({ x, y }) => ({ type: "Feature", properties: { kind }, geometry: { type: "Point", coordinates: place([x, y]) } }));
  };
  const edges = areas.likely;
  // "Less likely" only where a line shows how far: a patch too small for one has no word either.
  // A ring's own side is on its right: around an area its surface comes out above 0, around a hole below.
  const [ground, holes] = nearlyAll ? [filled(edges.filter((r) => area(r) > 0), w, h), filled(edges.filter((r) => area(r) < 0), w, h)] : [];
  const outside = (i: number) => !!holes?.[i] || !ground?.[i];
  // A storm's area may be small, and has its word too.
  const storms = kind === "storms";
  const small = storms ? 0.02 : WORD_ROOM;
  const dry = (i: number) => !unknown[i] && !inside.likely(i) && outside(i);
  const said = nearlyAll ? [...say("dry", dry, WORD_ROOM / 3), ...say("likely", inside.likely)] : [...say("very", inside.very, small, storms), ...say("likely", (i) => inside.likely(i) && !inside.very(i), small, storms)];
  said.push(...say("unknown", (i) => !!unknown[i]));
  const lone = areas.lone.map((p): Feature<Point, { kind: "lone"; soft: boolean }> => ({ type: "Feature", properties: { kind: "lone", soft: byWarning(p) }, geometry: { type: "Point", coordinates: place(p) } }));
  /** Rows of values as boxes, for what is filled. */
  const boxes = (kind: EdgeKind, holds: (i: number) => boolean) => {
    const out: Feature<Polygon, { kind: EdgeKind }>[] = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (!holds(y * w + x)) continue;
        const from = x;
        while (x < w && holds(y * w + x)) x++;
        const corner = (a: number, b: number) => place([a - 0.5, b - 0.5]);
        out.push({ type: "Feature", properties: { kind }, geometry: { type: "Polygon", coordinates: [[corner(from, y), corner(x, y), corner(x, y + 1), corner(from, y + 1), corner(from, y)]] } });
      }
    return out;
  };
  return {
    type: "FeatureCollection",
    features: [...said, ...lone, ...(nearlyAll ? [...boxes("dry", dry), ...line("dry", edges)] : [...line("likely", edges.flatMap(pieces)), ...line("very", very)]), ...boxes("unknown", (i) => !!unknown[i]), ...beyond(box)],
  };
}
