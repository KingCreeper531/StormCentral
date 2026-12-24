/**
 * The practice warning, minute by minute: what is on the screen and what is said at each moment of the storm, and how
 * long the person took. Pure: the time that has passed goes in, words come out.
 *
 * Two times run. The storm's goes at its real speed, or six times faster in the short version. The person's own (how
 * long they took to their safe place) is always counted in real seconds.
 */
import type { Translator } from "../i18n/core";
import { ARRIVES_MS, CONFIRMED_MS, END_MS, FRAMES, HERE_FROM_MS, HERE_TO_MS } from "./storm";

export type Length = "short" | "full";
/** How fast the storm goes. */
export const SPEED: Record<Length, number> = { short: 6, full: 1 };

/** A moment, by the device's clock and by the one that counts evenly (`performance.now()`). */
export interface Moment {
  own: number;
  even: number;
}

/** A phone that slept longer than this isn't somebody who is on the way to the basement. */
const SLEPT_MS = 30 * 60_000;

/**
 * How long it has been. The even clock can't be set, but stands still in some phones while the screen is off; the
 * device's goes on then, but can be set. So the device's counts when it is a little ahead, else the even one.
 */
export function passed(from: Moment, now: Moment): number {
  const even = Math.max(0, now.even - from.even);
  const own = now.own - from.own;
  return own > even && own - even < SLEPT_MS ? own : even;
}

export type Stage = "coming" | "here" | "passed";
export const stageAt = (storm: number): Stage => (storm < HERE_FROM_MS ? "coming" : storm < HERE_TO_MS ? "here" : "passed");
export const isOver = (storm: number) => storm >= END_MS;
export const isConfirmed = (storm: number) => storm >= CONFIRMED_MS;

/** The newest radar picture there was at that moment. */
export const frameAt = (storm: number) => FRAMES.findLast((f) => f.at <= storm) ?? FRAMES[0]!;

/** Minutes until the tornado, never 0 while it's still coming. */
export const minutesLeft = (storm: number) => Math.max(1, Math.ceil((ARRIVES_MS - storm) / 60_000));

/** "1 min 52 s". */
export function duration(ms: number, t: Translator): string {
  const s = Math.round(ms / 1000);
  const min = Math.floor(s / 60);
  if (!min) return t("{s} s", { s });
  return s % 60 ? t("{min} min {s} s", { min, s: s % 60 }) : t("{min} min", { min });
}

/**
 * Everything that is said, by a screen reader or by the device's voice, goes through here: the word comes first, each
 * time, so nobody hears a warning without it.
 */
export const spoken = (t: Translator, line: string) => `${t("Practice, not a real warning.")} ${line}`;

export interface Said {
  id: string;
  line: string;
}

/** What there is to say at this moment; a new `id` is said once. The quiet version leaves the minutes out. `stay`: the weather outside isn't safe and the safe place is out there, so nobody is told to go. */
export function sayAt(storm: number, { safe, quiet, stay = false, t }: { safe: boolean; quiet: boolean; stay?: boolean; t: Translator }): Said {
  if (stageAt(storm) === "passed") return { id: "passed", line: t("The tornado has passed.") };
  if (stageAt(storm) === "here") return { id: "here", line: safe || stay ? t("The tornado would be here now. Stay where you are.") : t("The tornado would be here now. Go to your safe place.") };
  if (stay && safe) return { id: "known", line: t("You know where you would go. Practice the way another day.") };
  if (safe) return { id: "safe", line: t("You are in your safe place. Stay there until it has passed.") };
  const left = minutesLeft(storm);
  if (!quiet && left <= 2) return { id: "2", line: stay ? t("About 2 minutes left. Think of the way, and don't go out.") : t("About 2 minutes left. Go to your safe place now.") };
  if (!quiet && left <= 5) return { id: "5", line: stay ? t("About 5 minutes left. Think of the way, and don't go out.") : t("About 5 minutes left. Go to your safe place now.") };
  if (isConfirmed(storm)) return { id: "confirmed", line: stay ? t("Update: radar shows a tornado on the ground.") : t("Update: radar shows a tornado on the ground. Take cover now.") };
  return { id: "start", line: `${t("Tornado warning for your town.")} ${stay ? t("Think of the way, and don't go out.") : `${t("Take cover now")}.`}` };
}
