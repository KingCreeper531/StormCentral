/** The record of the automatic storm outlook as the daily job writes it (outlook/count.ts) and /outlook-record shows it. The rules are in outlook/RECORD.md. */

/** The first counted day, from 12 UTC. The rules were on main before it. */
export const FIRST_DAY = "2026-12-24";

export const REPORT_KINDS = ["tornado", "hail", "wind"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

/** Up to these sizes in km², and above the last. */
export const SIZES = [20_000, 40_000, 80_000, 120_000];

/** What is counted, summed over outlooks. Pairs are [all, those that had it]. */
export interface Tally {
  outlooks: number;
  areas: [number, number];
  /** By size, SIZES. */
  sizes: [number, number][];
  /** Reports in the outlooks' hours, and those inside an area; by REPORT_KINDS below. */
  reports: [number, number];
  kinds: [number, number][];
  /** Squares drawn, and those with a report within 40 km. */
  ground: [number, number];
  /** Squares drawn by the text's chance for a place, in tenths from 0 to 10: how many, the sum of the chances, how many had a report. */
  places: [number, number, number][];
}

/** A share of 100 with its 90 % range, or null when there's nothing to take it of. */
export type Share = { is: number; from: number; to: number } | null;
export interface Shares {
  right: Share;
  found: Share;
  /** Of the lower 48 states, on average over the outlooks. */
  drawn: Share;
  /** Of the drawn ground, what had a report within 40 km. */
  hit: Share;
}

/** Hours without an outlook that counts: nothing to work with at NOAA, ours, or one that went out too late. */
export interface Gaps {
  data: number;
  ours: number;
  late: number;
}

/** What the page reads. */
export interface OutlookRecord {
  v: 1;
  made: string;
  /** For the job: the first day of the outage someone was mailed about. */
  told?: string;
  /** Days whose reports couldn't be had. */
  uncounted: string[];
  /** One for each version of the formula, the newest first. */
  versions: {
    formula: string;
    since: string;
    until: string;
    /** Days with an outlook, with enough of them (ENOUGH), with an area, and with something in each row of `sizes`, `kinds` and `places`. */
    days: { all: number; full: number; withAreas: number; sizes: number[]; kinds: number[]; places: number[] };
    gaps: Gaps;
    ours: { all: Tally; tested: Tally; between: Tally };
    simple: { all: Tally; tested: Tally; between: Tally };
    /** Null until there are enough days, areas and days with areas; each part of it also until it has enough days with areas of its own. */
    shares: { ours: Record<"all" | "tested" | "between", Shares | null>; simple: Record<"all" | "tested" | "between", Shares | null> } | null;
    /** The day the stop line was reached: the experiment has failed in real use. It stays, also after better days. */
    stop: string | null;
    /** Every day: outlooks, areas, right ones, reports asked, found. */
    list: [day: string, outlooks: number, areas: number, right: number, reports: number, found: number][];
  }[];
}

/** One stormy day alone can have 30 areas, and says as much as one day does. */
export const ENOUGH = { days: 14, outlooks: 12, areas: 30, withAreas: 10 };
/** What a single row needs for a share. */
export const ENOUGH_ROW = { days: 5, areas: 10, reports: 30, squares: 300 };
export const STOP = { days: 30, under: 0.5 };
