/**
 * What counts as posted. A kind posts once a day, a video that no voice could
 * read (voice.ts) or that YouTube didn't take is made again within the hour
 * (retry.ts), and nothing goes up twice. main.ts decides here what to skip and
 * what to tell the workflow, which keeps the markers and the kind's memory in
 * the Actions cache.
 */
import type { Memory, Post } from "./variety";
import type { Video } from "./video";

type Env = Record<string, string | undefined>;
const HOUR = 3_600_000;

/** The Eastern date and hour at `ms`. */
export function eastern(ms: number) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(ms).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

/**
 * The day a video made at `ms` is for: the Eastern date, changing at 4 AM; for the recap the storm day it covers (12Z
 * to 12Z), and for the seasonal outlook the month. The workflow's "today" step works out the same, before any code is there.
 */
export function shortDay(kind: string, ms: number): string {
  if (kind === "recap") return new Date(ms - 12 * HOUR).toISOString().slice(0, 10);
  return kind === "seasonal" ? eastern(ms).date.slice(0, 7) : eastern(ms - 4 * HOUR).date;
}

/** What asks a kind for another video than today's: a past storm, week or date, or a lesson by its name. */
const ANOTHER: Record<string, string> = { snow: "SHORTS_SNOW_UNTIL", review: "SHORTS_REVIEW_UNTIL", history: "SHORTS_HISTORY_DATE", lesson: "SHORTS_LESSON" };
export const isAnother = (kind: string, env: Env) => !!env[ANOTHER[kind] ?? ""];

/** The post of `v` for `day` that's already up, if any: with two storms, the one that had its voice when the other hadn't. */
export function upToday(v: Pick<Video, "key">, kind: string, memory: Memory, day: string): Post | null {
  return memory.posts.findLast((p) => p.key === v.key && !p.another && (p.day ?? shortDay(kind, p.at)) === day) ?? null;
}

/** The older copy a new video takes the place of (SHORTS_REPLACE), or null; throws before anything is made when that can't be done. */
export function replaces(env: Env, made: number, idOf: (link: string) => string | null): string | null {
  const link = env.SHORTS_REPLACE;
  if (!link) return null;
  const id = idOf(link);
  if (!id) throw new Error(`SHORTS_REPLACE isn't a YouTube video: ${link}`);
  if (made !== 1) throw new Error(`SHORTS_REPLACE takes the place of one video, and this run has ${made || "none"}: nothing is made`);
  return id;
}

export interface Ran {
  /** How many videos went up, and how many didn't: their data couldn't be loaded, nothing could read them, or the upload or the drawing failed. */
  uploaded: number;
  missed: number;
  /** Not today's video (isAnother). */
  another: boolean;
  /** On schedule, so the hourly check can start it again the same way. */
  scheduled: boolean;
}

/** What the workflow does with a run (the step's outputs). */
export function outcome(r: Ran) {
  return {
    /** Today's is up, so a later run has nothing left to do. */
    posted: r.uploaded > 0 && !r.missed && !r.another,
    /** Leave a marker for the hourly check. */
    retry: r.missed > 0 && r.scheduled,
    /** Keep the kind's memory. Not when nothing went up that should have: the next try needs it as it was (fire.ts compares with yesterday's sizes). */
    remember: r.uploaded > 0 || !r.missed,
  };
}
