/**
 * What stands on the on-air map besides the radar and the outlines: the towns'
 * names, and our own estimate with its arrow and tag, all clear of the
 * picture's words and of each other. Pure: positions come in and go out as
 * coordinates, sizes are in the picture's own pixels (layout.ts).
 * components/broadcast/air-marks.tsx puts them on the map.
 */
import { distanceToGeometryKm, geometryContains, haversineKm, type LatLon, type PolygonalGeometry } from "../geo";
import type { PathPlace } from "../storm-path";
import type { Measure } from "./layout";
import { placeTag, placeTowns, type Point, type Rect } from "./map-layout";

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
  estimate: { from: LatLon; to: LatLon; texts: readonly [string, string] } | null;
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
}
export interface Marks {
  names: NameMark[];
  estimate: EstimateMark | null;
}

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

type Arrow = Pick<EstimateMark, "from" | "end" | "tip" | "angle"> & { to: Point; body: Rect[] };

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
  return { from, to, end, tip: back(BEFORE), angle: (Math.atan2(u[0], -u[1]) * 180) / Math.PI, body: [...chain(from, end, 14), ...chain(back(BEFORE + 20), back(BEFORE + HEAD.long), 14)] };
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

  let estimate: EstimateMark | null = null;
  const arrow = arrowOf(i);
  if (arrow) {
    const { from, to, end, tip, angle, body } = arrow;
    // The large names have the first choice, then the tag, then the small names around both.
    const large = place(all.filter((p) => p.main), [...taken, ...body]).map((t) => t.box);
    const texts = i.estimate!.texts;
    const w = Math.max(...TAG_LINES.map((l, n) => measure(texts[n as 0 | 1], l.size, l.weight) + l.spacing * texts[n as 0 | 1].length)) + 2 * TAG_PAD;
    const tag = placeTag({ from, to, size: { w: w * i.scale, h: TAG_H * i.scale }, width: W, height: Math.min(H, i.floor), taken: [...taken, ...large], outlines: [i.outline, ...i.others] });
    if (tag) {
      estimate = { from, end, tip, angle, tag };
      taken.push(tag, ...body, ...chain(tag.mid, tag.hook, 8));
    }
  }
  const names = place(all, taken).map((t): NameMark => {
    const p = all.find((x) => x.name === t.name && x.main === t.main && i.project(x)[0] === t.at[0])!;
    return { lat: p.lat, lon: p.lon, text: t.name, main: t.main, off: [t.box.x + t.box.w / 2 - t.at[0], t.box.y + t.box.h / 2 - t.at[1]] };
  });
  return { names, estimate };
}
