/**
 * The reports near the place as one list: official NWS storm reports and spotters' posts, newest first. Pure;
 * components/radar/reports-tab draws it, and Radar's tabs count it.
 */
import type { PostDto } from "./community";
import type { StormReport } from "./feeds/storm-reports";
import { haversineKm, type BBox, type LatLon } from "./geo";

export type NearbyReport =
  | { kind: "lsr"; id: string; at: number; km: number; report: StormReport }
  | { kind: "post"; id: string; at: number; km: number; post: PostDto };

/** Hours of storm reports on the radar's map and in its lists. */
export const LSR_HOURS = 6;
const HOUR_MS = 3_600_000;

/** The reports of the last `hours` within `radiusKm`, newest first. A report's clock can run a little ahead of ours. */
export function nearbyReports(reports: readonly StormReport[], posts: readonly PostDto[], place: LatLon, { radiusKm, now, hours }: { radiusKm: number; now: number; hours: number }): NearbyReport[] {
  const since = now - hours * HOUR_MS;
  const out: NearbyReport[] = [];
  for (const report of reports) {
    const at = Date.parse(report.time);
    const km = haversineKm(place, report);
    if (at >= since && km <= radiusKm) out.push({ kind: "lsr", id: report.id, at, km, report });
  }
  for (const post of posts) {
    const km = haversineKm(place, post);
    if (post.createdAt >= since && km <= radiusKm) out.push({ kind: "post", id: post.id, at: post.createdAt, km, post });
  }
  return out.sort((a, b) => b.at - a.at || a.km - b.km || (a.id < b.id ? -1 : 1));
}

/** The box that holds everything within `radiusKm` of a place, in whole tenths of a degree. */
export function boxAround({ lat, lon }: LatLon, radiusKm: number): BBox {
  const dLat = radiusKm / 110.6;
  const dLon = radiusKm / (111.3 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
  const down = (v: number) => Math.floor(v * 10) / 10;
  const up = (v: number) => Math.ceil(v * 10) / 10;
  return { west: Math.max(-180, down(lon - dLon)), south: Math.max(-90, down(lat - dLat)), east: Math.min(180, up(lon + dLon)), north: Math.min(90, up(lat + dLat)) };
}

/** Whether one box lies wholly inside another. */
export const holdsBox = (outer: BBox, inner: BBox) => outer.west <= inner.west && outer.south <= inner.south && outer.east >= inner.east && outer.north >= inner.north;

const TITLE_MAX = 64;

/** A post's first sentence as its title in a list, cut at a word when it's long. Empty for a post without words. */
export function postTitle(body: string): string {
  const line = body.trim().split(/\r?\n/, 1)[0]!.trim();
  const first = /^(.{4,}?)[.!?](?=\s|$)/.exec(line)?.[1] ?? line.replace(/[.!?]+$/, "");
  if (first.length <= TITLE_MAX) return first;
  const cut = first.slice(0, TITLE_MAX);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), TITLE_MAX * 0.6)).replace(/[\s,;:]+$/, "")}…`;
}
