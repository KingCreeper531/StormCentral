import type { WarningKey } from "../what-came-key";
import { cached } from "./cache";
import { withEmergencies } from "./emergencies";
import { withRealEnds } from "./real-ends";
import { parsePointWarnings } from "./storm-history-parse";
import { trueNow } from "./true-time";
import type { Feed } from "./types";
import { HttpError } from "../api/http";
import { badParams, parseLatLon, upstreamJson } from "./upstream";

const DAY = 86_400_000;
export const RECENT_DAYS = 7;

/** A storm warning that held the place and is over. */
export interface RecentWarning {
  /** "Tornado Warning" */
  name: string;
  issued: string;
  ended: string;
  key: WarningKey;
}

export interface RecentWarnings {
  warnings: RecentWarning[];
  /** False where the National Weather Service most likely doesn't warn (a rough outline: a few US islands are outside it), and no warning says little. */
  covered: boolean;
}

/** The tornado, severe thunderstorm and flash flood warnings that ended in the last week, the newest first. */
export async function recentWarnings(raw: unknown, now: number): Promise<RecentWarning[]> {
  if (!Array.isArray((raw as { sbws?: unknown } | null)?.sbws)) throw new HttpError("The warnings archive sent something else", 502);
  const listed = parsePointWarnings(raw, now - RECENT_DAYS * DAY, now);
  // One whose real end can't be had fails the list: it may still be in effect. Nobody extends one for days.
  const warnings = await withEmergencies(await withRealEnds(listed, (w) => Date.parse(w.expires) < now && now - Date.parse(w.expires) < 2 * DAY));
  return warnings
    .flatMap((w) => (w.key && Date.parse(w.expires) < now ? [{ name: w.name, issued: w.issued, ended: w.expires, key: w.key }] : []))
    .reverse();
}

/** GET /api/recent-warnings?lat&lon: storm warnings of the last 7 days that covered the place and are over (IEM's archive, a few KB). */
export const recentWarningsFeed: Feed<RecentWarnings> = {
  path: "/api/recent-warnings",
  maxAge: 300,
  async load(sp) {
    const p = parseLatLon(sp);
    if (!p) throw badParams("lat and lon are required");
    // 100 m: a warning's edge can run through a town.
    const at = `lat=${p.lat.toFixed(3)}&lon=${p.lon.toFixed(3)}`;
    const raw = await cached(`recent-warnings:${at}`, 300_000, () => {
      const day = (t: number) => new Date(t).toISOString().slice(0, 10);
      // The days are of when a warning began, and the last one isn't included: a day more on both ends.
      return upstreamJson<unknown>(`https://mesonet.agron.iastate.edu/json/sbw_by_point.py?${at}&sdate=${day(trueNow() - (RECENT_DAYS + 2) * DAY)}&edate=${day(trueNow() + 2 * DAY)}`, { timeoutMs: 20_000, picked: true });
    });
    const warnings = await recentWarnings(raw, trueNow());
    return { warnings, covered: warnings.length > 0 || (await (await import("./everything")).warnsAt(p)) };
  },
};
