/**
 * How close the forecast was: what the daily job (record/) saves and counts, and what the page picks from it.
 * The rules are in record/README.md, written before the first number. No requests and no packages in here: the job
 * runs without them.
 */
import { haversineKm, type LatLon } from "./geo";

/** Days ahead: 1 is tomorrow. */
export const LEADS = 7;
/** The Weather Service's forecast reaches the seventh day only at some places: that one is ours alone. */
export const NWS_LEADS = 6;
/** "Within 3°" is in whole °F, as the app shows them. */
export const CLOSE_F = 3;
/** A chance (%) from here on says that it will rain. */
export const SAYS_RAIN = 50;
/** Inches measured that count as rain. A trace is less. */
export const RAIN_IN = 0.01;
/** The days that are counted: this many up to the last one measured. */
export const WINDOW = 30;
/** Fewer counted days than this and no share is said. */
export const ENOUGH = 14;
/** An airport further off than this says nothing about a place. */
const NEAR_KM = 160;

/** High and low (whole °F) and the chance of rain (%), as the app would have shown them; null for a day without all three. */
export type Said = [high: number, low: number, chance: number] | null;
/** High, low (°F) and rain (inches; 0 for none or a trace). */
export type Measured = [high: number, low: number, rain: number];

/** What was said on one day, for each airport: days 1 to 7 ahead. */
export interface SavedDay {
  day: string;
  /** When (ISO); more than once when a second run had to add what the first one missed. */
  saved: string[];
  /** Open-Meteo calls used, by every run of the day. */
  calls: number;
  ours: Record<string, Said[]>;
  nws: Record<string, Said[]>;
  /** Why there's nothing, or what is missing. */
  trouble?: string[];
}

export interface MeasuredDay {
  day: string;
  /** When it was read (ISO). */
  read: string;
  at: Record<string, Measured>;
}

export interface Airport extends LatLon {
  id: string;
  name: string;
  state: string;
}

/** Of `n` counted forecasts: how many highs and lows were within 3°, and how often rain or no rain was right. */
export interface Hits {
  high: number;
  low: number;
  rain: number;
}
export interface Lead {
  n: number;
  ours: Hits;
  /** Null where the Weather Service rarely has a forecast (seven days ahead). */
  nws: Hits | null;
}
export type Measure = keyof Hits;

/** The high or low for tomorrow that was furthest off. */
export interface Miss {
  day: string;
  what: "high" | "low";
  ours: number;
  nws: number;
  measured: number;
}

export interface AirportRecord extends Airport {
  /** By days ahead, tomorrow first. */
  leads: Lead[];
  worst: Miss | null;
}

/** The one file the app reads (record.json on the data branch). */
export interface RecordFile {
  updated: string;
  /** The first day a forecast was saved. */
  since: string | null;
  /** The last measured day that is counted, and how many are in it. */
  last: string | null;
  days: number;
  /** Days since then on which no forecast was saved, in the same 30 days, with why. */
  gaps: { day: string; why: string }[];
  country: Lead[];
  airports: AirportRecord[];
}

/** What the page gets: the country, and the three nearest airports. */
export interface ForecastRecord extends Omit<RecordFile, "airports"> {
  near: (AirportRecord & { distanceKm: number })[];
  /** How many airports the country's figures are from. */
  places: number;
}

export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

const none = (): Hits => ({ high: 0, low: 0, rain: 0 });
export const noLeads = (): Lead[] => Array.from({ length: LEADS }, (_, i) => ({ n: 0, ours: none(), nws: i < NWS_LEADS ? none() : null }));

function score(to: Hits, said: NonNullable<Said>, was: Measured) {
  if (Math.abs(said[0] - was[0]) <= CLOSE_F) to.high++;
  if (Math.abs(said[1] - was[1]) <= CLOSE_F) to.low++;
  if (said[2] >= SAYS_RAIN === was[2] >= RAIN_IN) to.rain++;
}

/** Adds leads up: the three nearest airports as one. */
export function sumLeads(all: readonly (readonly Lead[])[]): Lead[] {
  const out = noLeads();
  for (const leads of all)
    leads.forEach((l, i) => {
      const to = out[i];
      if (!to) return;
      to.n += l.n;
      for (const m of ["high", "low", "rain"] as const) {
        to.ours[m] += l.ours[m];
        if (to.nws && l.nws) to.nws[m] += l.nws[m];
      }
    });
  return out;
}

/**
 * Counts everything again from the saved days. A forecast counts when we, the Weather Service and the measurement all
 * have that airport and day in full, so both are judged by the very same cases. Seven days ahead there is only ours.
 */
export function countRecord(airports: readonly Airport[], saved: readonly SavedDay[], measured: readonly MeasuredDay[], today: string, now = new Date().toISOString()): RecordFile {
  const byDay = new Map(saved.map((s) => [s.day, s]));
  const has = (s: SavedDay | undefined) => !!s && Object.keys(s.ours).length > 0;
  const since = saved.filter(has).map((s) => s.day).sort()[0] ?? null;
  const last = measured.map((m) => m.day).sort().at(-1) ?? null;
  const from = last && addDays(last, 1 - WINDOW);
  const inWindow = measured.filter((m) => from && m.day >= from);
  const records = airports.map((a): AirportRecord => ({ ...a, leads: noLeads(), worst: null }));
  const counted = new Set<string>();
  for (const was of inWindow)
    for (let ahead = 1; ahead <= LEADS; ahead++) {
      const s = byDay.get(addDays(was.day, -ahead));
      if (!s) continue;
      for (const r of records) {
        const [ours, nws, m] = [s.ours[r.id]?.[ahead - 1], s.nws[r.id]?.[ahead - 1], was.at[r.id]];
        const lead = r.leads[ahead - 1]!;
        if (!ours || !m || (lead.nws && !nws)) continue;
        lead.n++;
        score(lead.ours, ours, m);
        if (lead.nws && nws) score(lead.nws, nws, m);
        if (ahead > 1 || !nws) continue;
        counted.add(was.day);
        for (const [what, i] of [["high", 0], ["low", 1]] as const)
          if (!r.worst || Math.abs(ours[i] - m[i]) > Math.abs(r.worst.ours - r.worst.measured)) r.worst = { day: was.day, what, ours: ours[i], nws: nws[i], measured: m[i] };
      }
    }
  const gaps: RecordFile["gaps"] = [];
  const first = since && from ? (since > from ? since : from) : since;
  // Today may still get its forecast.
  if (first) for (let d = first; d < today; d = addDays(d, 1)) if (!has(byDay.get(d))) gaps.push({ day: d, why: byDay.get(d)?.trouble?.[0] ?? "The job didn't run." });
  return { updated: now, since, last: counted.size ? last : null, days: counted.size, gaps, country: sumLeads(records.map((r) => r.leads)), airports: records };
}

/** The nearest three airports that have been counted at all, or that will be: none for a place far from all of them. */
export function recordNear(file: RecordFile, place: LatLon): ForecastRecord {
  const { airports, ...rest } = file;
  const near = airports
    .map((a) => ({ ...a, distanceKm: haversineKm(place, a) }))
    .filter((a) => a.distanceKm <= NEAR_KM)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, 3);
  return { ...rest, near, places: airports.length };
}

/** How much closer one has to be, in points of the share, to be called closer. */
const APART = 0.02;

/** By days ahead: where we were closer, where the Weather Service was, and where there's nothing between them. Only leads with enough cases. */
export function whoWasCloser(leads: readonly Lead[], what: Measure, enough: number): { ours: number[]; nws: number[]; same: number[] } {
  const out = { ours: [] as number[], nws: [] as number[], same: [] as number[] };
  leads.forEach((l, i) => {
    if (l.n < enough || !l.nws) return;
    const by = (l.ours[what] - l.nws[what]) / l.n;
    (by >= APART ? out.ours : by <= -APART ? out.nws : out.same).push(i + 1);
  });
  return out;
}
