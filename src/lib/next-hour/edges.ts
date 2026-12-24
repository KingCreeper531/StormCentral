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

/** `likely` and `very` are lines with what they mean on their right (where it's likely nearly everywhere: with what is less likely); `unknown` is where not enough radar looks. */
export type EdgeKind = "likely" | "very" | "unknown";
const LEVELS = { likely: 4.5, very: 7.5 } as const;

/** Lines, points for the words (`dry`: where it's less likely), middles of lone storms (`lone`), and what no radar sees. */
export type Edges = FeatureCollection<MultiLineString | Polygon | Point, { kind: EdgeKind | "dry" | "lone" }>;
export const NO_EDGES: Edges = { type: "FeatureCollection", features: [] };

/** Drawn beyond the view on every side, in views. */
const ROOM = 0.3;
/** What to draw for a view: some room on every side of it. */
export function around({ west, south, east, north }: BBox, room = ROOM): BBox {
  const [w, h] = [(east - west) * room, (north - south) * room];
  return { west: west - w, south: south - h, east: east + w, north: north + h };
}
export const reaches = (drawn: BBox, view: BBox) => drawn.west <= view.west && drawn.east >= view.east && drawn.south <= view.south && drawn.north >= view.north;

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

/** From this share on, lines around "likely" say little: then only the edge of where it's less likely is drawn. */
export const NEARLY_ALL = 0.6;

/** The share of a view where it's likely, of what radars see; rain that was there already counts. */
export function likelyShare(cells: Uint8Array, kind: NextHourKind, view: BBox): number {
  if (kind === "storms") return 0;
  const { x0, y0, every, w, h } = frame(view);
  let [known, likely] = [0, 0];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = half(cells[(y0 + y * every) * GRID.cols + x0 + x * every]!, kind);
      if (v >= UNKNOWN_FROM) continue;
      known++;
      if (v >= 5) likely++;
    }
  return known ? likely / known : 0;
}

/** A likely storm that is smaller than this on the screen, in pixels, has no line but a circle: one alone is still seen. */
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

/**
 * What to draw in a box around the view. Only the drawing is simpler than the map: the sentence for a place reads the map
 * itself. `width`: the view's, in pixels. `avoid`: marks on the map that no word should lie on.
 */
export function edgesFor(cells: Uint8Array, kind: NextHourKind, box: BBox, width = 400, avoid: readonly LatLon[] = []): Edges {
  const areas = areasFor(cells, kind, box, width);
  const { x0, y0, every, w, h, unknown, across, inside } = areas;
  if (w < 2 || h < 2) return NO_EDGES;
  const place = ([x, y]: [number, number]): Position => [GRID.west + (x0 + (x + 0.5) * every) * GRID.cell, GRID.north - (y0 + (y + 0.5) * every) * GRID.cell];
  const inView = (i: number) => {
    const [lon, lat] = place([i % w, Math.floor(i / w)]) as [number, number];
    const [mx, my] = [((box.east - box.west) * ROOM) / (1 + 2 * ROOM), ((box.north - box.south) * ROOM) / (1 + 2 * ROOM)];
    return lon > box.west + mx && lon < box.east - mx && lat > box.south + my && lat < box.north - my;
  };

  let [known, likelyHere] = [0, 0];
  for (let i = 0; i < w * h; i++)
    if (!unknown[i] && inView(i)) {
      known++;
      if (inside.likely(i)) likelyHere++;
    }
  const nearlyAll = kind === "rain" && known > 0 && likelyHere / known > NEARLY_ALL;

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
  const line = (kind: EdgeKind, lines: Ring[]): Feature<MultiLineString, { kind: EdgeKind }> => ({ type: "Feature", properties: { kind }, geometry: { type: "MultiLineString", coordinates: lines.map((r) => r.map(place)) } });

  const taken = new Uint8Array(w * h);
  for (const { lat, lon } of avoid) {
    const [x, y] = [Math.floor(((lon - GRID.west) / GRID.cell - x0) / every), Math.floor(((GRID.north - lat) / GRID.cell - y0) / every)];
    if (x >= 0 && x < w && y >= 0 && y < h) taken[y * w + x] = 1;
  }
  const words = (kind: EdgeKind | "dry", holds: (i: number) => boolean, room = WORD_ROOM): Feature<Point, { kind: EdgeKind | "dry" }>[] => {
    const deep = depth(w, h, (i) => holds(i) && !unknown[i] && !taken[i] && inView(i), across);
    const found: number[] = [];
    while (found.length < WORDS) {
      let best = -1;
      deep.forEach((d, i) => {
        if (d >= across * room && d > (deep[best] ?? 0) && found.every((f) => Math.hypot((i % w) - (f % w), Math.floor(i / w) - Math.floor(f / w)) >= across * WORDS_APART)) best = i;
      });
      if (best < 0) break;
      found.push(best);
    }
    return found.map((i) => ({ type: "Feature", properties: { kind }, geometry: { type: "Point", coordinates: place([i % w, Math.floor(i / w)]) } }));
  };
  const edges = areas.likely;
  // "Less likely" only where a line shows how far: a patch too small for one has no word either.
  const outside = (i: number) => {
    const [x, y] = [i % w, Math.floor(i / w)];
    // A ring's own side is on its right: around an area its surface comes out above 0, around a hole below.
    return edges.some((r) => area(r) < 0 && within(r, x, y)) || !edges.some((r) => area(r) > 0 && within(r, x, y));
  };
  // A storm's area may be small, and has its word too.
  const small = kind === "storms" ? 0.02 : WORD_ROOM;
  const said = nearlyAll ? [...words("dry", (i) => !inside.likely(i) && outside(i), WORD_ROOM / 3), ...words("likely", inside.likely)] : [...words("very", inside.very, small), ...words("likely", (i) => inside.likely(i) && !inside.very(i), small)];
  const lone = areas.lone.map((p): Feature<Point, { kind: "lone" }> => ({ type: "Feature", properties: { kind: "lone" }, geometry: { type: "Point", coordinates: place(p) } }));
  // Rows of cells without radar, as boxes: hatched, so their outline doesn't matter.
  const blind: Feature<Polygon, { kind: EdgeKind }>[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!unknown[y * w + x]) continue;
      const from = x;
      while (x < w && unknown[y * w + x]) x++;
      const corner = (a: number, b: number) => place([a - 0.5, b - 0.5]);
      blind.push({ type: "Feature", properties: { kind: "unknown" }, geometry: { type: "Polygon", coordinates: [[corner(from, y), corner(x, y), corner(x, y + 1), corner(from, y + 1), corner(from, y)]] } });
    }
  return { type: "FeatureCollection", features: [...said, ...lone, line("likely", nearlyAll ? edges.map((r) => r.toReversed()) : edges.flatMap(pieces)), line("very", very), ...blind] };
}
