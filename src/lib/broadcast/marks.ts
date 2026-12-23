/**
 * What stands on the on-air map besides the radar and the outlines: the
 * triangles where a radar detected rotation, the towns' names, and our own
 * estimate with its arrow and tag, all clear of the picture's words and of
 * each other. Pure: positions come in and go out as
 * coordinates, sizes are in the picture's own pixels (layout.ts).
 * components/broadcast/air-marks.tsx puts them on the map.
 */
import { distanceToGeometryKm, geometryContains, haversineKm, type LatLon, type PolygonalGeometry } from "../geo";
import type { PathPlace } from "../storm-path";
import { tvsBox, tvsParts, tvsSpots, type TvsDetection, type TvsKind, type TvsSpot } from "../tvs-marks";
import type { Measure } from "./layout";
import { grown, placeTag, placeTowns, type Point, type Rect } from "./map-layout";

export interface MarksInput {
  /** The picture's size and what its words cover. */
  W: number;
  H: number;
  taken: readonly Rect[];
  /** Nothing of ours goes below this: a short-video app has its buttons there. */
  floor: number;
  /** The leading warning's area and outline, and the other outlines, in the picture's pixels. */
  area: PolygonalGeometry | null;
  outline: readonly Point[];
  others: readonly (readonly Point[])[];
  /** The place on air by its short name. */
  place: (LatLon & { name: string }) | null;
  towns: readonly PathPlace[];
  /** The towns the leading warning's text names. */
  named: readonly string[];
  /** The towns nobody asked for too, in small letters. */
  small: boolean;
  estimate: { from: LatLon; to: LatLon; /** The storm cell it starts from. */ cell?: string; texts: readonly [string, string] } | null;
  /** Where a radar detected a tight rotation, with the way the storm goes, and what that is in a few words. */
  rotations?: readonly (TvsDetection & { headingDeg?: number | null })[];
  rotationWords?: string;
  /** The tag's letters, larger on an upright picture. */
  scale: number;
  project: (p: LatLon) => Point;
  measure: Measure;
}

export interface NameMark extends LatLon {
  text: string;
  main: boolean;
  /** From the dot to the middle of the name's box. */
  off: Point;
}
export interface EstimateMark {
  /** The arrow's shaft and tip, and which way it points (degrees clockwise from up). */
  from: Point;
  end: Point;
  tip: Point;
  angle: number;
  tag: Rect & { hook: Point; mid: Point };
  /** It starts with a dot. */
  dot: boolean;
}
/** One triangle: where the radar found the rotation, how far aside it's drawn, and its words where they have room. */
export interface RotationMark extends LatLon {
  id: string;
  tvs: TvsKind;
  /** How many detections it stands for. */
  count: number;
  off: Point;
  label: (Rect & { lines: readonly string[]; /** Lines stand against the triangle. */ align: "left" | "center" | "right" }) | null;
}
export interface Marks {
  names: NameMark[];
  estimate: EstimateMark | null;
  rotations: RotationMark[];
}

/** The estimate and the triangles are a little larger on an upright picture. */
export const UPRIGHT = 1.08;
/** The triangle in the picture, by its size on the app's own map: still a triangle in a video on a phone. */
export const TVS_SCALE = 2.7;
/** "TVS", and under the main one what it is. */
export const TVS_LINES = [
  { size: 36, weight: 750, baseline: 33, spacing: -0.4 },
  { size: 28, weight: 650, baseline: 66, spacing: -0.3 },
] as const;
const TVS_LINE_H = [42, 74] as const;
const TVS_GAP = 10;
/** An arrow that starts this near a triangle's middle starts under it. */
const TRIANGLE_R = 50;
/** A town keeps its dot clear of a triangle. */
const DOT_ROOM = 22;

export const TAG_H = 104;
export const TAG_PAD = 22;
export const TAG_LINES = [
  { size: 34, weight: 750, baseline: 45, spacing: -0.5 },
  { size: 30, weight: 700, baseline: 83, spacing: -0.3 },
] as const;
/** The arrow stops this far before the town's dot, and its head is this long. */
const BEFORE = 22;
export const HEAD = { long: 38, half: 22 } as const;
/** Shorter than this there's no arrow left to see. */
const SHORTEST = 96;
/** This many towns get large letters. */
const MAX_MAIN = 4;
/** The place and a town of the same name this close are one. */
const SAME_KM = 15;

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** The towns to name, the place on air among them, and which are the leading warning's own. */
export function townsToName({ place, towns, named, area, small }: Pick<MarksInput, "place" | "towns" | "named" | "area" | "small">): (PathPlace & { main: boolean })[] {
  const said = new Set(named.map(plain));
  const isPlace = (p: PathPlace) => !!place && plain(p.name) === plain(place.name) && haversineKm(p, place) < SAME_KM;
  const own = (p: PathPlace) => !!area && said.has(plain(p.name)) && (geometryContains(area, p) || distanceToGeometryKm(area, p) < SAME_KM);
  const here = towns.find(isPlace);
  const main = towns.filter((p) => p !== here && own(p)).sort((a, b) => a.size - b.size).slice(0, place ? MAX_MAIN - 1 : MAX_MAIN);
  const large = new Set([...(here ? [here] : []), ...main]);
  const rest = small ? towns.filter((p) => !large.has(p) && !(place && plain(p.name) === plain(place.name) && haversineKm(p, place) < SAME_KM)) : [];
  // The place comes first of all, also where the map has no town of that name.
  return [...(place ? [{ ...(here ?? place), size: -1, main: true }] : []), ...main.map((p) => ({ ...p, main: true })), ...rest.map((p) => ({ ...p, main: false }))];
}

/** Squares along a line, for the names to keep off it. */
function chain(a: Point, b: Point, half: number): Rect[] {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / half));
  return Array.from({ length: n + 1 }, (_, k) => ({ x: a[0] + ((b[0] - a[0]) * k) / n - half, y: a[1] + ((b[1] - a[1]) * k) / n - half, w: 2 * half, h: 2 * half }));
}

type Arrow = Pick<EstimateMark, "from" | "end" | "tip" | "angle"> & { to: Point; body: Rect[]; /** Its head, if that's clear of a triangle at its start. */ head: Rect[] };

function arrowOf(i: MarksInput): Arrow | null {
  const { estimate: e, W, H, floor, taken } = i;
  if (!e) return null;
  const from = i.project(e.from);
  const to = i.project(e.to);
  const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (len < SHORTEST) return null;
  const seen = ([x, y]: Point) => x > 24 && y > 24 && x < W - 24 && y < Math.min(H, floor) - 24 && !taken.some((r) => x > r.x - 20 && x < r.x + r.w + 20 && y > r.y - 20 && y < r.y + r.h + 20);
  // An arrow from or to something nobody sees says nothing.
  if (!seen(from) || !seen(to)) return null;
  const u: Point = [(to[0] - from[0]) / len, (to[1] - from[1]) / len];
  const back = (d: number): Point => [to[0] - u[0] * d, to[1] - u[1] * d];
  const end = back(BEFORE + 16);
  // The town it points at keeps its name: the last bit before the dot is free.
  const head = chain(back(BEFORE + 20), back(BEFORE + HEAD.long), 14);
  return { from, to, end, tip: back(BEFORE), angle: (Math.atan2(u[0], -u[1]) * 180) / Math.PI, body: [...chain(from, end, 14), ...head], head: len > 140 ? head : [] };
}

/** The triangles in the picture: none where the words cover the storm itself, and one that would be half under them, on a large town's dot or on `keep`, stands just clear. */
function trianglesOf(i: MarksInput, taken: readonly Rect[], dots: readonly Point[], keep: readonly Rect[]): TvsSpot[] {
  const { rotations = [], W, H } = i;
  const inside = ([x, y]: Point) => x >= 0 && y >= 0 && x <= W && y <= H && !taken.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
  const seen = rotations.map((r) => ({ r, at: i.project(r) })).filter((s) => inside(s.at));
  return tvsSpots(
    seen.map(({ r, at: [x, y] }) => ({ id: r.id, tvs: r.tvs, rangeKm: r.rangeKm, arrow: r.id === i.estimate?.cell, at: { x, y } })),
    { discs: dots.map(([x, y]) => ({ at: { x, y }, r: DOT_ROOM })), rects: [...taken, ...keep], bounds: { x: 8, y: 8, w: W - 16, h: H - 16 } },
    TVS_SCALE * i.scale,
  );
}

const hits = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const lineWidth = ({ measure, scale }: MarksInput, text: string, n: number) => (measure(text, TVS_LINES[n]!.size, TVS_LINES[n]!.weight) + TVS_LINES[n]!.spacing * text.length) * scale;

/** The room each line of a triangle's words fills: beside a short one the map is free. */
const linesOf = (i: MarksInput, l: NonNullable<RotationMark["label"]>): Rect[] =>
  l.lines.map((text, n) => {
    const w = lineWidth(i, text, n);
    const top = n ? TVS_LINE_H[n - 1]! * i.scale : 0;
    return { x: l.x + (l.align === "left" ? 0 : l.align === "right" ? l.w - w : (l.w - w) / 2), y: l.y + top, w, h: TVS_LINE_H[n]! * i.scale - top };
  });

/** The words beside a triangle: behind the storm if there's room, where there's the least rain to cover. */
function rotationLabel(i: MarksInput, s: TvsSpot, lines: readonly string[], headingDeg: number, taken: readonly Rect[]): RotationMark["label"] {
  const { scale } = i;
  const w = Math.max(...lines.map((t, n) => lineWidth(i, t, n)));
  const h = TVS_LINE_H[lines.length - 1]! * scale;
  const box = tvsBox(s, TVS_SCALE * scale);
  const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
  const turn = (headingDeg * Math.PI) / 180;
  const ahead: Point = [Math.sin(turn), -Math.cos(turn)];
  const spots = [
    { side: [-1, 0], x: box.x - (s.ids.length > 1 ? 2 : 1) * TVS_GAP - w, y: cy - h / 2 },
    { side: [1, 0], x: box.x + box.w + TVS_GAP, y: cy - h / 2 },
    { side: [0, 1], x: cx - w / 2, y: box.y + box.h + 6 },
    { side: [0, -1], x: cx - w / 2, y: box.y - 6 - h },
  ] as const;
  const free = spots
    .map((p) => ({ ...p, cost: p.side[0] * ahead[0] + p.side[1] * ahead[1] }))
    .sort((a, b) => a.cost - b.cost)
    .find(({ x, y }) => {
      const roomy = { x: x - 6, y: y - 4, w: w + 12, h: h + 8 };
      return roomy.x >= 12 && roomy.y >= 8 && roomy.x + roomy.w <= i.W - 12 && roomy.y + roomy.h <= i.H - 8 && !taken.some((r) => hits(r, roomy));
    });
  return free ? { x: free.x, y: free.y, w, h, lines, align: free.side[0] < 0 ? "right" : free.side[0] > 0 ? "left" : "center" } : null;
}

export function airMarks(i: MarksInput): Marks {
  const { W, H, measure } = i;
  const all = townsToName(i);
  const place = (towns: typeof all, taken: readonly Rect[]) =>
    placeTowns({
      towns: towns.map((p) => ({ name: p.name, at: i.project(p), main: p.main, size: p.size })),
      width: W,
      height: H,
      taken,
      outline: i.outline,
      measure: (text, font, main) => measure(text, font, main ? 720 : 600) - 0.4 * text.length,
    });
  const taken: Rect[] = [...i.taken, { x: 0, y: i.floor, w: W, h: Math.max(0, H - i.floor) }];
  const arrow = arrowOf(i);
  const towns = all.filter((p) => p.main);
  const dots = towns.map((p) => i.project(p));
  const parts = (list: readonly TvsSpot[]) => list.flatMap((s) => tvsParts(s, TVS_SCALE * i.scale));
  /** The large names, which have the first choice: around the arrow, and around the triangles if there are any. */
  const large = (list: readonly TvsSpot[]) => place(towns, [...taken, ...(arrow?.body ?? []), ...parts(list)]).map((t) => t.box);
  const head = arrow?.head ?? [];
  let triangles = trianglesOf(i, taken, dots, head);
  const named = triangles.length ? large([]) : [];
  // No room left for the name of a town the storm is over: then the triangle leaves the name its spot.
  if (large(triangles).length < named.length) triangles = trianglesOf(i, taken, dots, [...head, ...named.map((r) => grown(r, 10))]);
  const first = large(triangles);
  taken.push(...parts(triangles));

  const labels = new Map<string, RotationMark["label"]>();
  const said = () => [...labels.values()].filter((l) => l !== null);
  /** Words for the triangles, the main one's in full: our arrow's storm, else one in the leading warning. */
  const label = (around: readonly Rect[]) => {
    const of = (s: TvsSpot) => i.rotations!.find((r) => r.id === s.id)!;
    const main = triangles.find((s) => s.id === i.estimate?.cell) ?? triangles.find((s) => i.area && geometryContains(i.area, of(s))) ?? triangles[0];
    for (const s of triangles) {
      const near = [...around, ...said()];
      const say = (lines: readonly string[]) => rotationLabel(i, s, lines, of(s).headingDeg ?? 45, near);
      labels.set(s.id, (s === main && i.rotationWords ? say([s.tvs, i.rotationWords]) : null) ?? say([s.tvs]));
    }
  };

  // After the large names and their dots the triangles' words, then the tag, then the small names around them all.
  label([...taken, ...(arrow?.body ?? []), ...first.map((r) => grown(r, 4)), ...dots.map(([x, y]) => grown({ x, y, w: 0, h: 0 }, DOT_ROOM))]);

  let estimate: EstimateMark | null = null;
  if (arrow) {
    const { from, to, end, tip, angle, body } = arrow;
    const texts = i.estimate!.texts;
    const w = Math.max(...TAG_LINES.map((l, n) => measure(texts[n as 0 | 1], l.size, l.weight) + l.spacing * texts[n as 0 | 1].length)) + 2 * TAG_PAD;
    const tag = placeTag({ from, to, size: { w: w * i.scale, h: TAG_H * i.scale }, width: W, height: Math.min(H, i.floor), taken: [...taken, ...said().flatMap((l) => linesOf(i, l)), ...first], outlines: [i.outline, ...i.others] });
    if (tag) {
      // One storm, one mark: a triangle at its start takes the first dot's place.
      const dot = !triangles.some((s) => Math.hypot(s.at.x + s.off.x - from[0], s.at.y + s.off.y - from[1]) < TRIANGLE_R * i.scale);
      estimate = { from, end, tip, angle, tag, dot };
      taken.push(tag, ...body, ...chain(tag.mid, tag.hook, 8));
    }
  }
  const names = place(all, [...taken, ...said()]).map((t): NameMark => {
    const p = all.find((x) => x.name === t.name && x.main === t.main && i.project(x)[0] === t.at[0])!;
    return { lat: p.lat, lon: p.lon, text: t.name, main: t.main, off: [t.box.x + t.box.w / 2 - t.at[0], t.box.y + t.box.h / 2 - t.at[1]] };
  });
  const rotations = triangles.map((s): RotationMark => {
    const { lat, lon } = i.rotations!.find((r) => r.id === s.id)!;
    return { id: s.id, tvs: s.tvs, count: s.ids.length, lat, lon, off: [s.off.x, s.off.y], label: labels.get(s.id) ?? null };
  });
  return { names, estimate, rotations };
}
