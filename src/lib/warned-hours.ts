/**
 * Whether the place's warnings speak against an hour outdoors that a forecast calls good: for flying, fishing, and the
 * notifications people set for either. The forecast doesn't know them. Pure; it also runs in the Android background runner.
 */
import { endsAt, isOver } from "./alerting/told";
import { hasBeside } from "./alerting/known-list";
import type { WeatherAlert } from "./api/types";
import type { LatLon } from "./geo";
import type { Translator } from "./i18n/core";
import { isOver as saysOver, isStormWatch, slabLevel } from "./warning-advice";

/** A Special Weather Statement can be about a strong thunderstorm, wind, ice or fog: its words, "" of any other alert. */
const statement = (a: WeatherAlert) => (/^special (weather|marine) statement$/i.test(a.event) ? `${a.headline ?? ""} ${a.description}` : "");
const THUNDER = /thunder|lightning/i;
const GUSTS = /\bgusts?\b/i;

/**
 * Warnings that run for hours and lead no page, but are about being up in the air or at the water: strong wind, surf, the sea
 * over the shore, winter storms. "64 of 100, good" stood on the page for fishing in Chatham, Massachusetts, on December 28,
 * 2026, under a High Wind and a Coastal Flood Warning. Heat, cold and smoke aren't, nor a river's flood that lasts for weeks.
 */
const OUT_THERE = /\b(waterspout|wind(?! chill)|gale|storm|hurricane|typhoon|surf|surge|tsunami|(coastal|lakeshore) flood(ing)?|hazardous seas|blizzard|squall|snow(fall|storm)?|ashfall|blowing dust|freezing (spray|rain))\b.*\bwarning\b/i;

/** Environment Canada's for 20 to 33 knots, the weather service's small craft advisory, and for ice at sea: warnings by name only. */
const MILD = /^(strong wind|special ice) warning$/i;

/**
 * `stop`: a warning to act on, the kind that leads the page, or one about being out there. `care`: storms are likely (a
 * watch, or a statement about a thunderstorm). One whose own headline says it's over is none. Others say nothing of an hour. `water`: for being at the water,
 * where a tsunami advisory is as good as a warning: it asks everybody to stay out of it and off the beach.
 */
export type Against = "stop" | "care";
export const against = (a: WeatherAlert, water = false): Against | null =>
  saysOver(a) || MILD.test(a.event) ? null : slabLevel(a) || OUT_THERE.test(a.event) || (water && /^tsunami advisory$/i.test(a.event)) ? "stop" : isStormWatch(a) || THUNDER.test(statement(a)) ? "care" : null;

const begins = (a: WeatherAlert) => Date.parse(a.onset ?? "");
/** Whether it's in effect in that time. Without a time that can be read it is. */
const holdsIn = (a: WeatherAlert, from: number, to: number, now: number) => !isOver(a, now) && !(begins(a) >= to) && !(endsAt(a) <= from);

/**
 * What else asks for care. None makes an hour red, and they weigh less than everything in `standsAgainst`.
 * `water`: advisories and statements about being there. `watch`: what may come over the water, still a watch; `air`: of
 * those the wind's, for flying.
 * `wind` and `fog` are for flying, where the forecast's own wind and visibility mostly say it already; no forecast's
 * visibility knows of dust or ash.
 */
const CARE = {
  water: /\b(small craft|hazardous seas|high surf|(coastal|lakeshore) flood(ing)?|wind(?! chill)|fog|dense smoke|freezing spray|cold water)\b.*\badvisory\b|^(beach hazards|rip current) statement$|^(strong wind|special ice|high water level) warning$/i,
  watch: /^(gale|storm|hurricane( force wind)?|typhoon|tropical storm|storm surge|high wind|(coastal|lakeshore) flood(ing)?|hazardous seas|(heavy )?freezing spray|(snow )?squall|waterspout|tsunami) watch$/i,
  air: /^(gale|storm|hurricane( force wind)?|typhoon|tropical storm|high wind|(snow )?squall) watch$/i,
  wind: /\bwind(?! chill)\b.*\badvisory\b/i,
  fog: /\b(fog|dense smoke|dust|ashfall)\b.*\badvisory\b/i,
};
export type Care = keyof typeof CARE;
/** The one of these to name for that time: of those in effect as it begins the one that lasts longest, else the next to begin. */
export function advisedBetween(alerts: readonly WeatherAlert[], about: Care, from: number, to: number, now: number): WeatherAlert | undefined {
  const late = (a: WeatherAlert) => Math.max(from, begins(a) || 0);
  return alerts.filter((a) => (CARE[about].test(a.event) || ((about === "water" || about === "wind") && GUSTS.test(statement(a)))) && !saysOver(a) && holdsIn(a, from, to, now)).sort((a, b) => late(a) - late(b) || (endsAt(b) > endsAt(a) ? 1 : -1))[0];
}

/** The alert that weighs most on the time between two moments (epoch ms), of those in effect then; null without one. `now`: what is over by then doesn't count. */
export function warnedBetween(alerts: readonly WeatherAlert[], from: number, to: number, now: number, water = false): { alert: WeatherAlert; level: Against } | null {
  let found: { alert: WeatherAlert; level: Against } | null = null;
  for (const alert of alerts) {
    const level = against(alert, water);
    if (!level || found?.level === "stop" || (found && level === "care") || !holdsIn(alert, from, to, now)) continue;
    found = { alert, level };
  }
  return found;
}

/** Of what is out at sea, the storms' own wind: it's what a drone meets off the beach. The rest is about the water. */
export const isGaleAtSea = ({ event }: WeatherAlert) => /^(gale|storm|hurricane|typhoon|tropical storm|special marine|squall|waterspout)\b.* warning$/i.test(event);

/** What stands against that time on a page: a warning to act on, else that nobody knows of the warnings (`known`), else a watch. */
export function standsAgainst(alerts: readonly WeatherAlert[], known: boolean, from: number, to: number, now: number, water = false): { level: Against; alert: WeatherAlert } | { level: "unknown"; alert: null } | null {
  const found = warnedBetween(alerts, from, to, now, water);
  return found?.level === "stop" || known ? found : { level: "unknown", alert: null };
}

const SOON_AFTER_MS = 3_600_000;
/** Without an end that can be read it goes on. */
export const goesOnUntil = (a: WeatherAlert) => endsAt(a) || Infinity;
/**
 * The warning that takes over when this one ends: of those that are on by then, or soon after, the one that lasts longest,
 * else the next to begin within a day from now. A gale's end is no end when a storm's begins there.
 */
export function followedBy(alerts: readonly WeatherAlert[], first: WeatherAlert, now: number): WeatherAlert | undefined {
  const end = goesOnUntil(first);
  const next = alerts.filter((a) => a !== first && against(a, true) === "stop" && !isOver(a, now) && goesOnUntil(a) > end && !(begins(a) >= now + 24 * SOON_AFTER_MS));
  const soon = next.filter((a) => takesOver(first, a));
  return soon.length ? soon.sort((a, b) => (goesOnUntil(b) > goesOnUntil(a) ? 1 : -1))[0] : next.sort((a, b) => begins(a) - begins(b))[0];
}
/** Whether the next is on when the first ends, or soon after. */
export const takesOver = (first: WeatherAlert, next: WeatherAlert) => !(begins(next) > goesOnUntil(first) + SOON_AFTER_MS);

/** What is to be said of the next hours at the water, the gravest first; `gray`: too grave to call an hour there good beside it. */
export interface OnWater {
  main: ReturnType<typeof standsAgainst>;
  also: { alert: WeatherAlert; about: "water" | "watch" }[];
  gray: boolean;
}
export function onWater(alerts: readonly WeatherAlert[], known: boolean, now: number, to: number): OnWater {
  const at = warnedBetween(alerts, now, now + 1, now, true);
  // What is on comes before what is still to come.
  const main = at?.level === "stop" ? at : standsAgainst(alerts, known, now, to, now, true);
  const gray = main?.level === "stop" || main?.level === "unknown";
  if (main && main === at) return { main, also: [], gray };
  const [advisory, watch] = (["water", "watch"] as const).map((about) => advisedBetween(alerts, about, now, to, now));
  const also: OnWater["also"] = [];
  // Beside a warning that hasn't begun, only what is on until then.
  if (advisory && (!main || !(begins(advisory) > now))) also.push({ alert: advisory, about: "water" });
  if (watch && main?.level !== "stop") also.push({ alert: watch, about: "watch" });
  return { main, also, gray };
}

interface Doubted {
  opening: { notice: { about: string; title: string; link?: unknown } | null; alerts: readonly WeatherAlert[] };
  known: boolean;
  asking: boolean;
  around: readonly WeatherAlert[];
  place: LatLon;
}
/** Why `known` isn't so on a page, or that a warning is right beside the place, in a few words without a dot; null when all is known. */
export const doubtWords = ({ opening, known, asking, around, place }: Doubted, now: number, t: Translator): string | null =>
  // A river's flood beside the place says nothing of flying or fishing here, as one that holds the place doesn't.
  known || (opening.notice?.about === "beside" && !hasBeside(around, opening.alerts, place, now)) ? null : opening.notice?.about === "partial" && !opening.notice.link
    ? // "Tornado, thunderstorm and flash flood warnings only" would read as if one were on.
      t("Some county-wide alerts may be missing")
    : (opening.notice?.title ?? t(asking ? "Checking warnings" : "We can't check warnings right now"));
