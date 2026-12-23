/**
 * The triangles on the map where a radar detected a tight, fast rotation: a tornado vortex signature (TVS), or an
 * elevated one (ETVS) higher up in the storm. The radar network's own detections, never left out or judged here;
 * this only says where each triangle stands and which of them share one, for the radar maps
 * (components/map/layers/tvs-layer) and the picture on air (lib/broadcast/marks). Pure.
 */
import { haversineKm, type LatLon } from "./geo";
import { segmentHitsRect, type Pt, type Rect } from "./map-labels";

export type TvsKind = "TVS" | "ETVS";

/** What a triangle needs to know of a storm cell. */
export interface TvsDetection extends LatLon {
  /** `${radar}-${stormId}` */
  id: string;
  tvs: TvsKind;
  /** How far the radar that found it is. */
  rangeKm?: number | null;
}

/** What it's called in lists and details (translation keys): what the radar saw, not what it may mean. */
export const TVS_TITLE: Record<TvsKind, string> = { TVS: "Radar-detected rotation (TVS)", ETVS: "Radar-detected rotation (ETVS)" };
/** What it is, in one sentence. What it doesn't say follows it everywhere: TVS_CAUTION. */
export const TVS_MEANING: Record<TvsKind, string> = {
  // The lowest part it can see: far from the radar that is already high up.
  TVS: "The radar found a tight, fast rotation in the lowest part of this storm it can see, called a tornado vortex signature (TVS).",
  ETVS: "The radar found a tight, fast rotation higher up in this storm, called an elevated tornado vortex signature (ETVS).",
};
export const TVS_CAUTION = "Most of these happen without a tornado. Warnings come from the National Weather Service.";

/** In a key: what each triangle on the map is. */
export const TVS_KEY: Record<TvsKind, string> = {
  TVS: "Triangle: rotation the radar detected (TVS). Not a warning",
  ETVS: "Open triangle: the rotation is higher up in the storm (ETVS)",
};

/** The usual colour for it, apart from the red of a tornado warning. The dark and the light line around it do the rest on a pink hail core. */
export const TVS_PINK = "#ff2dd4";
/** The triangle in the marks' own pixels: its size, and how far the two lines reach out around it. */
export const TVS_SHAPE = { w: 20, h: 17.5, dark: 2.7, light: 4.3, ring: 3.2 } as const;
/** Triangles closer than this would hide each other: they share one, with their number. */
export const TVS_GROUP_PX = 18;
/**
 * Where that number may stand, from the triangle's middle, the best first. On the left: most of these storms move to
 * the right, and their arrow leaves there.
 */
export const TVS_BADGES: readonly Pt[] = [{ x: -10.5, y: -9 }, { x: -11.5, y: 6.5 }, { x: 10.5, y: -9 }, { x: 11.5, y: 6.5 }];
/** The number's disc, its line included. */
export const TVS_BADGE_R = 8.3;
/** From here on the beam passes high over the ground, and what the radar finds is less sure: 60 miles. */
export const TVS_FAR_KM = 96.6;

/** The storm cells a radar found a tight rotation in. */
export const tvsCells = <T extends { tvs: TvsKind | null }>(cells: readonly T[]) => cells.filter((c): c is T & { tvs: TvsKind } => c.tvs != null);

/** The triangle's corners around its middle: left, right, and the tip below. */
export const triangle = (w: number = TVS_SHAPE.w, h: number = TVS_SHAPE.h): readonly [Pt, Pt, Pt] => [
  { x: -w / 2, y: -h / 3 },
  { x: w / 2, y: -h / 3 },
  { x: 0, y: (2 * h) / 3 },
];

/** One detection where the map shows it, in pixels. */
export interface TvsAsk {
  id: string;
  tvs: TvsKind;
  rangeKm?: number | null;
  /** Our own arrow starts at this storm. */
  arrow?: boolean;
  at: Pt;
}
export interface TvsSpot {
  /** The detection on top, where the triangle stands for all of them. */
  id: string;
  /** TVS when any of them is one. */
  tvs: TvsKind;
  /** Every detection under the triangle, the top one first. */
  ids: string[];
  /** Where that detection is, and how far aside its triangle stands. */
  at: Pt;
  off: Pt;
  /** Which of TVS_BADGES its number has: the first that's clear of the other triangles, so nobody takes it for theirs. */
  badge: number;
}

/** What a triangle must not lie under: the place's marker, its name, the picture's words on air. */
export interface TvsAround {
  discs?: readonly { at: Pt; r: number }[];
  rects?: readonly Rect[];
  /** The part of the map it has to stay in. */
  bounds?: Rect;
}

const RINGS = 14;
const TURNS = 24;

/** From a point to the triangle's nearest edge; 0 inside it. */
function gap(p: Pt, at: Pt, corners: readonly Pt[]): number {
  let near = Infinity;
  let inside = true;
  for (let i = 0; i < 3; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % 3]!;
    const [ax, ay, dx, dy] = [at.x + a.x, at.y + a.y, b.x - a.x, b.y - a.y];
    if (dx * (p.y - ay) - dy * (p.x - ax) < 0) inside = false;
    const k = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / (dx * dx + dy * dy)));
    near = Math.min(near, Math.hypot(p.x - ax - k * dx, p.y - ay - k * dy));
  }
  return inside ? 0 : near;
}

function free(at: Pt, corners: readonly Pt[], reach: number, around: TvsAround, others: readonly Pt[], apart: number): boolean {
  const { discs = [], rects = [], bounds } = around;
  if (discs.some((d) => gap(d.at, at, corners) < d.r + reach)) return false;
  if (others.some((o) => Math.hypot(o.x - at.x, o.y - at.y) < apart)) return false;
  const box = { x0: at.x + corners[0]!.x - reach, x1: at.x + corners[1]!.x + reach, y0: at.y + corners[0]!.y - reach, y1: at.y + corners[2]!.y + reach };
  if (bounds && (box.x0 < bounds.x || box.y0 < bounds.y || box.x1 > bounds.x + bounds.w || box.y1 > bounds.y + bounds.h)) return false;
  return !rects.some((r) => {
    const wide = { x: r.x - reach, y: r.y - reach, w: r.w + 2 * reach, h: r.h + 2 * reach };
    if (at.x > wide.x && at.x < wide.x + wide.w && at.y > wide.y && at.y < wide.y + wide.h) return true;
    return corners.some((c, i) => {
      const d = corners[(i + 1) % 3]!;
      return segmentHitsRect({ x: at.x + c.x, y: at.y + c.y }, { x: at.x + d.x, y: at.y + d.y }, wide);
    });
  });
}

/**
 * A triangle for every detection, or one with a number for those that would hide each other. Each stands where the
 * radar found the rotation at its scan, also when our arrow for the same storm goes on from there; only one that would
 * lie under the place's marker, its name or the picture's words steps aside, as little as it takes and never more
 * than about twice its own size. On top is the storm our arrow belongs to, then a TVS before an ETVS, then the one
 * nearest its radar.
 */
export function tvsSpots(list: readonly TvsAsk[], around: TvsAround = {}, scale = 1): TvsSpot[] {
  const apart = TVS_GROUP_PX * scale;
  const range = (a: TvsAsk) => a.rangeKm ?? Infinity;
  const order = [...list].sort(
    (a, b) => Number(!!b.arrow) - Number(!!a.arrow) || Number(b.tvs === "TVS") - Number(a.tvs === "TVS") || (range(a) === range(b) ? 0 : range(a) - range(b)) || (a.id < b.id ? -1 : 1),
  );
  const spots: TvsSpot[] = [];
  for (const { id, tvs, at } of order) {
    const home = spots.find((s) => Math.hypot(s.at.x - at.x, s.at.y - at.y) < apart);
    if (home) {
      home.ids.push(id);
      // One rotation close to the ground among them is what the triangle shows.
      if (tvs === "TVS") home.tvs = tvs;
    } else spots.push({ id, tvs, ids: [id], at, off: { x: 0, y: 0 }, badge: 0 });
  }

  const corners = triangle(TVS_SHAPE.w * scale, TVS_SHAPE.h * scale);
  const reach = TVS_SHAPE.light * scale;
  for (const s of spots) {
    if (!free(s.at, corners, reach, around, [], apart)) {
      const others = spots.filter((o) => o !== s).map((o) => ({ x: o.at.x + o.off.x, y: o.at.y + o.off.y }));
      // Away from the marker it would lie under; straight up, its tip on the marker, when it's right there.
      const from = around.discs?.map((d) => d.at).sort((a, b) => Math.hypot(a.x - s.at.x, a.y - s.at.y) - Math.hypot(b.x - s.at.x, b.y - s.at.y))[0];
      const away = from && Math.hypot(s.at.x - from.x, s.at.y - from.y) > 1 ? Math.atan2(s.at.y - from.y, s.at.x - from.x) : -Math.PI / 2;
      search: for (let ring = 1; ring <= RINGS; ring++)
        for (let i = 0; i < TURNS; i++) {
          // The wished-for way first, then turning from it to either side.
          const turn = away + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * ((2 * Math.PI) / TURNS);
          const off = { x: Math.cos(turn) * ring * 3 * scale, y: Math.sin(turn) * ring * 3 * scale };
          const at = { x: s.at.x + off.x, y: s.at.y + off.y };
          if (!free(at, corners, reach, around, others, apart)) continue;
          s.off = off;
          break search;
        }
    }
  }

  const stands = (s: TvsSpot): Pt => ({ x: s.at.x + s.off.x, y: s.at.y + s.off.y });
  for (const s of spots.filter((x) => x.ids.length > 1)) {
    const [r, { x, y }] = [TVS_BADGE_R * scale, stands(s)];
    const room = TVS_BADGES.map((b) => {
      const p = { x: x + b.x * scale, y: y + b.y * scale };
      return Math.min(
        ...spots.filter((o) => o !== s).map((o) => gap(p, stands(o), corners) - reach - r),
        ...(around.discs ?? []).map((d) => Math.hypot(d.at.x - p.x, d.at.y - p.y) - d.r - r),
      );
    });
    const clear = room.findIndex((gap) => gap >= 0);
    s.badge = clear >= 0 ? clear : room.indexOf(Math.max(...room));
  }
  return spots;
}

/** The box a triangle takes on the map, both lines included. */
export function tvsBox(s: Pick<TvsSpot, "at" | "off">, scale = 1): Rect {
  const { w, h, light } = TVS_SHAPE;
  return {
    x: s.at.x + s.off.x - (w / 2 + light) * scale,
    y: s.at.y + s.off.y - (h / 3 + light) * scale,
    w: (w + 2 * light) * scale,
    h: (h + 2 * light) * scale,
  };
}

/** The same, closer to its shape: the wide top, the middle and the tip, for what may stand right beside the tip. */
export function tvsParts(s: Pick<TvsSpot, "at" | "off">, scale = 1): Rect[] {
  const box = tvsBox(s, scale);
  return [1, 0.68, 0.36].map((share, i) => ({ x: box.x + (box.w * (1 - share)) / 2, y: box.y + (box.h * i) / 3, w: box.w * share, h: box.h / 3 }));
}

/** Radars look at different moments and heights: detections this close to each other may be one rotation. */
export const TVS_NEAR_KM = 15;
/** The other detections around one, nearest first. */
export function tvsNear<T extends TvsDetection>(of: Pick<TvsDetection, "id" | "lat" | "lon">, all: readonly T[]): (T & { apartKm: number })[] {
  return all
    .filter((c) => c.id !== of.id)
    .map((c) => ({ ...c, apartKm: haversineKm(of, c) }))
    .filter((c) => c.apartKm <= TVS_NEAR_KM)
    .sort((a, b) => a.apartKm - b.apartKm);
}
