/**
 * The reports near the place as one list: official NWS storm reports and spotters' posts, newest first. Pure;
 * components/radar/reports-tab draws it, and Radar's tabs count it. Daily shows a few of a whole day's
 * (components/community/nearby-reports).
 */
import type { PostDto } from "./community";
import { reportTitle } from "./feeds/storm-parse";
import type { StormReport } from "./feeds/storm-reports";
import { haversineKm, type BBox, type LatLon } from "./geo";
import type { Translator } from "./i18n/core";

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

/** A day of a snowstorm has hundreds around one place: the newest of them say enough. */
const NEAR_MAX = 150;
/** Farther than this, the nearest report says nothing about here. */
const NEAREST_KM = 1500;

/** The reports around a place, newest first; with none there, the nearest one. */
export function reportsNear(reports: readonly StormReport[], place: LatLon, radiusKm: number): { reports: StormReport[]; nearest?: StormReport } {
  const near: StormReport[] = [];
  let nearest: StormReport | undefined;
  let km = NEAREST_KM;
  for (const r of reports) {
    const d = haversineKm(place, r);
    if (d <= radiusKm) near.push(r);
    if (d < km) [nearest, km] = [r, d];
  }
  if (near.length || !nearest) return { reports: near.sort((a, b) => b.time.localeCompare(a.time)).slice(0, NEAR_MAX) };
  return { reports: [], nearest };
}

/** 40 km farther off counts like an hour older. */
const KM_PER_HOUR = 40;

/**
 * The few worth showing where there's room for `n`: what is recent and close, newest first. A spotter's post is
 * always among them when there is one, or a day of official snow totals would leave no room for it.
 */
export function worthShowing(list: readonly NearbyReport[], n: number, now: number): NearbyReport[] {
  const old = (r: NearbyReport) => (now - r.at) / HOUR_MS + r.km / KM_PER_HOUR;
  // Two people measuring the same at the same place, or one report sent again, is one thing to read about.
  const same = new Set<string>();
  const best = [...list]
    .sort((a, b) => old(a) - old(b))
    .filter((r) => {
      if (r.kind === "post") return true;
      const key = `${r.report.kind}|${r.report.magnitude}|${r.report.place || r.id}`;
      return !same.has(key) && !!same.add(key);
    });
  const top = best.slice(0, n);
  const post = best.find((r) => r.kind === "post");
  if (post && !top.includes(post)) top.splice(-1, 1, post);
  return list.filter((r) => top.includes(r));
}

/** An official report a spotter's post was confirmed with is the same thing seen twice: the post says so itself. */
export function withoutConfirmed(reports: readonly StormReport[], posts: readonly PostDto[]): StormReport[] {
  const said = new Set(posts.flatMap((p) => (p.nws ? [p.nws.id] : [])));
  return reports.filter((r) => !said.has(r.id));
}

/** "Hail 2.00 in", "Gust 63 mph", "Funnel cloud". */
export function officialTitle(r: Pick<StormReport, "kind" | "typeText">, magnitude: string | null, t: Translator): string {
  if (r.kind === "wind" && magnitude) return t("Gust {speed}", { speed: magnitude });
  const title = t(reportTitle(r.typeText));
  return magnitude ? `${title} ${magnitude}` : title;
}

/** What was written with an official report, without the codes that mean something to computers only; null when nothing is left. */
export function remarkText(remark: string | null): string | null {
  const text = (remark ?? "").replace(/Observation Site ID:.*$/s, "").replace(/&&/g, "").replace(/\s+/g, " ").trim();
  return text || null;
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
