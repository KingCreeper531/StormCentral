/** What the page says and draws of one past tornado, worked out from its file. The map and the sentences use the same numbers. */
import type { LatLon } from "../geo";
import { STEP_M, type PastTornado } from "./format";
import { lengths, placeAt, plane } from "./line";

const ZONES: Record<number, string> = { 4: "America/Puerto_Rico", 5: "America/New_York", 6: "America/Chicago", 7: "America/Denver", 8: "America/Los_Angeles", 9: "America/Anchorage", 10: "Pacific/Honolulu" };
/** The time zone where it was: the record only has standard time's hours, and Arizona's clocks don't change. */
export const zoneOf = ({ z, g }: Pick<PastTornado, "z" | "g">): string => (g === "AZ" ? "America/Phoenix" : (ZONES[z] ?? "UTC"));

/** The year by the clock where it was: on a New Year's Eve another one than in London. */
export const yearOf = (x: Pick<PastTornado, "z" | "g" | "d">): string => new Intl.DateTimeFormat("en-US", { timeZone: zoneOf(x), year: "numeric" }).format(x.d[0] * 60_000);

export interface Moment {
  minute: number;
  at: LatLon;
  /** How far along the path, 0 to 1. */
  share: number;
  /** In the official report; else worked out evenly between these two moments. */
  known: boolean;
  between: [number, number];
  /** Minutes under a tornado warning without a break; -1 without one; null when it isn't known. */
  warned: number | null;
}

/** Where it was at a minute. Null without a path. */
export function momentAt(x: PastTornado, minute: number): Moment | null {
  if (!x.path || !x.t) return null;
  const m = Math.min(x.d[1], Math.max(x.d[0], Math.round(minute)));
  const i = Math.max(1, x.t.findIndex((k) => k[1] >= m));
  const [a, b] = [x.t[i - 1]!, x.t[i]!];
  const s = a[0] + ((b[0] - a[0]) * (m - a[1])) / Math.max(1, b[1] - a[1]);
  const geo = plane(x.path[0]!);
  const line = x.path.map(geo.to);
  const along = lengths(line);
  return { minute: m, at: geo.from(placeAt(line, along, s)), share: Math.min(1, s / Math.max(1, along.at(-1)!)), known: x.t.some((k) => k[1] === m), between: [a[1], b[1]], warned: x.k[m - x.d[0]] ?? null };
}

/** The first minute on its way at which its place was under a tornado warning, null when none was. */
export const firstWarned = (x: PastTornado): number | null => {
  const i = x.k.findIndex((v) => v >= 0);
  return i < 0 ? null : x.d[0] + i;
};

/** The stretch from the first to the last place with its strongest rating, in shares of the path. Null without ratings along it. */
export function strongest(x: PastTornado): { rating: number; from: number; to: number } | null {
  const s = x.s ?? "";
  const rating = Math.max(-1, ...[...s].map((c) => (c === "." ? -1 : Number(c))));
  if (rating < 0) return null;
  return { rating, from: s.indexOf(String(rating)) / s.length, to: (s.lastIndexOf(String(rating)) + 1) / s.length };
}

/**
 * The path in stretches with their strongest rating (-1: fewer than three ratings, or none), each as wide as the survey's
 * ratings lie there; where that isn't in the file, as wide as the tornado at its widest. `join`: so many of the survey's stretches in one.
 */
export function ribbon(x: PastTornado, join = 1): { rating: number; ring: LatLon[] }[] {
  if (!x.path) return [];
  const geo = plane(x.path[0]!);
  const line = x.path.map(geo.to);
  const along = lengths(line);
  const long = along.at(-1)!;
  const single = [...(x.s ?? ".")].map((c) => (c === "." ? -1 : Number(c)));
  const ratings = single.map((_, i) => Math.max(...single.slice(Math.floor(i / join) * join, (Math.floor(i / join) + 1) * join)));
  // Neighbours with the same rating are one piece.
  // At least 30 m, or a narrow one couldn't be seen.
  const most = Math.max(30, x.w * 0.9144) / 2;
  const widths = (i: number): [number, number] => {
    const [a, b] = [Math.floor(i / join) * join, Math.min(single.length, (Math.floor(i / join) + 1) * join)];
    const side = (k: number) => Math.max(0, ...x.q!.slice(2 * a, 2 * b).filter((_, j) => j % 2 === k)) * STEP_M;
    return x.q && ratings[i]! >= 0 ? [side(0), side(1)] : [most, most];
  };
  const pieces: { rating: number; from: number; to: number; wide: [number, number] }[] = [];
  ratings.forEach((rating, i) => {
    const last = pieces.at(-1);
    const [from, to] = [(long * i) / ratings.length, (long * (i + 1)) / ratings.length];
    const wide = widths(i);
    if (last?.rating === rating && last.wide.join() === wide.join()) last.to = to;
    else pieces.push({ rating, from, to, wide });
  });
  return pieces.map(({ rating, from, to, wide }) => {
    const mid = [placeAt(line, along, from), ...line.filter((_, i) => along[i]! > from + 1 && along[i]! < to - 1), placeAt(line, along, to)];
    const side = (k: number) =>
      mid.map((p, i) => {
        const [a, b] = [mid[Math.max(0, i - 1)]!, mid[Math.min(mid.length - 1, i + 1)]!];
        const l = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), 1e-6);
        return geo.from([p[0] - ((b[1] - a[1]) / l) * k, p[1] + ((b[0] - a[0]) / l) * k]);
      });
    const ring = [...side(wide[0]), ...side(-wide[1]).reverse()];
    return { rating, ring: [...ring, ring[0]!] };
  });
}

/** Where a label hangs on its point, as MapLibre names it: "bottom-right" is a text to the upper left. */
export type Anchor = "left" | "right" | "top" | "bottom" | "top-left" | "top-right" | "bottom-left" | "bottom-right";

/** The path in meters with the way it runs at a share of its length, looked at over a tenth of it: a small bend turns no label. */
function runs(x: PastTornado, share: number): { geo: ReturnType<typeof plane>; p: [number, number]; dir: [number, number] } {
  const geo = plane(x.path![0]!);
  const line = x.path!.map(geo.to);
  const along = lengths(line);
  const long = along.at(-1)!;
  const [a, b] = [placeAt(line, along, long * Math.max(0, share - 0.05)), placeAt(line, along, long * Math.min(1, share + 0.05))];
  const l = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), 1e-6);
  const p = placeAt(line, along, long * share);
  // Always looked at from west to east.
  const east = b[0] < a[0] ? -1 : 1;
  return { geo, p: [p[0], p[1]], dir: [(east * (b[0] - a[0])) / l, (east * (b[1] - a[1])) / l] };
}

/** How far the survey's outlines reach from a point on the path, straight out to one side. Null without any there. */
function edge(x: PastTornado, geo: ReturnType<typeof plane>, p: [number, number], out: [number, number]): number | null {
  let far: number | null = null;
  for (const { ring } of x.outlines) {
    const r = ring.map(geo.to).map(([e, n]): [number, number] => [(e - p[0]) * out[0] + (n - p[1]) * out[1], (e - p[0]) * out[1] - (n - p[1]) * out[0]]);
    // Each side of the ring that crosses the way out: [along it, across it].
    for (let i = 1; i < r.length; i++) {
      const [a, b] = [r[i - 1]!, r[i]!];
      if (a[1] > 0 === b[1] > 0) continue;
      const d = a[0] + ((b[0] - a[0]) * a[1]) / (a[1] - b[1]);
      if (d > 0 && d > (far ?? 0)) far = d;
    }
  }
  return far;
}

/** A label's place beside the path, off its widest or the survey's outlines: on the upper side or the lower one, with the corner that turns away from the line. */
export function beside(x: PastTornado, share: number, upper: boolean): { at: LatLon; anchor: Anchor } {
  const { geo, p, dir } = runs(x, share);
  const out: [number, number] = upper ? [-dir[1], dir[0]] : [dir[1], -dir[0]];
  const k = edge(x, geo, p, out) ?? Math.max(30, x.w * 0.9144) * 0.5;
  const at = geo.from([p[0] + out[0] * k, p[1] + out[1] * k]);
  const slope = dir[1];
  if (Math.abs(slope) < 0.2) return { at, anchor: upper ? "bottom" : "top" };
  if (Math.abs(slope) > 0.95) return { at, anchor: slope > 0 === upper ? "right" : "left" };
  return { at, anchor: `${upper ? "bottom" : "top"}-${slope > 0 === upper ? "right" : "left"}` };
}

/** Where the time stands at the marker: off the line, and to the side with room for it. `across`: from west (0) to east (1) on the map. */
export function timeAnchor(x: PastTornado, share: number, across: number): Anchor {
  const slope = runs(x, share).dir[1];
  // A steep path has room on both sides: the ratings are on the other one.
  if (Math.abs(slope) > 0.95) return slope > 0 ? "right" : "left";
  const flat = Math.abs(slope) < 0.2;
  if (across < 0.3) return !flat && slope > 0 ? "top-left" : "bottom-left";
  if (across > 0.7) return !flat && slope < 0 ? "top-right" : "bottom-right";
  return flat ? "bottom" : slope > 0 ? "bottom-right" : "bottom-left";
}

/** The zoom at which the whole path is about 300 pixels long. */
export function wholeZoom(x: PastTornado): number {
  const lat = (x.path![0]!.lat * Math.PI) / 180;
  const geo = plane(x.path![0]!);
  return Math.log2((300 * 78_271.5 * Math.cos(lat)) / Math.max(100, lengths(x.path!.map(geo.to)).at(-1)!));
}

/** At most so many stretches on the whole path: at 300 pixels, narrower ones are only stripes. */
const MOST_STRETCHES = 24;
/** The ribbon for each zoom: from the whole path on, with every step closer half as many stretches in one, down to the survey's own. */
export function ribbonSteps(x: PastTornado): { from: number; to: number; join: number }[] {
  const n = x.s?.length ?? 1;
  const z = Math.round(wholeZoom(x));
  const steps = Math.max(0, Math.ceil(Math.log2(n / MOST_STRETCHES)));
  return Array.from({ length: steps + 1 }, (_, i) => ({ from: i ? z + i : 0, to: i === steps ? 99 : z + i + 1, join: 2 ** (steps - i) }));
}

/** From where the map in 3D looks: the path runs across the picture, with north away from the one who looks. */
export function sideView(x: PastTornado): number {
  const [a, b] = [x.path?.[0] ?? x.start, x.path?.at(-1) ?? x.end];
  const { to } = plane(a);
  const [e, n] = to(b);
  const along = (Math.atan2(e, n) * 180) / Math.PI;
  const across = along > 0 ? along - 90 : along + 90;
  return Math.round(across);
}

/** The year's places along the path, each with the zoom from which it's shown: two on the whole path, twice as many with every step closer. */
export function yearPlaces(x: PastTornado): { share: number; from: number }[] {
  const z = wholeZoom(x);
  const out = [{ share: 0.2, from: 0 }, { share: 0.8, from: z }];
  for (let n = 2; n <= 5; n++) for (let i = 1; i < 2 ** (n + 1); i += 2) out.push({ share: i / 2 ** (n + 1), from: z + n - 0.5 });
  return out;
}

/** One label for each stretch between two ratings, at its middle; for a map of outlines only the strongest, until they're big enough for their own. */
export function ratingPlaces(x: PastTornado, join = 1): { share: number; rating: number }[] {
  if (x.outlines.length) {
    const top = strongest(x);
    return top ? [{ share: (top.from + top.to) / 2, rating: top.rating }] : [];
  }
  const one = x.s ?? "";
  const s = [...one].map((_, i) => [...one.slice(Math.floor(i / join) * join, (Math.floor(i / join) + 1) * join)].sort().at(-1)!).join("");
  return [...s.matchAll(/(\d)\1*/g)].map((m) => ({ share: (m.index + m[0].length / 2) / s.length, rating: Number(m[1]) }));
}
