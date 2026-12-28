/** What the list of reports nearby leaves out, and its words. */
import type { PostDto } from "./community";
import type { StormReport } from "./feeds/storm-reports";
import { type NearbyReport, HOUR_MS } from "./nearby-reports";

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

/** What was written with an official report, without the codes that mean something to computers only; null when nothing is left. */
export function remarkText(remark: string | null): string | null {
  const text = (remark ?? "").replace(/Observation Site ID:.*$/s, "").replace(/&&/g, "").replace(/\s+/g, " ").trim();
  return text || null;
}
