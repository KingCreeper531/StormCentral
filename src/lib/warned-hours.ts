/**
 * Whether the place's warnings speak against an hour outdoors that a forecast calls good: for flying, fishing, and the
 * notifications people set for either. The forecast doesn't know them. Pure; it also runs in the Android background runner.
 */
import { endsAt, isOver } from "./alerting/told";
import type { WeatherAlert } from "./api/types";
import { isOver as saysOver, isStormWatch, slabLevel } from "./warning-advice";

/**
 * Warnings that run for hours and lead no page, but are about being up in the air or at the water: strong wind, surf, the sea
 * over the shore, winter storms. "64 of 100, good" stood on the page for fishing in Chatham, Massachusetts, on December 28,
 * 2026, under a High Wind and a Coastal Flood Warning. Heat, cold and smoke aren't, nor a river's flood that lasts for weeks.
 */
const OUT_THERE = /\b(wind(?! chill)|gale|storm|hurricane|typhoon|surf|surge|tsunami|(coastal|lakeshore) flood(ing)?|hazardous seas|blizzard|squall|snow(fall|storm)?|ashfall|blowing dust|freezing (spray|rain))\b.*\bwarning\b/i;

/** `stop`: a warning to act on, the kind that leads the page, or one about being out there. `care`: storms are likely (a watch). One whose own headline says it's over is none. Others say nothing of an hour. */
export type Against = "stop" | "care";
export const against = (a: WeatherAlert): Against | null => (saysOver(a) ? null : slabLevel(a) || OUT_THERE.test(a.event) ? "stop" : isStormWatch(a) ? "care" : null);

/** Whether it's in effect in that time. Without a time that can be read it is. */
const holdsIn = (a: WeatherAlert, from: number, to: number, now: number) => !isOver(a, now) && !(Date.parse(a.onset ?? "") >= to) && !(endsAt(a) <= from);

/**
 * Advisories about being out there. None makes an hour red, and they weigh less than everything in `standsAgainst`.
 * `wind` and `fog` are for flying, where the forecast's own wind and visibility mostly say it already.
 */
const ADVISORIES = {
  water: /\b(small craft|hazardous seas|high surf|(coastal|lakeshore) flood(ing)?|wind(?! chill)|fog|dense smoke|freezing spray)\b.*\badvisory\b/i,
  wind: /\bwind(?! chill)\b.*\badvisory\b/i,
  fog: /\b(fog|dense smoke)\b.*\badvisory\b/i,
};
/** The first such advisory in effect in that time. */
export const advisedBetween = (alerts: readonly WeatherAlert[], about: keyof typeof ADVISORIES, from: number, to: number, now: number): WeatherAlert | undefined => alerts.find((a) => ADVISORIES[about].test(a.event) && !saysOver(a) && holdsIn(a, from, to, now));

/** The alert that weighs most on the time between two moments (epoch ms), of those in effect then; null without one. `now`: what is over by then doesn't count. */
export function warnedBetween(alerts: readonly WeatherAlert[], from: number, to: number, now: number): { alert: WeatherAlert; level: Against } | null {
  let found: { alert: WeatherAlert; level: Against } | null = null;
  for (const alert of alerts) {
    const level = against(alert);
    if (!level || found?.level === "stop" || (found && level === "care") || !holdsIn(alert, from, to, now)) continue;
    found = { alert, level };
  }
  return found;
}

/** What stands against that time on a page: a warning to act on, else that nobody knows of the warnings (`known`), else a watch. */
export function standsAgainst(alerts: readonly WeatherAlert[], known: boolean, from: number, to: number, now: number): { level: Against; alert: WeatherAlert } | { level: "unknown"; alert: null } | null {
  const found = warnedBetween(alerts, from, to, now);
  return found?.level === "stop" || known ? found : { level: "unknown", alert: null };
}
