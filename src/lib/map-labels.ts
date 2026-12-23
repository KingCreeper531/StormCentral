/**
 * Where a storm's label goes on the map: on empty map beside the warning, with a thin line to the storm, so no words
 * cover the storm, the warning area, the place or anything lying over the map. Worked out in screen pixels from a
 * still picture of the map; the map asks again when it comes to rest, never while it moves. Pure.
 *
 * Each label is tried at its full size and, where that has no room, as a shorter one; then as a tag right beside the
 * storm (the time alone, on a solid chip, the only form allowed over the warning area); then left out, since the
 * column beside the map says the same.
 */
export interface Pt {
  x: number;
  y: number;
}
export interface Rect extends Pt {
  w: number;
  h: number;
}
export interface Size {
  w: number;
  h: number;
  /** How far down the box a line from the side should end: the round sign's middle. Half the height if left out. */
  signY?: number;
}
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** What to try, best first. */
export const LABEL_FORMS = ["full", "short", "tag"] as const;
export type LabelForm = (typeof LABEL_FORMS)[number];
export type LabelSide = "left" | "right" | "above" | "below";

export interface LabelAsk {
  id: string;
  /** The arrow: where it starts, the storm now, and its tip. */
  tail: Pt;
  dot: Pt;
  head: Pt;
  /** Something larger stands where the arrow starts (a rotation triangle): lines stop this far from it, and a tag stands off by as much. */
  tailGap?: number;
  /** The label's size in each form it has. */
  sizes: Partial<Record<LabelForm, Size>>;
}

export interface LabelScene {
  width: number;
  height: number;
  /** The map's edges covered by the column, the player, the sheet… */
  padding?: Partial<Insets>;
  /** Cards and buttons lying over the map. */
  blocks?: readonly Rect[];
  /** The warning area's rings. */
  area?: readonly (readonly Pt[])[];
  /** In order of importance. */
  marks: readonly LabelAsk[];
  /** The place marker's disc and its name. */
  place?: { at: Pt; r: number; name?: Rect | null } | null;
  /** Other marks (reports): covered only when there's nowhere better. */
  soft?: readonly Pt[];
  /** Where the labels are now, so one that's still fine stays where it is. */
  prev?: readonly LabelSpot[];
}

export interface LabelSpot {
  id: string;
  form: LabelForm;
  side: LabelSide;
  box: Rect;
  /** The line from the label to the arrow; a tag stands right beside it and has none. */
  leader: { from: Pt; to: Pt } | null;
}

/** Room kept between a label and … */
const EDGE = 12; // the edge of the free map
const AREA_GAP = 10; // the warning's outline
const BLOCK_GAP = 10; // cards and buttons
const ARROW_GAP = 14; // the arrows (half their width included)
const LABEL_GAP = 12; // each other
const PLACE_GAP = 8; // the place marker and its name
const LEADER_GAP = 5; // the line's end and the words
const MIN_LEADER = 16;

/** What a worse form costs, in pixels of leader line it's worth to avoid it. */
const FORM_COST: Record<LabelForm, number> = { full: 0, short: 90, tag: 600 };
const NO_LABEL_COST = 1500;
/** Beside the storm reads best, as it does on paper maps. */
const ABOVE_BELOW_COST = 110;
const CROSS_ARROW_COST = 260;
const CROSS_LINE_COST = 420;
const CROSS_PLACE_COST = 420;
const SOFT_COST = 140;
/** A line over a report's sign, or nearly. */
const CROSS_SOFT_COST = 70;
const SOFT_R = 15;
/** A label already on the map stays unless another spot is this much better. */
const STAY_BONUS = 120;
/** Candidates kept per label, and combinations carried from label to label. */
const KEEP = 36;
const BEAM = 160;

const inflate = (r: Rect, by: number): Rect => ({ x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by });
export const rectsOverlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inRect = (p: Pt, r: Rect) => p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h;
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

const turn = (a: Pt, b: Pt, c: Pt) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
/** Whether two segments cross (touching ends don't count). */
export function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const s1 = turn(a, b, c) * turn(a, b, d);
  const s2 = turn(c, d, a) * turn(c, d, b);
  return s1 < 0 && s2 < 0;
}

/** Whether a segment passes through a box (or lies in it). Asked thousands of times per map, so it makes no objects. */
export function segmentHitsRect(a: Pt, b: Pt, r: Rect): boolean {
  const right = r.x + r.w;
  const bottom = r.y + r.h;
  // Nearly every pair: the whole segment is on one side of the box.
  if ((a.x <= r.x && b.x <= r.x) || (a.x >= right && b.x >= right) || (a.y <= r.y && b.y <= r.y) || (a.y >= bottom && b.y >= bottom)) return false;
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx !== 0) {
    const u = (r.x - a.x) / dx;
    const v = (right - a.x) / dx;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  if (dy !== 0) {
    const u = (r.y - a.y) / dy;
    const v = (bottom - a.y) / dy;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 < t1;
}

export function inRing(p: Pt, ring: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** A ring ready for many tests: its box, and none of the points that sit on top of each other at this zoom. */
interface AreaRing {
  pts: Pt[];
  box: Rect;
}
function areaRings(rings: readonly (readonly Pt[])[]): AreaRing[] {
  const out: AreaRing[] = [];
  for (const ring of rings) {
    const pts: Pt[] = [];
    for (const p of ring) {
      const last = pts.at(-1);
      if (Number.isFinite(p.x) && Number.isFinite(p.y) && (!last || dist(last, p) >= 2)) pts.push(p);
    }
    if (pts.length < 3) continue;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    out.push({ pts, box: { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y } });
  }
  return out;
}
function rectHitsRing(r: Rect, ring: AreaRing): boolean {
  if (!rectsOverlap(r, ring.box)) return false;
  if (inRing({ x: r.x, y: r.y }, ring.pts) || inRing({ x: r.x + r.w / 2, y: r.y + r.h / 2 }, ring.pts)) return true;
  return ring.pts.some((p, i) => segmentHitsRect(p, ring.pts[(i + 1) % ring.pts.length]!, r));
}
export const rectHitsArea = (r: Rect, area: readonly (readonly Pt[])[]) => areaRings(area).some((ring) => rectHitsRing(r, ring));

interface Spot extends LabelSpot {
  cost: number;
}

/** Everything the candidates are checked against. */
interface Field {
  free: Rect;
  area: AreaRing[];
  blocks: Rect[];
  arrows: { id: string; a: Pt; b: Pt }[];
  place: Rect[];
  /** Other marks that a label or its line could reach, each with the box a line should keep out of. */
  soft: { at: Pt; box: Rect }[];
}

/** The map that's left to stand on: the whole of it, less the covered edges and a margin. */
export function freeRect(scene: Pick<LabelScene, "width" | "height" | "padding">): Rect {
  const p = scene.padding ?? {};
  const x = (p.left ?? 0) + EDGE;
  const y = (p.top ?? 0) + EDGE;
  return { x, y, w: Math.max(0, scene.width - (p.right ?? 0) - EDGE - x), h: Math.max(0, scene.height - (p.bottom ?? 0) - EDGE - y) };
}

/** The other marks that matter here. Labels and their lines stay on the free map, and most of the country's reports are far off it. */
function reachable(soft: readonly Pt[], free: Rect): Pt[] {
  const reach = inflate(free, SOFT_R + LEADER_GAP);
  return soft.filter((p) => inRect(p, reach));
}

/** Everything the answer depends on, apart from where the labels are now: while this stays the same, so do they. */
export function sceneKey(scene: LabelScene): string {
  const free = freeRect(scene);
  return JSON.stringify([free, scene.blocks ?? [], scene.area ?? [], scene.marks, scene.place ?? null, reachable(scene.soft ?? [], free)]);
}

const within = (r: Rect, free: Rect) => r.x >= free.x && r.y >= free.y && r.x + r.w <= free.x + free.w && r.y + r.h <= free.y + free.h;

/** Nothing it mustn't cover is under the box. `overArea` lets a tag stand on the warning. */
function clear(box: Rect, f: Field, overArea: boolean, arrowGap = ARROW_GAP): boolean {
  if (!within(box, f.free)) return false;
  const near = inflate(box, BLOCK_GAP);
  if (f.blocks.some((b) => rectsOverlap(near, b))) return false;
  const placed = inflate(box, PLACE_GAP);
  if (f.place.some((b) => rectsOverlap(placed, b))) return false;
  const arrow = inflate(box, arrowGap);
  if (f.arrows.some((s) => segmentHitsRect(s.a, s.b, arrow))) return false;
  if (overArea) return true;
  const area = inflate(box, AREA_GAP);
  return !f.area.some((ring) => rectHitsRing(area, ring));
}

/** Where the line leaves a label standing on this side of the point it leads to. */
function leaderFrom(box: Rect, size: Size, to: Pt): { side: LabelSide; from: Pt } {
  if (box.x + box.w <= to.x) return { side: "left", from: { x: box.x + box.w + LEADER_GAP, y: box.y + box.h / 2 } };
  if (box.x >= to.x) return { side: "right", from: { x: box.x - LEADER_GAP, y: box.y + (size.signY ?? box.h / 2) } };
  const x = Math.min(box.x + box.w - 8, Math.max(box.x + 8, to.x));
  return box.y + box.h <= to.y ? { side: "above", from: { x, y: box.y + box.h + LEADER_GAP } } : { side: "below", from: { x, y: box.y - LEADER_GAP } };
}

/** The line from a label standing here to a point on its arrow, and what the two cost before anything in their way is counted. */
interface Lead {
  side: LabelSide;
  leader: { from: Pt; to: Pt };
  cost: number;
}
function leadTo(to: Pt, form: LabelForm, box: Rect, size: Size, gap = 0): Lead | null {
  if (inRect(to, box)) return null;
  const { side, from } = leaderFrom(box, size, to);
  const len = dist(from, to);
  if (len - gap < MIN_LEADER) return null;
  // Short of the arrow's rounded end, so the line meets it without lying on it.
  const cut = (gap || Math.min(6, len / 3)) / len;
  const end = { x: to.x + (from.x - to.x) * cut, y: to.y + (from.y - to.y) * cut };
  // Its length, a little more for a steep one; straight up or down reads worst.
  let cost = FORM_COST[form] + (dist(from, end) + Math.abs(from.y - end.y) * 0.7);
  if (side === "above" || side === "below") cost += ABOVE_BELOW_COST;
  return { side, leader: { from, to: end }, cost };
}

/** What a spot costs on its own, before other labels are considered. Never less than `cost`, which it starts from. */
function spotCost(id: string, cost: number, box: Rect, leader: { from: Pt; to: Pt } | null, f: Field): number {
  if (leader) {
    const { from, to } = leader;
    for (const s of f.arrows) {
      // Its own arrow starts or ends where the line does, so only a line running across it counts.
      const pull = s.id === id ? 0.06 : 0;
      const end = { x: to.x + (from.x - to.x) * pull, y: to.y + (from.y - to.y) * pull };
      if (segmentsCross(from, end, s.a, s.b)) cost += CROSS_ARROW_COST;
    }
    if (f.place.some((b) => segmentHitsRect(from, to, b))) cost += CROSS_PLACE_COST;
    if (f.blocks.some((b) => segmentHitsRect(from, to, b))) cost += CROSS_PLACE_COST;
    for (const p of f.soft) if (segmentHitsRect(from, to, p.box)) cost += CROSS_SOFT_COST;
  }
  const near = inflate(box, 10);
  for (const p of f.soft) if (inRect(p.at, near)) cost += SOFT_COST;
  return cost;
}

/** The numbers of the spots, cheapest first. Rarely more than a few dozen are asked for, so they're sorted a drawer at a time. */
function* cheapestFirst(cost: Float64Array): Generator<number, void> {
  const drawers: number[][] = [];
  cost.forEach((c, nr) => {
    if (c < Infinity) (drawers[Math.floor(c / 16)] ??= []).push(nr);
  });
  for (const drawer of drawers) if (drawer) yield* drawer.sort((a, b) => cost[a]! - cost[b]! || a - b);
}
const dearer = (a: { cost: number; nr: number }, b: { cost: number; nr: number }) => a.cost > b.cost || (a.cost === b.cost && a.nr > b.nr);

/** How far from one end of its arrow a line has to stop. */
const gapAt = (m: LabelAsk, to: Pt) => (dist(to, m.tail) < 1 ? (m.tailGap ?? 0) : 0);

/** Spots for one label in one form that lead to the arrow with a line, best first, no two nearly the same. */
function ledSpots(m: LabelAsk, form: "full" | "short", size: Size, f: Field): Spot[] {
  const { free } = f;
  const targets = [m.tail, m.head].filter((p, i, all) => inRect(p, free) && (i === 0 || dist(p, all[0]!) > 1));
  if (!targets.length || size.w > free.w || size.h > free.h) return [];
  const step = Math.max(8, Math.min(18, Math.round(Math.min(free.w, free.h) / 40)));
  const cols = Math.floor((free.w - size.w) / step);
  const rows = Math.floor((free.h - size.h) / step);
  const spot = (nr: number): Rect => ({ x: free.x + Math.floor(nr / (rows + 1)) * step, y: free.y + (nr % (rows + 1)) * step, w: size.w, h: size.h });
  /** What each spot costs with nothing in the way. */
  const least = new Float64Array((cols + 1) * (rows + 1)).fill(Infinity);
  for (let nr = 0; nr < least.length; nr++) for (const to of targets) least[nr] = Math.min(least[nr]!, leadTo(to, form, spot(nr), size, gapAt(m, to))?.cost ?? Infinity);

  // Looking at what is in the way costs the most by far, so only the nearest spots are looked at, until there are
  // enough different ones. `found` holds those looked at and not yet taken, best first.
  const out: Spot[] = [];
  const found: (Spot & { nr: number })[] = [];
  const taken = (box: Rect) => out.some((o) => Math.abs(o.box.x - box.x) < step * 2 && Math.abs(o.box.y - box.y) < step * 1.5);
  const rest = cheapestFirst(least);
  let next = rest.next();
  while (out.length < KEEP) {
    // The best one found is the best there is once all the others cost more even with nothing in the way.
    while (!next.done && (!found.length || least[next.value]! <= found[0]!.cost)) {
      const nr = next.value;
      next = rest.next();
      const box = spot(nr);
      if (taken(box) || !clear(box, f, false)) continue;
      let best: (Spot & { nr: number }) | null = null;
      for (const to of targets) {
        const lead = leadTo(to, form, box, size, gapAt(m, to));
        if (!lead) continue;
        const cost = spotCost(m.id, lead.cost, box, lead.leader, f);
        if (!best || cost < best.cost) best = { nr, id: m.id, form, side: lead.side, box, leader: lead.leader, cost };
      }
      let at = found.length;
      while (at > 0 && dearer(found[at - 1]!, best!)) at--;
      found.splice(at, 0, best!);
    }
    const best = found.shift();
    if (!best) break;
    if (!taken(best.box)) out.push(best);
  }
  return out;
}

/** Spots for a tag: against the arrow's tip or start, or over or under its middle. */
function tagSpots(m: LabelAsk, size: Size, f: Field): Spot[] {
  const mid = { x: (m.tail.x + m.head.x) / 2, y: (m.tail.y + m.head.y) / 2 };
  const at = (p: Pt, side: LabelSide): Rect => {
    const gap = Math.max(ARROW_GAP + 1, gapAt(m, p) + BLOCK_GAP);
    return {
      x: side === "left" ? p.x - gap - size.w : side === "right" ? p.x + gap : p.x - size.w / 2,
      y: side === "above" ? p.y - gap - size.h : side === "below" ? p.y + gap : p.y - size.h / 2,
      w: size.w,
      h: size.h,
    };
  };
  const back = m.head.x >= m.tail.x ? "left" : "right";
  const ahead = back === "left" ? "right" : "left";
  // By how well each reads: at the start, then under or over the dot, then ahead of the tip.
  const tries: [Pt, LabelSide][] = [[m.tail, back], [m.dot, "below"], [m.dot, "above"], [mid, "below"], [mid, "above"], [m.head, "below"], [m.head, "above"], [m.tail, "below"], [m.tail, "above"], [m.head, ahead]];
  return tries.flatMap(([p, side], i) => {
    const box = at(p, side);
    if (!clear(box, f, true, 6)) return [];
    return [{ id: m.id, form: "tag" as const, side, box, leader: null, cost: spotCost(m.id, FORM_COST.tag, box, null, f) + i * 8 }];
  });
}

/** The same place relative to the storm as before, if it's still a good one. */
function staySpot(prev: LabelSpot, was: Pt | null, m: LabelAsk, f: Field): Spot | null {
  const size = m.sizes[prev.form];
  if (!size || !was) return null;
  const to = [m.tail, m.head].sort((a, b) => dist(a, was) - dist(b, was))[0]!;
  // Labels ride along with their storm, so the box is where the map last drew it.
  const box = { ...prev.box, w: size.w, h: size.h };
  if (prev.form === "tag") return null;
  if (!inRect(to, f.free) || !clear(box, f, false)) return null;
  const lead = leadTo(to, prev.form, box, size, gapAt(m, to));
  if (!lead) return null;
  const { side, leader } = lead;
  return { id: m.id, form: prev.form, side, box, leader, cost: spotCost(m.id, lead.cost, box, leader, f) - STAY_BONUS };
}

/** What two labels cost each other; Infinity when they can't both be there. */
function pairCost(a: Spot, b: Spot): number {
  if (rectsOverlap(inflate(a.box, LABEL_GAP), b.box)) return Infinity;
  let cost = 0;
  if (a.leader && b.leader && segmentsCross(a.leader.from, a.leader.to, b.leader.from, b.leader.to)) cost += CROSS_LINE_COST;
  if (a.leader && segmentHitsRect(a.leader.from, a.leader.to, inflate(b.box, 4))) cost += CROSS_LINE_COST;
  if (b.leader && segmentHitsRect(b.leader.from, b.leader.to, inflate(a.box, 4))) cost += CROSS_LINE_COST;
  return cost;
}

interface Combo {
  cost: number;
  spots: Spot[];
}

/** A spot for each mark that has room for one, in the marks' order. A mark that isn't in the answer gets no label. */
export function placeLabels(scene: LabelScene): LabelSpot[] {
  const free = freeRect(scene);
  if (free.w <= 0 || free.h <= 0) return [];
  const p = scene.place;
  const f: Field = {
    free,
    area: areaRings(scene.area ?? []),
    blocks: [...(scene.blocks ?? [])],
    arrows: scene.marks.map((m) => ({ id: m.id, a: m.tail, b: m.head })),
    place: p ? [{ x: p.at.x - p.r, y: p.at.y - p.r, w: 2 * p.r, h: 2 * p.r }, ...(p.name ? [p.name] : [])] : [],
    soft: reachable(scene.soft ?? [], free).map((at) => ({ at, box: { x: at.x - SOFT_R, y: at.y - SOFT_R, w: 2 * SOFT_R, h: 2 * SOFT_R } })),
  };
  const prev = new Map((scene.prev ?? []).map((s) => [s.id, s]));

  // Label by label, keeping the best combinations so far: the first label's best spot may be the only one the second can use.
  let combos: Combo[] = [{ cost: 0, spots: [] }];
  for (const m of scene.marks) {
    const was = prev.get(m.id);
    const stay = was ? staySpot(was, was.leader?.to ?? null, m, f) : null;
    const spots: Spot[] = stay ? [stay] : [];
    for (const form of ["full", "short"] as const) {
      const size = m.sizes[form];
      if (size) spots.push(...ledSpots(m, form, size, f));
    }
    if (m.sizes.tag) spots.push(...tagSpots(m, m.sizes.tag, f));
    let next: Combo[] = [];
    /** What the last combination that would be carried on costs so far. */
    let limit = Infinity;
    const best = () => {
      next = next.sort((a, b) => a.cost - b.cost).slice(0, BEAM);
      if (next.length === BEAM) limit = next[BEAM - 1]!.cost;
    };
    for (const c of combos) {
      next.push({ cost: c.cost + NO_LABEL_COST, spots: c.spots });
      for (const s of spots) {
        let cost = c.cost + s.cost;
        // Two labels only ever make each other dearer: what's too dear already isn't looked at.
        for (let i = 0; i < c.spots.length && cost <= limit; i++) cost += pairCost(c.spots[i]!, s);
        if (cost <= limit && cost < Infinity) next.push({ cost, spots: [...c.spots, s] });
      }
      if (next.length > 4 * BEAM) best();
    }
    best();
    combos = next;
  }
  return (combos[0]?.spots ?? []).map(({ id, form, side, box, leader }) => ({ id, form, side, box, leader }));
}
