/**
 * How close the forecast was: what the daily job (record/) saves and counts, and what the page picks from it.
 * The rules are in record/README.md, written before the first number. No requests and no packages in here: the job
 * runs without them.
 */
import { haversineKm, type LatLon } from "./geo";

/** Days ahead: 1 is tomorrow. */
export const LEADS = 7;
/** Of ours days 8 and 9 are saved too: neither counted nor shown, until enough of them are measured (record/README.md). */
export const SAVED_LEADS = 9;
/** The Weather Service's forecast reaches the seventh day only at some places: that one is ours alone. */
export const NWS_LEADS = 6;
/** "Within 3°" is in whole °F, as the app shows them. */
export const CLOSE_F = 3;
/** A chance (%) from here on says that it will rain. */
export const SAYS_RAIN = 50;
/** "About 30%", as on the website's Discoveries page. */
const ABOUT_30 = [25, 34] as const;
/** Inches measured that count as rain. A trace is less. */
export const RAIN_IN = 0.01;
/**
 * A report this far (°F) from both forecasts for tomorrow is broken: a low of 99 in Montana. On 123 days at 177 airports
 * that found two, both without hourly readings to back them; the largest real miss of both was 21.
 */
const BROKEN_F = 25;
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

/** What changed with each formula (lib/us-mix `MIX_FORMULA`) after the first. In English; the page translates it. */
export const CHANGES: Readonly<Record<number, string>> = {
  2: "From {day} on, our lows in mountains and valleys are worked out in a new way. The count goes on.",
};

/** What was said on one day, for each airport: days 1 to 7 ahead, ours since December 2026 to 9 (`SAVED_LEADS`). */
export interface SavedDay {
  day: string;
  /** When (ISO); more than once when a second run had to add what the first one missed. */
  saved: string[];
  /** Open-Meteo calls used, by every run of the day. */
  calls: number;
  /** Which formula ours was made with (lib/us-mix `MIX_FORMULA`); the first when missing. */
  formula?: number;
  /** In what share of the hours at hand Open-Meteo's best match was the HRRR (record/base.ts). */
  hrrr?: number;
  ours: Record<string, Said[]>;
  nws: Record<string, Said[]>;
  /** Which run ours for an airport came from, by its place in `saved`; the first run's (0) aren't named. */
  later?: Record<string, number>;
  /** Ours is there for fewer than nine airports in ten. */
  short?: true;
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
  /** How many more (or fewer) hits than the other one chance could give, in 19 of 20 cases. A larger difference is a clear one. */
  luck: Hits;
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
  /** The days on which our formula changed (`CHANGES`), as long as days from before it are counted. */
  changes?: { day: string; formula: number }[];
  country: Lead[];
  /** Our forecasts for tomorrow that said about 30% (25 to 34), and how many of those days had rain. */
  about30: { n: number; rained: number };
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
export const noLeads = (): Lead[] => Array.from({ length: LEADS }, (_, i) => ({ n: 0, ours: none(), luck: none(), nws: i < NWS_LEADS ? none() : null }));

const broken = (was: Measured, ours: Said | undefined, nws: Said | undefined) =>
  !!ours && !!nws && ([0, 1] as const).some((i) => Math.abs(ours[i] - was[i]) > BROKEN_F && Math.abs(nws[i] - was[i]) > BROKEN_F);

function score(to: Hits, said: NonNullable<Said>, was: Measured) {
  if (Math.abs(said[0] - was[0]) <= CLOSE_F) to.high++;
  if (Math.abs(said[1] - was[1]) <= CLOSE_F) to.low++;
  if (said[2] >= SAYS_RAIN === was[2] >= RAIN_IN) to.rain++;
}

const MEASURES = ["high", "low", "rain"] as const;
const tenth = (v: number) => Math.round(v * 10) / 10;

/** At one airport: of the days on which only one of the two was right, a coin would give either half. One more is for whole days. */
export const luckOf = (onlyOne: number) => (onlyOne ? tenth(1 + 1.96 * Math.sqrt(onlyOne)) : 0);

/** In the whole country one day's airports have the same weather, so it's the days that are drawn, not the airports. `diffs`: our hits less theirs, by day. */
export function luckByDays(diffs: readonly number[]): number {
  const k = diffs.length;
  if (k < 2) return 0;
  const mean = diffs.reduce((a, b) => a + b, 0) / k;
  return tenth(1.96 * Math.sqrt((k / (k - 1)) * diffs.reduce((a, d) => a + (d - mean) ** 2, 0)));
}

/**
 * Adds leads up: the three nearest airports as one. Their luck is added in full, as if all three had it on the same
 * days: neighbours have the same weather, and this never calls too little a clear difference.
 */
export function sumLeads(all: readonly (readonly Lead[])[]): Lead[] {
  const out = noLeads();
  for (const leads of all)
    leads.forEach((l, i) => {
      const to = out[i];
      if (!to) return;
      to.n += l.n;
      for (const m of MEASURES) {
        to.ours[m] += l.ours[m];
        to.luck[m] += l.luck[m];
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
  const onlyOne = new Map(records.map((r) => [r.id, noLeads().map(none)]));
  const byDays = noLeads().map(() => ({ high: [] as number[], low: [] as number[], rain: [] as number[] }));
  const about30 = { n: 0, rained: 0 };
  for (const { day, at } of inWindow) {
    const before = byDay.get(addDays(day, -1));
    const was = { day, at: Object.fromEntries(Object.entries(at).filter(([id, m]) => !broken(m, before?.ours[id]?.[0], before?.nws[id]?.[0]))) };
    for (let ahead = 1; ahead <= LEADS; ahead++) {
      const s = byDay.get(addDays(was.day, -ahead));
      if (!s) continue;
      const today = none();
      let cases = 0;
      for (const r of records) {
        const [ours, nws, m] = [s.ours[r.id]?.[ahead - 1], s.nws[r.id]?.[ahead - 1], was.at[r.id]];
        const lead = r.leads[ahead - 1]!;
        if (!ours || !m || (lead.nws && !nws)) continue;
        lead.n++;
        cases++;
        score(lead.ours, ours, m);
        if (lead.nws && nws) {
          score(lead.nws, nws, m);
          const [a, b, split] = [none(), none(), onlyOne.get(r.id)![ahead - 1]!];
          score(a, ours, m);
          score(b, nws, m);
          for (const x of MEASURES) {
            today[x] += a[x] - b[x];
            split[x] += Math.abs(a[x] - b[x]);
          }
        }
        if (ahead > 1 || !nws) continue;
        counted.add(was.day);
        if (ours[2] >= ABOUT_30[0] && ours[2] <= ABOUT_30[1]) {
          about30.n++;
          if (m[2] >= RAIN_IN) about30.rained++;
        }
        for (const [what, i] of [["high", 0], ["low", 1]] as const)
          if (!r.worst || Math.abs(ours[i] - m[i]) > Math.abs(r.worst.ours - r.worst.measured)) r.worst = { day: was.day, what, ours: ours[i], nws: nws[i], measured: m[i] };
      }
      if (cases) for (const x of MEASURES) byDays[ahead - 1]![x].push(today[x]);
    }
  }
  for (const r of records) r.leads.forEach((l, i) => MEASURES.forEach((x) => (l.luck[x] = luckOf(onlyOne.get(r.id)![i]![x]))));
  const country = sumLeads(records.map((r) => r.leads));
  country.forEach((l, i) => MEASURES.forEach((x) => (l.luck[x] = luckByDays(byDays[i]![x]))));
  const gaps: RecordFile["gaps"] = [];
  const first = since && from ? (since > from ? since : from) : since;
  // Today may still get its forecast.
  if (first) for (let d = first; d < today; d = addDays(d, 1)) if (!has(byDay.get(d))) gaps.push({ day: d, why: byDay.get(d)?.trouble?.[0] ?? "The job didn't run." });
  // From seven days before the first counted one on: that far back a counted forecast was made.
  const made = saved.filter((s) => has(s) && from && s.day >= addDays(from, -LEADS)).sort((a, b) => a.day.localeCompare(b.day));
  const changes = made.flatMap((s, i) => (i && (s.formula ?? 1) !== (made[i - 1]!.formula ?? 1) ? [{ day: s.day, formula: s.formula ?? 1 }] : []));
  return { updated: now, since, last: counted.size ? last : null, days: counted.size, gaps, changes, country, about30, airports: records };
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

/** How much closer one has to be, in points of the share, to be called closer: more than chance would give (`luck`), and this at least. */
const APART = 0.02;

/** By days ahead: where we were clearly closer, where the Weather Service was, and where the difference may be chance. Only leads with enough cases. */
export function whoWasCloser(leads: readonly Lead[], what: Measure, enough: number): { ours: number[]; nws: number[]; same: number[] } {
  const out = { ours: [] as number[], nws: [] as number[], same: [] as number[] };
  leads.forEach((l, i) => {
    if (l.n < enough || !l.nws) return;
    const by = l.ours[what] - l.nws[what];
    const clear = Math.abs(by) / l.n >= APART && Math.abs(by) > l.luck[what];
    (!clear ? out.same : by > 0 ? out.ours : out.nws).push(i + 1);
  });
  return out;
}
