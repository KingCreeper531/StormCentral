/**
 * A river gauge as a post: what NOAA's river service says about one gauge, and nothing about any other place. Picture and words are
 * both made from this. (NOAA's flood outlines around it are not good enough to show: branch flood-water-research, RESULT.md.)
 */
export const LEVELS = ["action", "minor", "moderate", "major"] as const;
export type Level = (typeof LEVELS)[number];

export interface GaugePost {
  lid: string;
  name: string;
  lat: number;
  lon: number;
  timeZone: string;
  /** The last measured height on the gauge, in feet. Null: none from the last day. */
  now: { feet: number; time: number; old: boolean } | null;
  /** The highest point still ahead in the official forecast. Null: no forecast, or one that's over. */
  crest: { feet: number; time: number; made: number; stillRising: boolean } | null;
  stages: { level: Level; feet: number }[];
  /** The weather service's own words for the highest it has written about at or below the higher of the two, word for word. */
  words: { feet: number; text: string; about: "now" | "crest" } | null;
  /** The gauge counts from a zero far below the river, often the sea: a post that high would be a tower beside the houses. */
  farZero: boolean;
  /** The feet from which it has written something, if anything. */
  wordsFrom: number | null;
}

interface RawSeries {
  issuedTime?: string;
  primaryUnits?: string;
  secondaryUnits?: string;
  data?: { validTime?: string; primary?: number; secondary?: number }[];
}
export interface RawGauge {
  lid?: string;
  name?: string;
  latitude?: number;
  longitude?: number;
  timeZone?: string;
  flood?: { stageUnits?: string; categories?: Partial<Record<Level, { stage?: number }>>; impacts?: { stage?: number; statement?: string }[] };
}
export interface RawFlow {
  observed?: RawSeries;
  forecast?: RawSeries;
}

const HOUR = 3_600_000;
/** NOAA's names for time zones, as browsers call them: with the old ones they write "GMT-5" instead of "EST". */
const ZONES: Record<string, string> = { EST5EDT: "America/New_York", EST5: "America/Panama", CST6CDT: "America/Chicago", MST7MDT: "America/Denver", MST7: "America/Phoenix", PST8PDT: "America/Los_Angeles" };

/** A level older than this says so; older than a day it's no level any more. */
const OLD = 2 * HOUR;
const GONE = 24 * HOUR;

const real = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > -900;
const at = (t: string | undefined) => (t && !t.startsWith("0001") ? Date.parse(t) || null : null);

/** The heights of a series in feet; a gauge that sends only its flow has none. */
function heights(s: RawSeries | undefined): { feet: number; time: number }[] {
  const key = s?.primaryUnits === "ft" ? "primary" : s?.secondaryUnits === "ft" ? "secondary" : null;
  if (!key) return [];
  return (s!.data ?? []).flatMap((p) => {
    const time = at(p.validTime);
    const feet = p[key];
    return time && real(feet) ? [{ feet, time }] : [];
  });
}

export function gaugePost(g: RawGauge, flow: RawFlow, today: number): GaugePost | null {
  if (!g.lid || !real(g.latitude) || !real(g.longitude)) return null;
  // A clock that runs ahead is no measurement.
  const seen = heights(flow.observed).filter((p) => p.time <= today + HOUR / 4);
  const last = seen.reduce<{ feet: number; time: number } | null>((a, p) => (!a || p.time > a.time ? p : a), null);
  const now = last && today - last.time <= GONE ? { ...last, old: today - last.time > OLD } : null;

  const made = at(flow.forecast?.issuedTime);
  const ahead = heights(flow.forecast)
    .filter((p) => p.time >= today)
    .sort((a, b) => a.time - b.time);
  const top = ahead.reduce<{ feet: number; time: number } | null>((a, p) => (!a || p.feet > a.feet ? p : a), null);
  const end = ahead.at(-1);
  const crest = top && made ? { ...top, made, stillRising: ahead.length > 1 && top.time === end!.time } : null;

  const inFeet = (g.flood?.stageUnits ?? "ft") === "ft";
  const stages = LEVELS.flatMap((level) => {
    const feet = g.flood?.categories?.[level]?.stage;
    return inFeet && real(feet) && feet > 0 ? [{ level, feet }] : [];
  });

  const about = crest && (!now || crest.feet > now.feet) ? "crest" : "now";
  const feet = about === "crest" ? crest!.feet : now?.feet;
  const said = (g.flood?.impacts ?? []).flatMap((i) => (inFeet && real(i.stage) && i.statement?.trim() ? [{ feet: i.stage, text: i.statement.trim() }] : []));
  const fits = feet === undefined ? [] : said.filter((i) => i.feet <= feet);
  const best = fits.reduce<{ feet: number; text: string } | null>((a, i) => (!a || i.feet > a.feet ? i : a), null);

  const low = Math.min(...seen.map((p) => p.feet));
  const high = Math.max(now?.feet ?? 0, crest?.feet ?? 0, ...stages.map((s) => s.feet));

  return {
    farZero: seen.length > 0 && low > 30 && high - low < low,
    lid: g.lid,
    name: g.name?.trim() || g.lid,
    lat: g.latitude,
    lon: g.longitude,
    timeZone: ZONES[g.timeZone ?? ""] ?? g.timeZone ?? "UTC",
    now,
    crest,
    stages,
    words: best ? { ...best, about } : null,
    wordsFrom: said.length ? Math.min(...said.map((i) => i.feet)) : null,
  };
}

/** The flood stage a height has reached; null below all of them. */
export const stageAt = (post: GaugePost, feet: number): Level | null => post.stages.filter((s) => feet >= s.feet).at(-1)?.level ?? null;

/** How high the post has to be, in feet: a little over the highest mark on it. */
export const postHeight = (post: GaugePost) => Math.ceil(Math.max(5, post.now?.feet ?? 0, post.crest?.feet ?? 0, ...post.stages.map((s) => s.feet)) + 2);
