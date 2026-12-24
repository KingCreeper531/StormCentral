/**
 * Every storm-based warning whose area covered a place since 2008, from the Iowa Environmental Mesonet's archive
 * (`sbw_by_point`, 100 to 400 KB), as a short list of storm days. Before October 2007 warnings were for whole counties,
 * and the report of a single day begins in 2008 (FIRST_DATE), so that's where this begins.
 */
import type { LatLon } from "../geo";
import { FIRST_DATE } from "./storm-history-parse";
import { iemTime } from "./storm-parse";

/** The kinds that are listed, by VTEC phenomenon, in this order. Flood warnings stay out: they last for days. */
export const PAST_KINDS = { TO: "Tornado Warning", SV: "Severe Thunderstorm Warning", FF: "Flash Flood Warning", EW: "Extreme Wind Warning", SQ: "Snow Squall Warning", DS: "Dust Storm Warning" } as const;
export type PastKind = keyof typeof PAST_KINDS;
export const KINDS = Object.keys(PAST_KINDS) as PastKind[];

/** One storm day (12:00 to 12:00 UTC, as in the report) with how many warnings of each kind. */
export interface PastDay {
  date: string;
  counts: Partial<Record<PastKind, number>>;
}

export interface PastWarnings {
  place: LatLon;
  /** Newest first. */
  days: PastDay[];
}

const HALF_DAY_MS = 12 * 3_600_000;

/** The storm day a moment belongs to: until 12:00 UTC it's still the day before. */
export const stormDateOf = (iso: string): string => new Date(Date.parse(iso) - HALF_DAY_MS).toISOString().slice(0, 10);

export function parsePastWarnings(raw: unknown): PastDay[] {
  const list = (raw as { sbws?: unknown })?.sbws;
  if (!Array.isArray(list)) throw new Error("The warnings archive sent something else");
  const seen = new Set<string>();
  const days = new Map<string, PastDay["counts"]>();
  for (const w of list as Record<string, unknown>[]) {
    if (!w || typeof w !== "object" || w.significance !== "W" || !Object.hasOwn(PAST_KINDS, String(w.phenomena))) continue;
    const issued = iemTime(w.issue);
    if (!issued) continue;
    const date = stormDateOf(issued);
    // The archive lists some warnings twice, when an update of them has a line of its own.
    const key = `${w.wfo}-${w.phenomena}-${w.eventid}-${issued.slice(0, 4)}`;
    if (date < FIRST_DATE || seen.has(key)) continue;
    seen.add(key);
    const counts = days.get(date) ?? {};
    const kind = w.phenomena as PastKind;
    counts[kind] = (counts[kind] ?? 0) + 1;
    days.set(date, counts);
  }
  return [...days].map(([date, counts]) => ({ date, counts })).sort((a, b) => b.date.localeCompare(a.date));
}

/** How many warnings of a kind, or of all of them, there were in these days. */
export const totalOf = (days: readonly PastDay[], kind?: PastKind): number =>
  days.reduce((sum, d) => sum + (kind ? (d.counts[kind] ?? 0) : Object.values(d.counts).reduce((a, b) => a + b, 0)), 0);

/** For each year from the first to `lastYear`, how many days had a warning (of that kind): two warnings in one evening are one storm to most people. */
export function daysByYear(days: readonly PastDay[], lastYear: number, kind?: PastKind): { year: number; days: number }[] {
  const first = Number(FIRST_DATE.slice(0, 4));
  const by = new Map<number, number>();
  for (const d of days) if (!kind || d.counts[kind]) by.set(Number(d.date.slice(0, 4)), (by.get(Number(d.date.slice(0, 4))) ?? 0) + 1);
  return Array.from({ length: Math.max(0, lastYear - first + 1) }, (_, i) => ({ year: first + i, days: by.get(first + i) ?? 0 }));
}
