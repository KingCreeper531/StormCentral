/**
 * A river gauge as a post: what NOAA's river service says about one gauge, and nothing about any other place. Picture and words are
 * both made from this. (NOAA's flood outlines around it are not good enough to show: branch flood-water-research, RESULT.md.)
 */
import { gaugeName } from "../gauge-name";

export const LEVELS = ["action", "minor", "moderate", "major"] as const;
export type Level = (typeof LEVELS)[number];

interface Point {
  feet: number;
  time: number;
}

/** What NOAA has on a gauge, as the server sends it. Nothing in it depends on when it's read: that's worked out in the page, minute by minute (postAt). */
export interface GaugeFacts {
  lid: string;
  name: string;
  lat: number;
  lon: number;
  timeZone: string;
  /** The last measured height, however old. */
  last: Point | null;
  forecast: { made: number | null; points: Point[] } | null;
  stages: { level: Level; feet: number }[];
  /** Its flood stages are set as a flow, not as a height. */
  flowStages: boolean;
  /** What NOAA itself calls the level and the forecast, and of when. */
  called: { now: { level: Level; time: number } | null; ahead: Level | null };
  /** What the weather service wrote for heights of this gauge. */
  said: { feet: number; text: string }[];
  /** The gauge counts from a zero far below the river, often the sea: a post that high would be a tower beside the houses. */
  farZero: boolean;
}

export interface GaugePost extends Omit<GaugeFacts, "last" | "forecast" | "called" | "said"> {
  /** The last measured height on the gauge, in feet. Null: none from the last day. */
  now: (Point & { old: boolean; level: Level | null }) | null;
  /**
   * The highest point in the official forecast after the last measurement: one that has just passed may have come
   * without anybody knowing yet (`past`). `made`: null when NOAA doesn't say.
   */
  crest: (Point & { made: number | null; past: boolean; stillHigh: boolean; level: Level | null }) | null;
  /** The weather service's own words for the highest it has written about at or below the higher of the two, word for word. */
  words: { feet: number; text: string; about: "now" | "crest" } | null;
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
  status?: { observed?: { floodCategory?: string; validTime?: string }; forecast?: { floodCategory?: string } };
  flood?: { stageUnits?: string; categories?: Partial<Record<Level, { stage?: number; flow?: number }>>; impacts?: { stage?: number; statement?: string }[] };
}
export interface RawFlow {
  observed?: RawSeries;
  forecast?: RawSeries;
}

const HOUR = 3_600_000;
/** NOAA's names for time zones, as browsers call them: with the old ones they write "GMT-5" instead of "EST". */
const ZONES: Record<string, string> = { EST5EDT: "America/New_York", EST5: "America/Panama", CST6CDT: "America/Chicago", MST7MDT: "America/Denver", MST7: "America/Phoenix", PST8PDT: "America/Los_Angeles", CST6: "America/Regina", MST7MST: "America/Phoenix", AST9ADT: "America/Anchorage", AKST9AKDT: "America/Anchorage", HST10: "Pacific/Honolulu", AST4: "America/Puerto_Rico", AST4ADT: "America/Halifax" };
/** One a browser knows: any other would break every time on the page. One nobody has met yet keeps its hours ("GMT-11"). */
function zoneOf(name: string | undefined): string {
  const hours = Number(/^[A-Za-z]{3,4}(\d{1,2})/.exec(name ?? "")?.[1] ?? NaN);
  const zone = ZONES[name ?? ""] ?? (hours <= 12 ? `Etc/GMT+${hours}` : name);
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone || "UTC";
  } catch {
    return "UTC";
  }
}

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

const levelOf = (s: string | undefined): Level | null => LEVELS.find((l) => l === s) ?? null;

export function gaugeFacts(g: RawGauge, flow: RawFlow, today: number): GaugeFacts | null {
  if (!g.lid || !real(g.latitude) || !real(g.longitude)) return null;
  // A clock that runs ahead is no measurement.
  const seen = heights(flow.observed).filter((p) => p.time <= today + HOUR / 4);
  const last = seen.reduce<Point | null>((a, p) => (!a || p.time > a.time ? p : a), null);
  const points = heights(flow.forecast).sort((a, b) => a.time - b.time);
  const inFeet = (g.flood?.stageUnits ?? "ft") === "ft";
  const categories = g.flood?.categories;
  const stages = LEVELS.flatMap((level) => {
    const feet = categories?.[level]?.stage;
    return inFeet && real(feet) && feet > 0 ? [{ level, feet }] : [];
  });
  const set = (v: unknown) => real(v) && v > 0;
  const said = (g.flood?.impacts ?? []).flatMap((i) => (inFeet && real(i.stage) && i.statement?.trim() ? [{ feet: i.stage, text: i.statement.trim() }] : []));
  const low = Math.min(...seen.map((p) => p.feet));
  const high = Math.max(last?.feet ?? 0, ...points.map((p) => p.feet), ...stages.map((s) => s.feet));
  const [seenAs, seenAt] = [levelOf(g.status?.observed?.floodCategory), at(g.status?.observed?.validTime)];
  return {
    lid: g.lid,
    name: gaugeName(g.name ?? "") || g.lid,
    lat: g.latitude,
    lon: g.longitude,
    timeZone: zoneOf(g.timeZone),
    last,
    forecast: points.length ? { made: at(flow.forecast?.issuedTime), points } : null,
    stages,
    flowStages: !stages.length && LEVELS.some((l) => set(categories?.[l]?.flow) || (!inFeet && set(categories?.[l]?.stage))),
    called: { now: seenAs && seenAt ? { level: seenAs, time: seenAt } : null, ahead: levelOf(g.status?.forecast?.floodCategory) },
    said,
    farZero: seen.length > 0 && low > 30 && high - low < low,
  };
}

const worse = (a: Level | null, b: Level | null) => (LEVELS.indexOf(a as Level) >= LEVELS.indexOf(b as Level) ? a : b);

/** What a gauge says at a moment. */
export function postAt({ last, forecast, called, said, ...g }: GaugeFacts, today: number): GaugePost {
  const old = !last || today - last.time > OLD;
  // NOAA's own word counts too: for the same measurement, or where the gauge has no stages in feet to compare with.
  const theirs = called.now && last && Math.abs(called.now.time - last.time) <= (g.stages.length ? HOUR / 4 : 2 * HOUR) ? called.now.level : null;
  const now = last && today - last.time <= GONE ? { ...last, old, level: worse(stageAt(g, last.feet), theirs) } : null;

  // What was forecast for the time since the last measurement may have come, however new that is. For its own hour the gauge has answered.
  const since = last?.time ?? -Infinity;
  const all = forecast?.points ?? [];
  // One that ended more than a day ago is no forecast, whatever the gauge does.
  const ahead = (all.at(-1)?.time ?? -Infinity) < (old ? today - GONE : today) ? [] : all.filter((p) => p.time > since);
  const top = ahead.reduce<Point | null>((a, p) => (!a || p.feet > a.feet ? p : a), null);
  const crest = top && {
    ...top,
    made: forecast!.made,
    past: top.time < today,
    stillHigh: ahead.at(-1)!.feet >= top.feet && top.feet > (last?.feet ?? -Infinity),
    level: g.stages.length ? stageAt(g, top.feet) : called.ahead,
  };

  const about = crest && (!now || crest.feet > now.feet) ? "crest" : "now";
  const feet = about === "crest" ? crest!.feet : now?.feet;
  const best = said.filter((i) => feet !== undefined && i.feet <= feet).reduce<{ feet: number; text: string } | null>((a, i) => (!a || i.feet > a.feet ? i : a), null);
  return { ...g, now, crest, words: best ? { ...best, about } : null, wordsFrom: said.length ? Math.min(...said.map((i) => i.feet)) : null };
}

/** The flood stage a height has reached; null below all of them. */
export const stageAt = (post: Pick<GaugeFacts, "stages">, feet: number): Level | null => post.stages.filter((s) => feet >= s.feet).at(-1)?.level ?? null;

/** How high the post has to be, in feet: a little over the highest mark on it. */
export const postHeight = (post: GaugePost) => Math.ceil(Math.max(5, post.now?.feet ?? 0, post.crest?.feet ?? 0, ...post.stages.map((s) => s.feet)) + 2);
