/**
 * Where things go on the on-air map, in the picture's own pixels: the box that
 * keeps off the storm, the view that shows the whole leading warning beside
 * it, the towns' names and the tag of our estimate. Pure; positions come in
 * projected.
 */
import { latFromMercatorY, mercatorY, type LatLon, type PolygonalGeometry } from "../geo";

export type Point = readonly [x: number, y: number];
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
export const grown = (r: Rect, by: number): Rect => ({ x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by });

/** Points along a closed outline, close enough together that nothing slips between them. */
function along(ring: readonly Point[], step = 14): Point[] {
  return ring.flatMap((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    return Array.from({ length: n }, (_, k): Point => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  });
}
const within = (r: Rect, [x, y]: Point) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
/** How much of an outline a rectangle covers, 0 to 1. */
const covered = (r: Rect, points: readonly Point[]) => (points.length ? points.filter((p) => within(r, p)).length / points.length : 0);

function insideRing(ring: readonly Point[], [x, y]: Point): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

// ── The box ─────────────────────────────────────────────────────────────────

export type BoxAt = "bottom" | "top";

/**
 * Whether the warning's box sits at the bottom or the top. At the bottom,
 * unless it would lie over more of the leading storm there. Moving costs the
 * viewer's eye something, so it stays where it is until that's clearly better.
 */
export function boxSide({ outline, bottom, top, before = "bottom" }: { outline: readonly Point[]; bottom: Rect; top: Rect; before?: BoxAt }): BoxAt {
  const points = along(outline);
  const under = { bottom: covered(bottom, points), top: covered(top, points) };
  const other = before === "bottom" ? "top" : "bottom";
  if (under[before] <= (before === "bottom" ? 0.12 : 0.02) && !(before === "top" && under.bottom === 0)) return before;
  return under[other] < under[before] - 0.08 || (other === "bottom" && under.bottom === 0) ? other : before;
}

// ── The view ────────────────────────────────────────────────────────────────

const WORLD = 512;
const toX = (lon: number) => (lon + 180) / 360;
const toY = (lat: number) => 0.5 - mercatorY(lat) / (2 * Math.PI);

export interface AirView {
  center: LatLon;
  zoom: number;
}

/** The closest and the widest a leading warning is shown. */
const NEAREST = 9.6;
const WIDEST = 5.5;

/**
 * The view that shows the whole leading warning (and the storm's way) in the
 * part of the picture the words leave free. `free` and the window's size are
 * in the map's own pixels.
 */
export function leadView({ area, points = [], free, width, height }: { area: PolygonalGeometry; points?: readonly LatLon[]; free: Rect; width: number; height: number }): AirView | null {
  const rings = area.type === "Polygon" ? [area.coordinates[0] ?? []] : area.coordinates.map((p) => p[0] ?? []);
  const all = [...rings.flat().map(([lon, lat]) => [toX(lon!), toY(lat!)] as const), ...points.map((p) => [toX(p.lon), toY(p.lat)] as const)];
  if (!all.length || free.w < 40 || free.h < 40) return null;
  const x0 = Math.min(...all.map((p) => p[0]));
  const x1 = Math.max(...all.map((p) => p[0]));
  const y0 = Math.min(...all.map((p) => p[1]));
  const y1 = Math.max(...all.map((p) => p[1]));
  // Across the date line the numbers say nothing useful.
  if (x1 - x0 > 0.5) return null;
  const world = Math.min(free.w / Math.max(x1 - x0, 1e-9), free.h / Math.max(y1 - y0, 1e-9));
  const zoom = Math.min(NEAREST, Math.max(WIDEST, Math.log2(world / WORLD)));
  const px = WORLD * 2 ** zoom;
  // The warning's middle goes to the free part's middle; the camera looks at the window's.
  const cx = (x0 + x1) / 2 - (free.x + free.w / 2 - width / 2) / px;
  const cy = (y0 + y1) / 2 - (free.y + free.h / 2 - height / 2) / px;
  return { center: { lon: cx * 360 - 180, lat: latFromMercatorY((0.5 - cy) * 2 * Math.PI) }, zoom };
}

// ── The names ───────────────────────────────────────────────────────────────

export interface TownIn {
  name: string;
  at: Point;
  /** In the leading warning: larger letters. */
  main: boolean;
  /** Smaller comes first: 0 city, 1 town, 2 village. */
  size: number;
}
export interface TownOut extends TownIn {
  side: "right" | "left" | "above" | "below";
  /** The name's box. */
  box: Rect;
}

/** Letters, the dot's radius and the space between the two, in the picture's pixels. */
export const TOWN = { main: { font: 42, dot: 12 }, other: { font: 30, dot: 7 }, gap: 12 } as const;

export function townBox(at: Point, main: boolean, width: number, side: TownOut["side"]): Rect {
  const { font, dot } = main ? TOWN.main : TOWN.other;
  const h = font * 1.1;
  const [x, y] = at;
  if (side === "right") return { x: x + dot + TOWN.gap, y: y - h / 2, w: width, h };
  if (side === "left") return { x: x - dot - TOWN.gap - width, y: y - h / 2, w: width, h };
  return { x: x - width / 2, y: side === "above" ? y - dot - 6 - h : y + dot + 6, w: width, h };
}

export interface LabelInput {
  towns: readonly TownIn[];
  width: number;
  height: number;
  /** What the picture's own words cover, and the estimate's arrow and tag. */
  taken: readonly Rect[];
  /** The leading warning's outline: a name keeps off the line where it can. */
  outline?: readonly Point[];
  measure: (text: string, font: number, main: boolean) => number;
  /** How many names at most. */
  max?: number;
}

const SIDES = ["right", "left", "above", "below"] as const;
/** Leaving a large name out costs more than any spot for it, and the first ones most of all. */
const LEFT_OUT = [8000, 4000, 2000, 1000] as const;

/** The towns whose names fit without touching each other or the picture's words: the leading warning's own first, then the larger ones. */
export function placeTowns({ towns, width, height, taken, outline = [], measure, max = 16 }: LabelInput): TownOut[] {
  const line = along(outline);
  const markOf = ({ at: [x, y], main }: TownIn): Rect => {
    const r = (main ? TOWN.main : TOWN.other).dot + 3;
    return { x: x - r, y: y - r, w: 2 * r, h: 2 * r };
  };
  const onMap = ({ at: [x, y] }: TownIn) => x >= 24 && y >= 24 && x <= width - 24 && y <= height - 24;
  /** Where a town's name could go beside what's there already, the best spot first; none where even its dot has no room. */
  const spots = (t: TownIn, out: readonly TownOut[]): (TownOut & { cost: number })[] => {
    const mark = markOf(t);
    if (!onMap(t) || taken.some((r) => overlap(r, mark) > 0) || out.some((o) => overlap(o.box, mark) > 0 || overlap(markOf(o), mark) > 0)) return [];
    const w = measure(t.name, (t.main ? TOWN.main : TOWN.other).font, t.main);
    return SIDES.flatMap((side, i) => {
      const box = townBox(t.at, t.main, w, side);
      if (box.x < 16 || box.y < 10 || box.x + box.w > width - 16 || box.y + box.h > height - 10) return [];
      const roomy = grown(box, 6);
      if (taken.some((r) => overlap(r, roomy) > 0) || out.some((o) => overlap(o.box, roomy) > 0 || overlap(markOf(o), roomy) > 0)) return [];
      return [{ ...t, side, box, cost: line.filter((p) => within(roomy, p)).length * 2 + i * 0.5 }];
    }).sort((a, b) => a.cost - b.cost);
  };

  const order = [...towns].sort((a, b) => Number(b.main) - Number(a.main) || a.size - b.size || a.name.localeCompare(b.name));
  // The few large names are tried together, so the first one doesn't push the next onto the warning's outline.
  const large = order.filter((t) => t.main).slice(0, LEFT_OUT.length);
  const together = (i: number, out: readonly TownOut[], cost: number): { out: readonly TownOut[]; cost: number } => {
    const t = large[i];
    if (!t) return { out, cost };
    let best = together(i + 1, out, cost + LEFT_OUT[i]!);
    for (const s of spots(t, out)) {
      if (cost + s.cost >= best.cost) break;
      const next = together(i + 1, [...out, s], cost + s.cost);
      if (next.cost < best.cost) best = next;
    }
    return best;
  };
  const out: TownOut[] = [...together(0, [], 0).out];
  for (const t of order.filter((x) => !large.includes(x))) {
    if (out.length >= max) break;
    const spot = spots(t, out)[0];
    if (spot) out.push(spot);
  }
  return out.map(({ name, at, main, size, side, box }) => ({ name, at, main, size, side, box }));
}

// ── The estimate's tag ──────────────────────────────────────────────────────

export interface TagInput {
  /** The arrow, from the storm to the town. */
  from: Point;
  to: Point;
  size: { w: number; h: number };
  width: number;
  height: number;
  taken: readonly Rect[];
  /** The leading warning first, then the others. */
  outlines: readonly (readonly Point[])[];
}

/**
 * Where the estimate's tag goes: outside the warnings, as near the arrow as it
 * can and rather ahead of the storm than behind it, where the rain is. Null
 * when there's no room for it.
 */
export function placeTag({ from, to, size, width, height, taken, outlines }: TagInput): (Rect & { hook: Point; mid: Point; /** Its line crosses no words. */ clear: boolean }) | null {
  const mid: Point = [from[0] + (to[0] - from[0]) * 0.45, from[1] + (to[1] - from[1]) * 0.45];
  const len = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  const ahead: Point = [(to[0] - from[0]) / len, (to[1] - from[1]) / len];
  const [lead = [], ...others] = outlines;
  const leadLine = along(lead, 24);
  const otherLines = others.map((o) => along(o, 24));
  const arrow: Rect = { x: Math.min(from[0], to[0]) - 24, y: Math.min(from[1], to[1]) - 24, w: Math.abs(to[0] - from[0]) + 48, h: Math.abs(to[1] - from[1]) + 48 };
  const crosses = (hook: Point) => {
    const n = Math.max(1, Math.ceil(Math.hypot(hook[0] - mid[0], hook[1] - mid[1]) / 12));
    for (let k = 0; k <= n; k++) {
      const p: Point = [mid[0] + ((hook[0] - mid[0]) * k) / n, mid[1] + ((hook[1] - mid[1]) * k) / n];
      if (Math.hypot(p[0] - to[0], p[1] - to[1]) < 34 || taken.some((q) => within(grown(q, 10), p))) return true;
    }
    return false;
  };
  // The line joins the side that faces the arrow, at the nearest of three points it can reach without crossing words.
  const hookOf = (r: Rect): { hook: Point; clear: boolean } => {
    const dx = mid[0] - (r.x + r.w / 2);
    const dy = mid[1] - (r.y + r.h / 2);
    const upright = Math.abs(dy) > r.h / 2 && Math.abs(dy) * r.w > Math.abs(dx) * r.h * 0.5;
    const hooks = upright
      ? [0.15, 0.5, 0.85].map((f): Point => [r.x + f * r.w, dy < 0 ? r.y : r.y + r.h]).sort((a, b) => Math.abs(a[0] - mid[0]) - Math.abs(b[0] - mid[0]))
      : [[dx < 0 ? r.x : r.x + r.w, r.y + r.h / 2] as Point];
    const free = hooks.find((h) => !crosses(h));
    return { hook: free ?? hooks[0]!, clear: !!free };
  };
  let best: { r: Rect; cost: number } | null = null;
  for (let y = 40; y + size.h <= height - 40; y += 20) {
    for (let x = 48; x + size.w <= width - 48; x += 24) {
      const r = { x, y, ...size };
      const roomy = grown(r, 16);
      if (overlap(arrow, roomy) > 0 || taken.some((q) => overlap(q, roomy) > 0)) continue;
      const cx = x + size.w / 2;
      const cy = y + size.h / 2;
      const d = Math.hypot(Math.max(0, Math.abs(cx - mid[0]) - size.w / 2), Math.max(0, Math.abs(cy - mid[1]) - size.h / 2));
      const facing = ((cx - mid[0]) * ahead[0] + (cy - mid[1]) * ahead[1]) / (Math.hypot(cx - mid[0], cy - mid[1]) || 1);
      let cost = d - facing * 60;
      const centre: Point = [cx, cy];
      if (leadLine.some((p) => within(roomy, p)) || insideRing(lead, centre)) cost += 900;
      for (const [i, line] of otherLines.entries()) if (line.some((p) => within(roomy, p)) || insideRing(others[i]!, centre)) cost += 260;
      if (best && cost >= best.cost) continue;
      if (!hookOf(r).clear) cost += 700;
      if (!best || cost < best.cost) best = { r, cost };
    }
  }
  if (!best) return null;
  const { r } = best;
  return { ...r, ...hookOf(r), mid };
}
