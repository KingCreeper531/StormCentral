/**
 * What's new in the country's list of storm reports since the one a page already has. The list is asked for every 2 minutes
 * and only a handful of its hundreds are new each time, so `/api/storm-reports?have=<version>` answers with those
 * (lib/server/report-versions.ts) and the page puts the list together again. Loaded when a page first asks again (hooks/queries).
 */
import type { StormReport, StormReportsResponse } from "./feeds/storm-reports";

export interface ReportChanges {
  /** The version these are the changes to. */
  since: string;
  /** The version the list has with them. */
  version: string;
  hours: number;
  updated: string;
  /** Reports that are new or read otherwise now. */
  changed: StormReport[];
  /** Ids of those that are no longer in the list: too old by now, or taken back. */
  gone: string[];
  /** How many there are with the changes. */
  count: number;
}

/** The order of the server's list (feeds/storm-parse: parseLsrGeoJson). Not taken from there: sharing it costs every page's first load 0.3 KB. */
export const newestFirst = (a: StormReport, b: StormReport) => b.time.localeCompare(a.time) || a.id.localeCompare(b.id);

/** The whole list as of now, from the one before and its changes; null when they don't fit together, and it has to be loaded whole. */
export function withChanges(before: StormReportsResponse | undefined, now: ReportChanges): StormReportsResponse | null {
  if (!before?.version || before.version !== now.since) return null;
  const out = new Set([...now.gone, ...now.changed.map((r) => r.id)]);
  const reports = out.size ? [...before.reports.filter((r) => !out.has(r.id)), ...now.changed].sort(newestFirst) : before.reports;
  return reports.length === now.count ? { reports, hours: now.hours, updated: now.updated, version: now.version } : null;
}

/** Asks for the list, or for what's new since `before`. */
export async function newestReports(path: string, before: StormReportsResponse | undefined, get: <T>(path: string) => Promise<T>): Promise<StormReportsResponse> {
  if (!before?.version) return get<StormReportsResponse>(path);
  const answer = await get<StormReportsResponse | ReportChanges>(`${path}&have=${before.version}`);
  return "reports" in answer ? answer : (withChanges(before, answer) ?? get<StormReportsResponse>(path));
}
