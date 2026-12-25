/** What the page says and draws of one past tornado, worked out from its file. The map and the sentences use the same numbers. */
import type { LatLon } from "../geo";
import type { PastTornado } from "./format";
import { lengths, placeAt, plane } from "./line";

const ZONES: Record<number, string> = { 4: "America/Puerto_Rico", 5: "America/New_York", 6: "America/Chicago", 7: "America/Denver", 8: "America/Los_Angeles", 9: "America/Anchorage", 10: "Pacific/Honolulu" };
/** The time zone where it was: the record only has standard time's hours, and Arizona's clocks don't change. */
export const zoneOf = ({ z, g }: Pick<PastTornado, "z" | "g">): string => (g === "AZ" ? "America/Phoenix" : (ZONES[z] ?? "UTC"));

export interface Moment {
  minute: number;
  at: LatLon;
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
  return { minute: m, at: geo.from(placeAt(line, lengths(line), s)), known: x.t.some((k) => k[1] === m), between: [a[1], b[1]], warned: x.k[m - x.d[0]] ?? null };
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

/** The path as wide as the tornado at its widest, in stretches with their strongest rating (-1: fewer than three ratings, or none). */
export function ribbon(x: PastTornado): { rating: number; ring: LatLon[] }[] {
  if (!x.path) return [];
  const geo = plane(x.path[0]!);
  const line = x.path.map(geo.to);
  const along = lengths(line);
  const long = along.at(-1)!;
  const ratings = [...(x.s ?? ".")].map((c) => (c === "." ? -1 : Number(c)));
  // Neighbours with the same rating are one piece.
  const pieces: { rating: number; from: number; to: number }[] = [];
  ratings.forEach((rating, i) => {
    const last = pieces.at(-1);
    const [from, to] = [(long * i) / ratings.length, (long * (i + 1)) / ratings.length];
    if (last?.rating === rating) last.to = to;
    else pieces.push({ rating, from, to });
  });
  // At least 30 m, or a narrow one couldn't be seen.
  const half = Math.max(30, x.w * 0.9144) / 2;
  return pieces.map(({ rating, from, to }) => {
    const mid = [placeAt(line, along, from), ...line.filter((_, i) => along[i]! > from + 1 && along[i]! < to - 1), placeAt(line, along, to)];
    const side = (k: number) =>
      mid.map((p, i) => {
        const [a, b] = [mid[Math.max(0, i - 1)]!, mid[Math.min(mid.length - 1, i + 1)]!];
        const l = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), 1e-6);
        return geo.from([p[0] - ((b[1] - a[1]) / l) * k, p[1] + ((b[0] - a[0]) / l) * k]);
      });
    const ring = [...side(half), ...side(-half).reverse()];
    return { rating, ring: [...ring, ring[0]!] };
  });
}
