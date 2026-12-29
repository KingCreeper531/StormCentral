/**
 * What the app opens with for a place: a red or orange warning, "we can't
 * check warnings", a storm on the way without a warning, or a quiet sky. All
 * the rules and all the words, without any drawing, so every screen says the
 * same thing.
 *
 * Two rules are not negotiable. "No warnings" and the calm sky (`calm`)
 * only ever come from a successful, recent answer. And estimates of ours are
 * always called ours, next to "Follow official warnings".
 */
import { endsAt, floodLevel } from "./alerting/told";
import { endAfter, openEnded, startsAt, whenText } from "./alert-when";
import { alertCategory, inEffect, inNationalList, lacksOutline, tagLabel, withoutCopies } from "./alerts";
import type { StormMotion, WeatherAlert } from "./api/types";
import type { PlaceZone } from "./clock";
import { withRiver } from "./flood-part";
import { compassWord, destination, distanceToGeometryKm, geometryContains, haversineKm, outlineHolds, type LatLon } from "./geo";
import type { Translator } from "./i18n/core";
import { alertName, nameInFull } from "./i18n/alert-name";
import { isVague, maybeSoon } from "./only-rain";
import { isOfficialWarning, NEAR_KM, noneOut, type NoneOut } from "./none-out";
import { stormEta } from "./science/storm-motion";
import type { IncomingStorm, PassingStorm } from "./storm-eta";
import { stormPosition } from "./storm-position";
import { anyMinute, isSoon } from "./path-words";
import { MIN_PATH_KT, PATH_EVENTS, PATH_MINUTES, pathTimed } from "./storm-path-rules";
import { actionFor, agencyOf, BOTH_ADVICE, bothDangers, creditLine, isFlooding, isStormWatch, isTornadoNow, officialText, outsideLine, shortInstruction, slabLevel, stepsFor, warningKind, type Instruction, type SlabLevel, type WhatToDoStep, isOver } from "./warning-advice";
import { atSide, hourIn, oneStop, withArticle } from "./weather/say-time";
import { formatters, type UnitPrefs } from "./weather/units";
import { dayUnlessToday, endIn, issuedIn, untilIn } from "./weather/view";

export interface Place extends LatLon {
  name: string;
}

/** What every sentence needs: the language, the units, the time and the place's zone. */
export interface Speaking {
  t: Translator;
  units: UnitPrefs;
  now: number;
  /** The place's zone; null when it isn't known yet, and times name the one they're in. */
  timeZone?: PlaceZone;
}

const MIN = 60_000;
/** "No warnings" may come from an answer at most this old (`alertsUnknown` in lib/alerts gives up on a failing feed after as long). */
export const FRESH_MS = 10 * MIN;
/** Whether a list of warnings from then is too old for that. */
export const isOldList = (at: number, now: number): boolean => now - at > FRESH_MS;
/** Names longer than this are "your area" inside sentences. */
const LONG_NAME = 18;

/** The place's name for use in a sentence ("Norman"), or null when "your area" reads better: no name of its own, or a long one. */
export function placeInSentence(name: string): string | null {
  const short = name.split(",")[0]!.trim();
  if (!short || short.length > LONG_NAME || /^(my|current|your|dropped|mi|tu) /i.test(short) || /^-?\d/.test(short)) return null;
  return short;
}

/* ---------- Which alerts count ---------- */

const TEST_EVENT = /^(test|test message|required (weekly|monthly) test|national periodic test|practice\/demo warning|administrative message|network message notification)$/i;
const TEST_TEXT = /\bthis is (only |just )?an? (test|drill|exercise)\b|\btest\s*\.{3}\s*test\b|\bexercise[\s.,]+exercise\b|\bthis is not (an actual|a real) (warning|alert|emergency)\b/i;

/** Tests, drills and exercises: never shown as a warning. */
export const isTest = (a: Pick<WeatherAlert, "event" | "headline" | "description">) =>
  TEST_EVENT.test(a.event.trim()) || TEST_TEXT.test(a.headline ?? "") || TEST_TEXT.test(a.description);

export { isOver };

/** Outlooks, watch boxes (the NWS sends the watch itself for the place) and the unofficial spotter network: on the map, never the place's own warnings. */
const NOT_FOR_PLACES = new Set<WeatherAlert["source"]>(["spc", "wpc", "spotter"]);

const LEVEL_ORDER = { red: 2, orange: 1 } as const;
export const levelRank = (a: WeatherAlert) => {
  const level = slabLevel(a);
  if (level && isTornadoNow(a)) return 3;
  return level ? LEVEL_ORDER[level] : 0;
};

/** Most urgent first: a tornado that's there, red, orange, the rest; then the app's usual rank; then the newest. */
export const byUrgency = (a: WeatherAlert, b: WeatherAlert) =>
  levelRank(b) - levelRank(a) || b.rank - a.rank || Date.parse(b.sent) - Date.parse(a.sent) || a.id.localeCompare(b.id);

/**
 * The alerts in effect at the place, most urgent first: the ones the NWS gave
 * for the point, and those on the national map whose area holds it. Without
 * the ended, the cancelled, the tests, and any that a newer message in either
 * list replaced (each update has a new id, and an update can leave the place out).
 */
export function alertsFor(place: LatLon, local: readonly WeatherAlert[], national: readonly WeatherAlert[], now: number): WeatherAlert[] {
  const replaced = new Set([...local, ...national].flatMap((a) => a.references ?? []));
  const seen = new Set<string>();
  // Of two copies the later counts, also when that has left the place.
  const one = new Set(withoutCopies([...local, ...national]));
  const here = [...local, ...national.filter((a) => outlineHolds(a.geometry, place))].filter((a) => one.has(a));
  return inEffect(here, now)
    .filter((a) => {
      if (seen.has(a.id) || replaced.has(a.id) || NOT_FOR_PLACES.has(a.source) || isTest(a) || isOver(a)) return false;
      seen.add(a.id);
      return true;
    })
    .sort(byUrgency);
}

/* ---------- A warning in words ---------- */

/** Whether an alert covers the place: inside its drawn area, outside it, issued for a whole county, zone or region it is in, or no way to tell. */
export type Coverage = "inside" | "outside" | "area" | "unknown";

/**
 * `applies`: it's one of the place's own alerts (the NWS lists it for this
 * point), so being just off the drawn edge isn't "outside" (positions are
 * rounded), and having no drawn area isn't "unknown". `holds`: what's known more
 * exactly than by the outline (the map's zones, `Painter.holds`); null is right at a border.
 */
export function coverageOf(a: Pick<WeatherAlert, "geometry" | "area">, place: LatLon, applies = false, holds: boolean | null = outlineHolds(a.geometry, place)): Coverage {
  if (holds) return a.area ? "area" : "inside";
  if (applies) return "area";
  return a.geometry && holds != null ? "outside" : "unknown";
}

const isWarning = (a: Pick<WeatherAlert, "event" | "category">) => (a.category ?? alertCategory(a.event)) === "warning";

/** "Norman is inside the warning area.", and honestly less for an alert issued for a whole county or region; null when there's no telling. */
export function insideLine(a: Pick<WeatherAlert, "geometry" | "area" | "source" | "event" | "category">, place: Place, t: Translator, applies = false, holds?: boolean | null): string | null {
  const name = placeInSentence(place.name);
  const warning = isWarning(a);
  switch (coverageOf(a, place, applies, holds)) {
    case "inside":
      if (!warning) return name ? t("{place} is inside the area it covers.", { place: name }) : t("Your area is inside the area it covers.");
      return name ? t("{place} is inside the warning area.", { place: name }) : t("Your area is inside the warning area.");
    case "outside":
      if (!warning) return name ? t("{place} is outside the area it covers.", { place: name }) : t("Your area is outside the area it covers.");
      return name ? t("{place} is outside the warning area.", { place: name }) : t("Your area is outside the warning area.");
    case "area":
      if (a.source === "eccc" || a.source === "dwd") return name ? t("It covers the region {place} is in.", { place: name }) : t("It covers the region you are looking at.");
      return (
        (name ? t("It covers the county or zone {place} is in.", { place: name }) : t("It covers the county or zone you are looking at.")) +
        // A storm's warning always has an outline, and people know that: say why this one doesn't tell.
        (lacksOutline(a) ? ` ${t("The exact area isn't given.")}` : "")
      );
    default:
      return null;
  }
}

/** "until 8:00 PM", "from Wed 6:00 AM until 6:00 PM" before it begins; null when it gives no usable time. */
export const untilText = (a: WeatherAlert, { t, now, timeZone }: Pick<Speaking, "t" | "now" | "timeZone">) => whenText(a, timeZone, now, t);

/** "The warning ends at 8:00 PM unless it is extended.", for the What to do sheet. */
export function endsLine(a: WeatherAlert, { t, now, timeZone }: Pick<Speaking, "t" | "now" | "timeZone">): string | null {
  const begins = startsAt(a, now);
  const start = begins == null ? null : untilIn(timeZone, begins, now, t);
  if (openEnded(a)) return start ? t("In effect from {start} until further notice.", { start }) : t("In effect until further notice.");
  const end = endAfter(a, begins ?? -Infinity);
  if (end == null) return null;
  if (begins != null && start) return t("In effect from {start} until {when} unless it is extended.", { start, when: endIn(timeZone, end, now, t, begins) });
  const when = endIn(timeZone, end, now, t);
  const today = dayUnlessToday(timeZone, new Date(end - 1), now, t.locale) === null;
  return today && isWarning(a) ? t("The warning ends at {time} unless it is extended.", { time: when }) : t("In effect until {when} unless it is extended.", { when });
}

/** "Issued 7:21 PM, 25 min left."; the minutes only for the last hour and a half. */
function timingLine(a: WeatherAlert, { t, now, timeZone }: Speaking): string | null {
  const issued = Date.parse(a.issued ?? a.sent);
  if (!Number.isFinite(issued)) return null;
  const time = issuedIn(timeZone, issued, now, t);
  const left = openEnded(a) || startsAt(a, now) != null ? NaN : Math.floor((endsAt(a) - now) / MIN);
  if (left >= 1 && left <= 90) return t("Issued {time}, {n} min left.", { time, n: left });
  if (left === 0) return t("Issued {time}, less than a minute left.", { time });
  return oneStop(t("Issued {time}.", { time }));
}

const MS_PER: readonly [RegExp, number][] = [
  [/mph/i, 1 / 2.236936],
  [/km\/?h/i, 1 / 3.6],
  [/kts?\b|knots?/i, 1 / 1.943844],
];

/** The warning's wind tag ("60 MPH", "34 knots") in m/s. */
export function windMs(tag: string | undefined): number | null {
  const n = Number(/\d+(\.\d+)?/.exec(tag ?? "")?.[0]);
  if (!tag || !(n > 0)) return null;
  return n * (MS_PER.find(([re]) => re.test(tag))?.[1] ?? 1 / 2.236936);
}

/** What the warning is for, from its own tags: "Tornado observed.", "Hail to 1.75 in and 60 mph wind." */
export function threatLine(a: Pick<WeatherAlert, "hazards" | "tags" | "event">, { t, units }: Pick<Speaking, "t" | "units">): string | null {
  const fmt = formatters(units);
  const parts: string[] = [];
  const tornado = (a.hazards.tornado ?? "").toUpperCase();
  if (a.tags.includes("PDS")) parts.push(t("Particularly dangerous situation."));
  if (tornado === "OBSERVED" || a.tags.includes("OBSERVED")) parts.push(t("Tornado observed."));
  else if (tornado === "RADAR INDICATED") parts.push(t("Radar indicated tornado."));
  else if (tornado === "POSSIBLE") parts.push(t("A tornado is possible."));
  const inches = Number(a.hazards.maxHail);
  const size = inches > 0 ? fmt.precip(inches * 25.4) : null;
  const ms = windMs(a.hazards.maxWind);
  const wind = ms ? fmt.wind(ms) : null;
  if (size && wind) parts.push(t("Hail to {size} and {wind} wind.", { size, wind }));
  else if (size) parts.push(t("Hail to {size}.", { size }));
  else if (wind) parts.push(t("Wind to {wind}.", { wind }));
  if (a.tags.includes("DESTRUCTIVE")) parts.push(t("Destructive damage is possible."));
  else if (a.tags.includes("CONSIDERABLE")) parts.push(/flood/i.test(a.event) ? t("Considerable flash flood damage is possible.") : t("Considerable damage is possible."));
  return parts.length ? parts.join(" ") : null;
}

/** The name on the slab or row: an emergency goes by that name, a river's flood by how bad it gets, and where. */
export function warningName(a: Pick<WeatherAlert, "event" | "tags"> & Partial<Pick<WeatherAlert, "description" | "sent">>, t: Translator): string {
  return withRiver(alertName(t.lang, a), a, t);
}

/** "Winter Storm Watch and 1 more", for a line that has no room for `rest`: of a watch, which may stand below an advisory, the name. Null without one, and where a warning is among them: a watch named there would pass for the worst of it. */
export function moreWords(rest: readonly Parameters<typeof warningName>[0][], t: Translator): string | null {
  if (rest.some((a) => / Warning$/.test(a.event))) return null;
  const watch = rest.find((a) => / Watch$/.test(a.event));
  return watch ? [warningName(watch, t), rest.length > 1 && t.plural(rest.length - 1, "and {n} more", "and {n} more")].filter(Boolean).join(" ") : null;
}

/** Longer than this, "until" goes on a line of its own under the name. */
const ONE_LINE = 36;

export interface WarningWords {
  alert: WeatherAlert;
  /** Null for the kinds that are only ever a row. */
  level: SlabLevel | null;
  /** "Tornado Warning", "Tornado Emergency". */
  name: string;
  /** "until 8:00 PM". */
  until: string | null;
  /** The name is long: put `until` on its own line. */
  untilBelow: boolean;
  /** "Take cover now". */
  action: string;
  coverage: Coverage;
  /** "Norman is inside the warning area."; null when there's no telling. */
  inside: string | null;
  /** With a tornado warning and a flash flood warning at once: what to do about both, in place of `instruction`, and on one line for the bar. Our words. The other one has a row of its own. */
  both: { text: string; short: string } | null;
  /** "Radar indicated tornado.", "Hail to 1.75 in and 60 mph wind." */
  threat: string | null;
  /** The short instruction, and whose words it is. */
  instruction: Instruction;
  /** The same as one line: "National Weather Service: Move to a basement…", without a name when it's ours. */
  instructionLine: string;
  /** A tornado: "In a mobile home or outdoors: go to the closest sturdy building."; null when the line before says so, and for other warnings. */
  outside: string | null;
  /** "Issued 7:21 PM, 25 min left." */
  timing: string | null;
  /** Who issued it: "National Weather Service", "Environment and Climate Change Canada". */
  agency: string;
  /** Impact tags in words, for chips: "Tornado observed". */
  tags: string[];
}

/** What to do about both a tornado warning and a flash flood warning, for one of the two; null when the place doesn't have both, or for any other alert. */
export function bothAdvice(a: WeatherAlert, alerts: readonly WeatherAlert[], t: Translator): { other: WeatherAlert; text: string; short: string } | null {
  const both = bothDangers(alerts);
  const kind = warningKind(a);
  if (!both || !slabLevel(a) || (kind !== "tornado" && kind !== "flashFlood")) return null;
  return kind === "tornado" ? { other: both.flood, text: t(BOTH_ADVICE.tornadoLeads), short: t(BOTH_ADVICE.tornadoShort) } : { other: both.tornado, text: t(BOTH_ADVICE.floodLeads), short: t(BOTH_ADVICE.floodShort) };
}

/** One warning in words. `applies`: it's one of the place's own alerts (see `coverageOf`); leave it out for one picked on the map. `alerts`: all of the place's own. */
export function describeWarning(a: WeatherAlert, place: Place, say: Speaking, { applies = false, alerts = [] as readonly WeatherAlert[] } = {}): WarningWords {
  const { t } = say;
  const name = warningName(a, t);
  const until = untilText(a, say);
  const instruction = shortInstruction(a, t, alerts);
  const both = bothAdvice(a, alerts, t);
  return {
    alert: a,
    level: slabLevel(a),
    name,
    until,
    untilBelow: name.length + 1 + (until?.length ?? 0) > ONE_LINE,
    action: actionFor(a, t, alerts),
    coverage: coverageOf(a, place, applies),
    inside: insideLine(a, place, t, applies),
    both: both && { text: both.text, short: both.short },
    threat: threatLine(a, say),
    instruction,
    instructionLine: creditLine(instruction, t),
    outside: outsideLine(a, instruction.text, !!both, t),
    timing: timingLine(a, say),
    agency: agencyOf(a, t),
    tags: a.tags.map((tag) => t(tagLabel(tag))),
  };
}

/* ---------- "What to do" ---------- */

export interface WhatToDo {
  alert: WeatherAlert;
  /** The sheet's title: the action. */
  title: string;
  /** The place has a tornado warning and a flash flood warning, and this is one of them: the steps are for both, and these are the two in their own words. */
  both: { line: string; texts: { name: string; agency: string; official: string[] }[] } | null;
  steps: WhatToDoStep[];
  /** Whether some steps are ours: show `ourNote` with them. */
  ours: boolean;
  /** "Steps without a name are general safety advice, not part of the warning." */
  ourNote: string;
  ends: string | null;
  /** The other warnings to act on now, each with its own action and short instruction. */
  also: { alert: WeatherAlert; name: string; action: string; instructionLine: string }[];
  /** Everything the warning itself says to do, in its own language, paragraph by paragraph; empty when it says nothing. */
  official: string[];
  agency: string;
}

/** The "What to do" sheet for a warning; `others`: the rest of the place's alerts. */
export function whatToDo(a: WeatherAlert, others: readonly WeatherAlert[], say: Speaking): WhatToDo {
  const { t } = say;
  const alerts = [a, ...others.filter((o) => o.id !== a.id)].sort(byUrgency);
  const both = bothAdvice(a, alerts, t);
  const steps = both ? BOTH_ADVICE.steps.map((s) => ({ title: t(s.title), text: t(s.text), credit: null })) : stepsFor(a, t, isFlooding(alerts), alerts);
  const words = (x: WeatherAlert) => officialText(x.instruction).map((p) => p.join(" "));
  return {
    alert: a,
    title: actionFor(a, t, alerts),
    both: both && {
      line: oneStop(t("Also in effect: {name}.", { name: [warningName(both.other, t), untilText(both.other, say)].filter(Boolean).join(" ") })),
      texts: [a, both.other].map((x) => ({ name: warningName(x, t), agency: agencyOf(x, t), official: words(x) })).filter((x) => x.official.length > 0),
    },
    steps,
    ours: steps.some((s) => !s.credit),
    ourNote: steps.some((s) => s.credit)
      ? t("Steps without an agency's name are general safety advice, not part of the warning.")
      : t("This is general safety advice, not part of the warning."),
    ends: endsLine(a, say),
    also: others
      .filter((o) => o.id !== a.id && o.id !== both?.other.id && slabLevel(o))
      .sort(byUrgency)
      .map((o) => ({ alert: o, name: warningName(o, t), action: actionFor(o, t, alerts), instructionLine: bothAdvice(o, alerts, t)?.text ?? creditLine(shortInstruction(o, t, alerts), t) })),
    official: words(a),
    agency: agencyOf(a, t),
  };
}

/* ---------- Storms without a warning ---------- */

export interface StormWords {
  /** A warned storm heading here, one the radar tracks here, or a rotating one going by. */
  from: "warning" | "arriving" | "passing";
  /** "Rain and hail about 7:48 PM". */
  title: string;
  /** "7 mi west now, arrives in 13 min. Our estimate from radar." */
  detail: string;
  /** "Follow official warnings." Belongs next to every estimate. */
  note: string;
  /** When it arrives, or is closest. */
  at: number;
  /** `at` is when it's closest: the radar's track has it go by. */
  passes?: boolean;
  /** It's over the place already: no time is said. */
  here?: true;
  alert?: WeatherAlert;
  storm?: IncomingStorm | PassingStorm;
}

const isRotating = (s: Pick<IncomingStorm, "level">) => s.level >= 3;
/** Smaller hail isn't worth naming. */
export const HAIL_IN = 0.5;
const aboutTime = (at: number, { t, timeZone }: Speaking) => withArticle(hourIn(timeZone, at, t), t);
/** Counted from one clock reading to the other, as people do: at 7:35, 7:48 is in 13 min, whatever the seconds say. */
const minutesTo = (at: number, now: number) => Math.max(0, Math.floor(at / MIN) - Math.floor(now / MIN));

/** "7 mi west", as it is now. */
function whereNow(s: IncomingStorm | PassingStorm, place: LatLon, { t, units, now }: Speaking): { distance: string; side: string } {
  const p = stormPosition(s, place, now);
  return { distance: formatters(units).distanceKm(p.distanceKm), side: atSide(t(compassWord(p.bearingDeg)), t) };
}

/** A storm the radar tracks toward the place. */
export function arrivingWords(s: IncomingStorm, place: LatLon, say: Speaking): StormWords {
  const { t, now } = say;
  // Here already, whenever its middle comes: "arrives in 14 min" would read as time left. Those are the storms that flood.
  if (s.over)
    return {
      from: "arriving",
      title: isRotating(s) ? t("Rotating storm over you now") : t("Strong storm over you now"),
      detail: [t("It's over you or right beside you. Our estimate from radar."), s.turns && t("The radar sees it spinning.")].filter(Boolean).join(" "),
      note: t("Follow official warnings."),
      at: s.arrivesAt,
      storm: s,
      here: true,
    };
  const time = aboutTime(s.arrivesAt, say);
  const n = minutesTo(s.arrivesAt, now);
  const vague = isVague(s, n);
  const title = isRotating(s)
    ? t("Rotating storm about {time}", { time })
    : (s.maxHailIn ?? 0) >= HAIL_IN
      ? t("Rain and hail about {time}", { time })
      : vague
        ? maybeSoon(n)
          ? t(s.echo ? "Rain or snow near you within the hour, maybe soon" : "Storm with rain near you within the hour, maybe soon")
          : t(s.echo ? "Rain or snow near you within the hour" : "Storm with rain near you within the hour")
        : s.onlyRain
          ? t(s.echo ? "Rain or snow near you about {time}" : "Storm with rain near you about {time}", { time })
          : t("Strong storm about {time}", { time });
  const where = whereNow(s, place, say);
  const detail = vague ? t("{distance} {side} now. Our estimate from radar.", where) : s.onlyRain && n >= 1 ? t("{distance} {side} now, near you in about {n} min. Our estimate from radar.", { n, ...where }) : n >= 1 ? t("{distance} {side} now, arrives in {n} min. Our estimate from radar.", { n, ...where }) : t("Arriving now. Our estimate from radar.");
  return { from: "arriving", title, detail, note: t("Follow official warnings."), at: s.arrivesAt, storm: s };
}

/** A rotating storm that will miss the place but come close. */
export function passingWords(s: PassingStorm, place: LatLon, say: Speaking): StormWords {
  const { t, units, now } = say;
  const time = aboutTime(s.passesAt, say);
  const closest = formatters(units).distanceKm(s.closestKm);
  const title = t("Rotating storm passes {distance} {side} about {time}", { distance: closest, side: atSide(t(compassWord(s.sideDeg)), t), time });
  const n = minutesTo(s.passesAt, now);
  const where = whereNow(s, place, say);
  const detail = n >= 1 ? t("{distance} {side} now, closest in {n} min. Our estimate from radar.", { n, ...where }) : t("Closest now. Our estimate from radar.");
  return { from: "passing", title, detail, note: t("Follow official warnings."), at: s.passesAt, passes: true, storm: s };
}

/**
 * A warned storm whose own motion line heads for the place, which its warning
 * doesn't cover. `tracked`: what the radar's track says of the storm in it.
 * One storm has one time on a page, and the list under this has the radar's.
 */
function approachingWords(a: WeatherAlert, etaMin: number, tracked: StormWords | null, say: Speaking): StormWords {
  const { t, now } = say;
  return {
    from: "warning",
    title: t("{event} approaching", { event: warningName(a, t) }),
    // It leads here only for places outside its area.
    detail: tracked?.detail ?? `${anyMinute(a.motion && pathTimed(a.motion, now) ? aboutTime(now + etaMin * MIN, say) : null, t, isSoon(false, etaMin))} ${t("Our estimate from the storm's motion in the warning.")}`,
    note: t("Follow official warnings."),
    at: tracked?.at ?? now + etaMin * MIN,
    passes: tracked?.passes,
    alert: a,
  };
}

/** One line of the storm tracking list. */
export interface TrackingRow {
  storm: IncomingStorm | PassingStorm;
  from: "arriving" | "passing";
  /** "Heaviest rain and hail", "Rotation passes south". */
  title: string;
  /** "7 mi west now. Hail up to 2 in." */
  detail: string;
  /** When it arrives, or is closest: epoch ms, minutes from now, and the clock. */
  at: number;
  minutes: number;
  time: string;
  /** It turns, and leads the page for its rain or hail: it has that name here too. One storm, one name. */
  asRain?: boolean;
  /** Its minutes don't hold (lib/only-rain): `time` is "Within the hour" or "Within the hour, maybe soon", and no minutes are said. */
  vague?: true;
}

/** Every storm still to come, soonest first: the ones that arrive and the rotating ones that pass. */
export function trackingRows(storms: readonly IncomingStorm[], passing: readonly PassingStorm[] | undefined, place: LatLon, say: Speaking, turning: readonly (IncomingStorm | PassingStorm)[] = [], lead?: Pick<Opening, "kind" | "storm">): TrackingRow[] {
  const { t, units, now, timeZone } = say;
  const fmt = formatters(units);
  const row = (storm: IncomingStorm | PassingStorm, from: TrackingRow["from"], at: number, title: string, detail: string[]): TrackingRow => ({
    storm,
    from,
    title,
    detail: detail.join(" "),
    at,
    minutes: minutesTo(at, now),
    time: hourIn(timeZone, at, t),
  });
  // One that turns, but not so that it may lead, has its line with the rotation instead of the one for its rain.
  const lines = turning.filter((s): s is IncomingStorm => "arrivesAt" in s);
  return [
    ...[...storms.filter((s) => !lines.some((x) => x.id === s.id)), ...lines].filter((s) => !s.over).filter(stillComing(now)).map((s) => {
      const hail = (s.maxHailIn ?? 0) >= HAIL_IN;
      const asRain = isRotating(s) && lead?.kind === "storm" && lead.storm?.storm?.id === s.id && !isRotating(lead.storm.storm);
      const title = isRotating(s) && !asRain ? t("Rotating storm") : hail ? t("Heaviest rain and hail") : s.onlyRain ? t(s.echo ? "Rain or snow" : "Storm with rain") : t("Heaviest rain");
      const detail = [t("{distance} {side} now.", whereNow(s, place, say))];
      if (s.tvs) detail.push(t("Radar-detected rotation."));
      if (hail) detail.push(t("Hail up to {size}.", { size: whole(fmt.precip(s.maxHailIn! * 25.4)) }));
      if (s.hailUnseen) detail.push(t("Too far from the radar to tell hail."));
      const line = row(s, "arriving", s.arrivesAt, title, detail);
      return { ...line, asRain, ...(isVague(s, line.minutes) && { vague: true as const, time: maybeSoon(line.minutes) ? t("Within the hour, maybe soon") : t("Within the hour") }) };
    }),
    ...[...(passing ?? []), ...turning.filter((s): s is PassingStorm => "passesAt" in s)].filter(stillPassing(now)).map((s) => {
      const side = atSide(t(compassWord(s.sideDeg)), t);
      const where = whereNow(s, place, say);
      const detail = t("{distance} {side} now, {closest} {closestSide} at its closest.", { ...where, closest: fmt.distanceKm(s.closestKm), closestSide: side });
      return row(s, "passing", s.passesAt, t("Rotation passes {side}", { side }), s.tvs ? [t("Radar-detected rotation."), detail] : [detail]);
    }),
  ].sort((a, b) => a.at - b.at);
}

/** "2.00 in" as "2 in": an estimate isn't known to the hundredth. */
export const whole = (size: string) => size.replace(/[.,]0+(?=\D|$)/, "");

/** Storm tracks are asked for every other minute: older than this, they couldn't be. */
const TRACKS_DUE_MS = 5 * MIN;

/** `over` is about the moment of its answer: later than this a fast storm is miles away. */
const OVER_MS = 3 * MIN;
/** And where the radar saw the storm longer ago than this, it's moved on by its track alone: it may have turned or died. */
const SEEN_MS = 10 * MIN;
/** A warned storm due this soon, in minutes, is most likely the one overhead: the warning's spot lies some kilometers from the radar's, and was set minutes ago. */
const SAME_MIN = 10;
/** This long after its time a storm may well still be overhead: its rain and hail go on behind its middle. Our choice, not a counted number, so the words stay careful. */
export const STAYS_MS = 30 * MIN;
/** With a recent answer only so long, and while it has a strong storm near: one it shows far off isn't overhead. */
const STAYS_SEEN_MS = 10 * MIN;

/** An answer of the storm tracking, for what is overhead: `StormEtaResponse.over` and `near`, when it was had (0 for never), and whether asking again fails. */
interface Overhead {
  tracksAt: number;
  failing: boolean;
  over?: number;
  near?: boolean;
}
/** It says how things are now: only such an answer can say that a storm has gone. */
export const isRecent = ({ tracksAt, failing }: Pick<Overhead, "tracksAt" | "failing">, now: number) => !failing && now - tracksAt <= OVER_MS;

/** Whether a strong storm is over the place now: surely, maybe, or not that anyone knows. */
export const overheadNow = (o: Overhead, now: number): "surely" | "maybe" | null => (!o.over || !isRecent(o, now) ? null : now - o.over <= SEEN_MS ? "surely" : "maybe");

/** That in words. `another`: the page speaks of a different one beside it, by a warning or in the list below. */
export function overheadLine(here: "surely" | "maybe", another: boolean, { t }: Speaking, rain = false): string {
  // Airports under such an echo report light rain or snow most often, heavy at 11 of 100, nothing at 20: so "may", and not "heavy" (lib/storm-word).
  if (rain) return t("Rain or snow may be over you now, by the radar.");
  if (another) return here === "surely" ? t("Another storm is over you now.") : t("Another storm may be over you now.");
  return here === "surely" ? t("A storm is over you or right beside you now.") : t("A storm may be over you now.");
}

/** Without a new answer since: a sentence of danger that just went away would read as the all-clear. */
export const lostLine = (at: number, { t, now, timeZone }: Speaking) => oneStop(t("A storm was over you at {time}. We can't see where it is now.", { time: issuedIn(timeZone, at, now, t) }));

/** That one was, or is, due here, and its radar has stopped sending (lib/silent-radar). */
export const lostDueLine = (due: number, say: Speaking, brief = false) =>
  oneStop(say.t(brief ? "A storm was due here about {time}. We can't see it now." : "A storm was due here about {time}. Its radar has gone silent, so we can't see it now.", { time: aboutTime(due, say) }));

/** That one was due here a while ago, or null once nobody need think of it: nobody saw it arrive, it may have turned. */
export function dueLine(came: number | undefined, answer: Overhead, say: Speaking): string | null {
  const { t, now } = say;
  if (!came || !(isRecent(answer, now) ? !!answer.near && now - came <= STAYS_SEEN_MS : now - came <= STAYS_MS)) return null;
  return oneStop(t("A storm was due here about {time}. It may be over you now.", { time: aboutTime(came, say) }));
}

/**
 * What a page under a storm warning says of the storm when the tracking has no arrival for it, from the last answer.
 * All of it is decided here. `warned`: minutes until the warned storm is here, by the warning (`warningArrival`): that
 * is what the warning is about, so nothing else ever takes its place, only a sentence beside it; unless it's the storm
 * overhead itself (`same`, or due within `SAME_MIN`). `timed`: its motion line is new enough for a clock time (`pathTimed`). `came`: when one was due here that has left the tracking since (0
 * for none). `wasOver`: when one was last known to be overhead, while no new answer has said that it's gone.
 * `brief`: only what somebody has to know first, where there's room for one line.
 */
export function noArrivalLine(say: Speaking, { came, warned, timed = true, same, wasOver, lostDue, brief = false, ...answer }: Overhead & { came?: number; warned?: number | null; timed?: boolean; same?: boolean; wasOver?: number; lostDue?: number; brief?: boolean }): string {
  const { t, now } = say;
  const { tracksAt, failing } = answer;
  const late = failing || now - tracksAt > TRACKS_DUE_MS;
  const here = overheadNow(answer, now);
  if (warned != null) {
    const own = warningArrivalLine(warned, timed && !brief, say);
    const itself = same || warned <= SAME_MIN;
    if (!itself) {
      const other = here ? overheadLine(here, true, say) : wasOver && lostLine(wasOver, say);
      return brief ? (here === "surely" && other) || own : [own, other].filter(Boolean).join(" ");
    }
    if (here !== "surely" && !(wasOver && same)) return brief ? own : [own, wasOver && lostLine(wasOver, say)].filter(Boolean).join(" ");
  }
  if (here) return overheadLine(here, false, say);
  if (wasOver && same) return brief ? overheadLine("maybe", false, say) : lostLine(wasOver, say);
  // What may come goes before what was: "a storm was over you at 6:50" alone would read as gone by, with the warning still on.
  const lost = wasOver ? lostLine(wasOver, say) : lostDue ? lostDueLine(lostDue, say) : null;
  if (lost) return brief ? anyMinute(null, t) : `${anyMinute(null, t)} ${lost}`;
  const due = dueLine(came, answer, say);
  if (due) return brief ? overheadLine("maybe", false, say) : due;
  if (brief) return anyMinute(null, t);
  // The warning covers the place, and that nobody has a time doesn't mean that it won't come: half of the towns in warned
  // areas that no path named were reached (lib/storm-path). So that comes first, then why there's no time.
  const why = !tracksAt ? t("No time can be told: storm tracking couldn't be loaded.") : late ? t("No time can be told: storm tracking couldn't be updated.") : t("The radar track isn't clear enough for a time.");
  return `${anyMinute(null, t)} ${why}`;
}

/** Whether the storm overhead is the one a warning is about: the warning's spot, moved on to now, lies close to it. */
export const isWarned = (a: Pick<WeatherAlert, "motion">, overAt: readonly LatLon[], now: number): boolean => !!a.motion && warnedSpots(a.motion, now).some((p) => overAt.some((q) => haversineKm(p, q) <= SAME_STORM_KM));

/**
 * In how many minutes a warning's storm is here, when the warning itself says where it's going: the radar's map draws
 * that path, with clock times, right beside the list. Null when it doesn't come here, or the warning ends before.
 */
export function warningArrival(a: Pick<WeatherAlert, "event" | "motion" | "ends" | "expires">, place: LatLon, now: number): number | null {
  if (!a.motion || !PATH_EVENTS.has(a.event) || a.motion.speedKt < MIN_PATH_KT) return null;
  const eta = stormEta(a.motion, place, 12, now);
  const until = Date.parse(a.ends ?? a.expires);
  return eta == null || eta > PATH_MINUTES || now + eta * MIN > until ? null : eta;
}

const warningArrivalLine = (eta: number, timed: boolean, say: Speaking) =>
  eta < 1 ? say.t("The storm is arriving now, by its motion in the warning.") : anyMinute(timed ? aboutTime(say.now + eta * MIN, say) : null, say.t);

/** The answer is minutes old between refreshes: drop what should be here (or gone by) already. */
const stillComing = (now: number) => (s: IncomingStorm) => s.arrivesAt > now - MIN;
const stillPassing = (now: number) => (s: PassingStorm) => s.passesAt > now - MIN;

/* ---------- The opening ---------- */

export interface OpeningInput {
  place: Place;
  /** /api/alerts for the place (useLocalAlerts). */
  local: readonly WeatherAlert[];
  /** The warnings on the national map (and the hazard map's, with Canada and Germany), wherever they are. */
  national?: readonly WeatherAlert[];
  /**
   * The whole country's list, for `noneOut`: when it was last known to be right (epoch ms, 0 for never), and whether it can
   * tell that there's no warning beside the place. Left out where nobody loads it.
   */
  country?: { at: number; whole: boolean; /** All of it, also when it's too old for `national`. */ all?: readonly WeatherAlert[] };
  /** `alertsUnknown(localAlerts, now)`. */
  unknown: boolean;
  /** False when `local` isn't the place's own word, or a newer answer took back a warning of it: only asking again can say there are none. */
  answered?: boolean;
  /** When the local alerts were last loaded (`dataUpdatedAt`), epoch ms; 0 for never. */
  checkedAt: number;
  /** It says nothing about now (hooks/use-list-old): also when the device slept since then, however short it was. */
  old?: boolean;
  /** False when the NWS said the place is outside the area it covers (an HTTP 400): its empty list means nothing there. */
  covered?: boolean;
  /**
   * The place is in Canada: what Environment Canada's own list says of it. `none`: the whole list is here, recent, and
   * nothing in it is at the place or beside it; `loading`; `unknown`: it can't be had, so nobody may say "none".
   */
  canada?: "none" | "loading" | "unknown";
  /** When Canada's list, or Germany's for a place there, was loaded, epoch ms: the last one that came from its weather service, not one we kept since. */
  theirAt?: number;
  /** It may lack some, or has an entry nobody can place (HazardsResponse.unsure): said beside an alert it does list, too. */
  canadaUnsure?: boolean;
  /** How many messages for the place nobody could read (AlertsResponse.unread). */
  unread?: number;
  /** The NWS doesn't cover the place, and it is in Mexico. */
  mexico?: boolean;
  /** In a country whose own warnings we may have, by its time zone or where it lies, and the NWS hasn't answered yet: what they have out shows already, but not that there's none. */
  abroad?: boolean;
  /** The local alerts are only the storm-based warnings (AlertsResponse.partial). */
  partial?: boolean;
  /** The local alerts were kept for another spot (AlertsResponse.elsewhere). */
  nearby?: boolean;
  /** With `partial`: when the alerts of other kinds in it were last checked, epoch ms. */
  othersAt?: number;
  /** /api/storm-eta. */
  storms?: readonly IncomingStorm[];
  passing?: readonly PassingStorm[];
  /** Rotating ones that don't lead, and are in the storm tracking. */
  turning?: readonly (IncomingStorm | PassingStorm)[];
  /** A strong storm is or may be over the place or near it, or was when it was last seen: no calm sky, whatever else is known. */
  overhead?: boolean;
  /** Of that, more than winter rain is or may be over the place itself: one near it, or rain over it (`overRain`), isn't that. */
  stormHere?: boolean;
  /** Everything on its way is weak rain alone, also what isn't in `storms` (`allWeak` in lib/only-rain), nothing of the radars' list is over the place or going by, and there's no thunder (`thundery`). */
  weak?: boolean;
  /** The map looks back at an old storm, with that day's warnings beside this, which is always about now. */
  lookingBack?: boolean;
  /** Nobody chose the place (lib/first-visit): nothing here may read as the reader's own answer. */
  example?: boolean;
  /** Rain or snow falls at the place already (`fallsAlready` in lib/only-rain). Left out where that isn't known. */
  wet?: boolean;
}

/**
 * What leads:
 * - `red`, `orange`: `warning` says it.
 * - `unknown`: warnings can't be checked; `notice` says so.
 * - `storm`: no warning of any kind here, but a storm is coming; `storm` says when.
 * - `checking`: the first answer (or a fresh one) isn't in yet. Not calm.
 * - `uncovered`: the NWS doesn't warn for this place; `notice` says so, or what Environment Canada says. Not calm.
 * - `partial`: nothing leads, but only the storm-based warnings could be loaded, or one came that can't be read; `notice` says so. Not calm.
 * - `quiet`: a recent answer without anything to act on. `noWarnings` only when it was empty. Also an example's, whatever its alerts.
 */
export type OpeningKind = "red" | "orange" | "unknown" | "storm" | "checking" | "uncovered" | "partial" | "quiet";

export interface AlertRow {
  alert: WeatherAlert;
  name: string;
  until: string | null;
  level: SlabLevel | null;
}

/** An alert on one line, for a row of its own: of two tornado warnings it has to say which is the worse. `example`: the place's name when it isn't the reader's: it says where, and isn't red. */
export const alertRow = (a: WeatherAlert, say: Speaking, example?: string | null): AlertRow => ({
  alert: a,
  name: (example ? `${example}: ` : "") + withRiver(nameInFull(a, say.t), a, say.t),
  until: untilText(a, say),
  // Major flooding of a river has no slab of its own, and must not look like the watch under it.
  level: example ? null : (slabLevel(a) ?? (floodLevel(a) > 1 ? "orange" : null)),
});

export interface Opening {
  kind: OpeningKind;
  /** The only time the calm sky colour may be used: a recent answer from an agency that covers the place, with nothing to act on. */
  calm: boolean;
  warning: WarningWords | null;
  /** The place's other alerts: at most two rows, then "2 more". */
  rows: AlertRow[];
  more: number;
  moreText: string | null;
  /** The storm on its way that leads the `storm` state. Filled in under the others too (a warned storm coming while another warning leads). */
  storm: StormWords | null;
  /** It leads without the word that a warning can come any minute, as it was counted (`officialNow`): winter rain or snow (`echo`, lib/storm-word), or weak plain rain. No official warning's, no storm over the place, none that turns nearby, and no watch for storms. */
  tame: boolean;
  /** Why there's no "No warnings": they can't be checked, haven't been yet or not since one ended, one is right beside the place, or nobody we ask covers it. Under a storm that leads too. */
  notice: { about: "unknown" | "checking" | "uncovered" | "partial" | "beside" | "ended"; title: string; detail: string; /** Where to look instead. */ link?: { label: string; href: string } } | null;
  /** The NWS has no say here, nor has Canada: this country's own warnings may be known (components/world/world-place). */
  world: boolean;
  /** Only from a recent answer that was empty, on a quiet day; under a storm only where `official` says the same. */
  noWarnings: { title: string; detail: string } | null;
  /** Under a storm that leads: what can be said of official warnings here (lib/none-out). `officialNow` words it. */
  official: NoneOut | null;
  /** A warning leads, and the place's list couldn't be refreshed or is old and being asked for again: "Last checked 7:21 PM, 14 min ago. There may be a newer warning we can't see." */
  stale: string | null;
  /** All of the place's alerts, most urgent first. */
  alerts: WeatherAlert[];
  /** So many of the others stand there before "2 more", when that isn't two: one line more for snow or ice that falls here now (lib/ice-there). */
  show?: number;
  /** The place's name when nobody chose it ("Norman, OK"): then nothing leads, and there's no word of warnings but rows that name it. */
  example: string | null;
  /** With `example`, which has no notice: whether its warnings aren't known in full. */
  unsure: boolean;
  /** With `example`: the storm that would lead, were the place the reader's. */
  unled: StormWords | null;
}

const MAX_ROWS = 2;

/** The place's own list is there and recent: what isn't in it isn't in effect here any more. */
export const isAnswered = (o: Pick<Opening, "stale" | "notice"> & Partial<Pick<Opening, "unsure">>) => !o.unsure && !o.stale && !["unknown", "checking", "partial", "ended"].includes(o.notice?.about ?? "");

/** Of the warnings right beside a place, the one to name: with a tornado's and a flash flood's both, since what to do differs. */
function besideLine(near: readonly WeatherAlert[], name: string | null, t: Translator): string {
  const both = bothDangers(near);
  const event = both ? t("{a} and {b}", { a: warningName(both.tornado, t), b: warningName(both.flood, t) }) : warningName(near[0]!, t);
  return name ? t("{event} right beside {place}", { event, place: name }) : t("{event} right beside your area", { event });
}

/** "The Tornado Warning for Norman ran until 7:45 PM." and "We couldn't check for a new one since 7:40 PM." */
function ranLines({ alert, until, at }: Extract<NoneOut, { is: "ran" }>, name: string | null, { t, now, timeZone }: Speaking): [string, string] {
  const event = warningName(alert, t);
  const time = endIn(timeZone, until, now, t);
  return [
    oneStop(name ? t("The {event} for {place} ran until {time}.", { event, place: name, time }) : t("The {event} for your area ran until {time}.", { event, time })),
    oneStop(t("We couldn't check for a new one since {time}.", { time: untilIn(timeZone, at, now, t) })),
  ];
}

/**
 * Beside a storm that leads: what is known of official warnings for the place, for "Follow official warnings" reads as if
 * one were out. What may be said decides `noneOut` alone. `detail`: whose word it is, where there's room.
 * That one can come any minute isn't said of winter rain or snow: within the hour one for a tornado, a thunderstorm or a
 * flash flood came at 0.02 of 100 places (0 to 0.05), one for a snow squall at 0.05 (0 to 0.18), against 2.5 beside other
 * storms (401 days of the winters 2019/20 to 2021/22; branch cold-rain-lead-count, research/cold-rain-lead). With such
 * rain over the place too none came (0 to 1.9), and thunder or hail at 1.1 of 100, against 0.9 with nothing more on its way
 * (160 days; branch cold-rain-over-count). Nor is it said where all on its way is rain alone under 45 dBZ and nothing is
 * over the place: 0.09 of 100 from 50 °F on (0.05 to 0.16; 408 days), 0.01 under it, no more than at places around without
 * any (from June to August it stays: `onlyWeak` in lib/storm-eta); from 45 dBZ on it's 2.5, with hail or rotation 15 (branch rain-line-count, research/rain-line). Storms near the place that don't come to it were in both counts.
 */
export function officialNow({ official, noWarnings, alerts, tame }: Pick<Opening, "official" | "noWarnings" | "alerts" | "tame">, place: Place, say: Speaking): { now: string; more: string; detail?: string } | null {
  if (!official) return null;
  const { t, now } = say;
  const name = placeInSentence(place.name);
  const follow = t("Follow official warnings.");
  // In this order, and both alike: with "none" first a hurried reader relaxed, with it in thinner letters one was thought to be out.
  const can = tame ? "" : t("An official warning can come any minute.");
  // With a watch or an advisory right below, "none" read as if that weren't there. Without a sentence before it, it's said in full too.
  const others = tame || alerts.length > 0;
  switch (official.is) {
    case "beside":
      return { now: `${besideLine(official.alerts, name, t)}.`, more: follow };
    case "ran": {
      const [ran, since] = ranLines(official, name, say);
      return { now: ran, more: `${since} ${follow}` };
    }
    case "none":
      return { now: `${can} ${others ? (name ? t("No warning is out for {place} right now.", { place: name }) : t("No warning is out for your area right now.")) : name ? t("None is out for {place} right now.", { place: name }) : t("None is out for your area right now.")}`.trim(), more: "", detail: `${noWarnings?.detail ?? checkedLine(official.at, say)}.` };
    case "was": {
      const n = Math.floor((now - official.at) / MIN);
      return { now: `${can} ${others ? (name ? t("No warning was out for {place} at the last check, {n} min ago.", { place: name, n }) : t("No warning was out for your area at the last check, {n} min ago.", { n })) : name ? t("None was out for {place} at the last check, {n} min ago.", { place: name, n }) : t("None was out for your area at the last check, {n} min ago.", { n })}`.trim(), more: "" };
    }
    case "unknown":
      return { now: can || follow, more: can && follow };
  }
}

/** Whether a warning to act on is in effect at the place: also at the example's, where none leads. Nothing that calms may be said beside it. */
export const actsHere = (o: Pick<Opening, "warning" | "example" | "alerts">): boolean => !!o.warning || (o.example != null && o.alerts.some(slabLevel));

/** "Last checked 7:21 PM, 14 min ago." */
export function lastChecked(checkedAt: number, { t, now, timeZone }: Speaking): string | null {
  if (!(checkedAt > 0)) return null;
  const time = issuedIn(timeZone, checkedAt, now, t);
  const min = Math.max(0, Math.round((now - checkedAt) / MIN));
  return min < 90 ? t("Last checked {time}, {n} min ago.", { time, n: min }) : oneStop(t("Last checked {time}.", { time }));
}

/** "National Weather Service, checked just now" */
export function checkedLine(checkedAt: number, { t, now }: Pick<Speaking, "t" | "now">, by = "National Weather Service"): string {
  const agency = t(by);
  const n = Math.floor(Math.max(0, now - checkedAt) / MIN);
  return n < 2 ? t("{agency}, checked just now", { agency }) : t("{agency}, checked {n} min ago", { agency, n });
}

/** For a place in Canada without a warning on its list: what Environment Canada says, or where to ask it. Never calm, never "no warnings" on a guess. */
function canadaNotice(state: "none" | "loading" | "unknown", at: number, name: string | null, say: Speaking): NonNullable<Opening["notice"]> {
  const { t } = say;
  if (state === "loading") return { about: "uncovered", title: t("Checking warnings"), detail: t("This takes a few seconds.") };
  if (state === "none")
    return {
      about: "uncovered",
      title: name ? t("Environment Canada lists no warnings for {place}", { place: name }) : t("Environment Canada lists no warnings here"),
      detail: `${checkedLine(at, say, "Environment Canada")}. ${t("Its own page is weather.gc.ca.")}`,
    };
  return {
    about: "uncovered",
    title: t("Check Environment Canada"),
    detail: name
      ? t("We can't tell you there are no warnings for {place}. They're at weather.gc.ca.", { place: name })
      : t("We can't tell you there are no warnings here. They're at weather.gc.ca."),
  };
}

/** Two warnings whose storms are this close together now are about one storm: forecasters mark its spot by eye, minutes apart. */
const SAME_STORM_KM = 10;

/** Where the storm of a warning is now, by the warning's own motion: one spot, or the corners of a line of storms. */
const warnedSpots = (m: StormMotion, now: number): LatLon[] => {
  const km = (m.speedKt * 1.852 * (Math.max(0, now - Date.parse(m.time)) || 0)) / 3_600_000;
  return m.positions.map(([lon, lat]) => destination({ lat, lon }, m.headingDeg, km));
};

/**
 * Whether a warning over the place is already about this warning's storm, and
 * at least as serious. As a storm moves on, the NWS issues the next warning
 * while the last one still runs out: the last one isn't "approaching" those
 * who are under the next.
 */
const alreadyWarned = (a: WeatherAlert, here: readonly WeatherAlert[], now: number) =>
  here.some((h) => {
    if (!a.motion || !h.motion || !PATH_EVENTS.has(h.event) || levelRank(h) < levelRank(a) || h.rank < a.rank) return false;
    const spots = warnedSpots(h.motion, now);
    return warnedSpots(a.motion, now).some((p) => spots.some((q) => haversineKm(p, q) <= SAME_STORM_KM));
  });

/** The storm to lead with when there's no warning: a warned one, then rotation, then the soonest. */
function leadingStorm(input: OpeningInput, alerts: readonly WeatherAlert[], say: Speaking): StormWords | null {
  const { now } = say;
  const have = new Set(alerts.map((a) => a.id));
  const replaced = new Set([...input.local, ...(input.national ?? [])].flatMap((a) => a.references ?? []));
  const approaching = inEffect([...(input.national ?? [])], now)
    .filter((a) => a.motion && PATH_EVENTS.has(a.event) && !have.has(a.id) && !replaced.has(a.id) && !NOT_FOR_PLACES.has(a.source) && !isTest(a) && !isOver(a) && !geometryContains(a.geometry, input.place) && !alreadyWarned(a, alerts, now))
    .map((a) => ({ a, eta: stormEta(a.motion!, input.place, 12, now) }))
    .filter((x): x is { a: WeatherAlert; eta: number } => x.eta != null && x.eta <= PATH_MINUTES)
    .sort((x, y) => levelRank(y.a) - levelRank(x.a) || x.eta - y.eta)[0];
  // One that is only rain or snow leads where nothing else comes: it hid the hail storm behind it.
  const coming = (input.storms ?? []).filter(stillComing(now)).sort((a, b) => +!!a.echo - +!!b.echo || a.arrivesAt - b.arrivesAt);
  const passing = (input.passing ?? []).filter(stillPassing(now)).sort((a, b) => a.passesAt - b.passesAt);
  if (approaching) {
    const { a, eta } = approaching;
    const inside = (s: IncomingStorm | PassingStorm) => geometryContains(a.geometry, stormPosition(s, input.place, now));
    const [comes, passes] = [coming.find(inside), passing.find(inside)];
    return approachingWords(a, eta, comes ? arrivingWords(comes, input.place, say) : passes ? passingWords(passes, input.place, say) : null, say);
  }
  const first = coming.find(isRotating) ?? coming[0];
  // Nor does it lead before a rotating one that goes by.
  if (first && !(first.echo && passing[0])) return arrivingWords(first, input.place, say);
  return passing[0] ? passingWords(passing[0], input.place, say) : null;
}

/** The place's own page at the National Weather Service. */
export const weatherGov = ({ lat, lon }: LatLon) => `https://forecast.weather.gov/MapClick.php?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`;

/** Decides what the page opens with, and words it. */
export function openingState(input: OpeningInput, say: Speaking): Opening {
  const { t, now } = say;
  const { place, checkedAt, answered = true, covered = true } = input;
  const example = input.example ? place.name : null;
  const alerts = alertsFor(place, input.local, input.national ?? [], now);
  const level = alerts[0] && !example ? slabLevel(alerts[0]) : null;
  const fresh = !input.unknown && answered && !input.old && checkedAt > 0 && !isOldList(checkedAt, now);
  const coming = leadingStorm(input, alerts, say);
  // Winter rain or snow isn't news where it's falling already. It keeps its row and its line on the map, and the page isn't calm.
  const mild = coming?.from === "arriving" && !input.stormHere && !input.turning?.length && !alerts.some(isStormWatch);
  const echo = mild && !!coming.storm?.echo;
  const storm = example || (input.wet && echo) ? null : coming;
  const name = placeInSentence(place.name);

  // The one word on whether a warning is out, for the storm's line, "No warnings" and the calm sky alike.
  const out = noneOut(
    { own: { alerts: input.local, at: checkedAt, whole: fresh && covered && !input.partial && !input.unread }, country: { alerts: input.national ?? [], ...(input.country ?? { at: 0, whole: false }) }, here: alerts },
    place,
    now,
    (a) => !NOT_FOR_PLACES.has(a.source) && !isTest(a) && !isOver(a),
  );
  // A warning to act on nearby may cover the other end of a county or a large town: "none" is said of the one point we check.
  const near = inEffect([...(input.country?.all ?? input.national ?? [])], now).some((a) => a.geometry && slabLevel(a) && !isOver(a) && distanceToGeometryKm(a.geometry, place) <= NEAR_KM);
  const atPoint = near && t("No warnings at the point we check for {place}", { place: name ?? t("your place") });
  const none = out.is === "none" || out.is === "was" || (out.is === "unknown" && out.own);
  /** What can be said of warnings beside a storm that leads. */
  const official: NoneOut = near && none ? { is: "unknown", own: false } : out;
  // Weak plain rain only where it's known that no warning is out, here or nearby: a watch or a message nobody could read may say more.
  const tame = echo || (mild && (official.is === "none" || official.is === "was") && !!input.weak && !!input.storms?.every((s) => s.onlyRain));
  // Its own warning has ended, and nobody has asked since: that isn't an answer either.
  const ended = fresh && covered && !input.partial && !input.unread && !none && out.is !== "beside" && !alerts.some(isOfficialWarning);

  // The place's own answer can't be relied on: nothing here may read as an all-clear.
  const known: OpeningKind = !fresh || ended ? "checking" : !covered && !alerts.length ? "uncovered" : input.partial || input.unread ? "partial" : "quiet";
  // Our estimate never stands above an official warning for the place, whatever it's for (a Flood Warning, high wind):
  // the storm is in the tracking list then. One that has a warning itself, and is coming, is official too.
  const under = storm != null && storm.from !== "warning" && alerts.some(isWarning);
  const kind: OpeningKind = example ? (fresh || input.unknown ? "quiet" : "checking") : level ?? (input.unknown ? "unknown" : storm && !under ? "storm" : known);

  const rest = level ? alerts.slice(1) : alerts;
  const rows = rest.slice(0, MAX_ROWS).map((a) => alertRow(a, say, example));
  const more = rest.length - rows.length;

  // What can be said about warnings when none leads: a storm on its way doesn't answer that.
  const check: OpeningKind = kind !== "storm" ? kind : known;
  const checked = lastChecked(checkedAt, say);
  // Kept from the place's last own list, while only the national one can be had.
  const othersChecked = input.partial && input.othersAt && now - input.othersAt > FRESH_MS ? lastChecked(input.othersAt, say) : null;
  // Environment Canada's list is loaded by itself: that the NWS has just answered says nothing of how old it is.
  const theirs = alerts.find((a) => a.source === "eccc" || a.source === "dwd");
  const theirChecked = theirs && input.theirAt && isOldList(input.theirAt, now) ? lastChecked(input.theirAt, say) : null;
  /** A leading one says that itself. */
  const theirsLeads = theirChecked && theirs === alerts[0];
  /** Some are shown all the same: from there, or from our map. */
  const some = alerts.some((a) => !inNationalList(a));
  const newer = t("There may be a newer warning we can't see.");
  const maybe = t("There may be a warning we can't see. Use a weather radio, local TV or weather.gov.");
  const notice: Opening["notice"] = example
    ? null
    : kind === "unknown"
      ? { about: "unknown", title: t("We can't check warnings right now"), detail: checked ? `${checked} ${maybe}` : maybe }
      : check === "checking" && out.is === "ran"
        ? { about: "ended", title: ranLines(out, name, say)[0].replace(/\.$/, ""), detail: ranLines(out, name, say)[1] }
      : check === "checking"
        ? { about: "checking", title: t("Checking warnings"), detail: checked ?? t("This takes a few seconds.") }
        : check === "uncovered" && input.canada
          ? canadaNotice(input.canada, input.theirAt ?? 0, name, say)
          : check === "uncovered"
            ? {
                about: "uncovered",
                title: input.mexico ? t("Check Mexico's weather service") : t("Check your national weather service"),
                detail: name
                  ? t("The National Weather Service doesn't cover {place}, so we can't tell you there are no warnings.", { place: name })
                  : t("The National Weather Service doesn't cover this place, so we can't tell you there are no warnings."),
                ...(input.mexico && { link: { label: "Servicio Meteorológico Nacional", href: "https://smn.conagua.gob.mx/es/" } }),
              }
            : // Some of its warnings are listed, from an older list. A leading one says so itself.
              !level && theirChecked
              ? { about: "uncovered", title: t(theirs!.source === "eccc" ? "Check Environment Canada" : "Check your national weather service"), detail: `${theirChecked} ${newer}` }
            : // Beside one of its alerts, or a warning that leads: not when that says already how old its list is.
              input.canadaUnsure && !covered && !theirsLeads
              ? { about: "uncovered", title: t("Check Environment Canada"), detail: t("There may be another alert that we can't show."), link: { label: "weather.gc.ca", href: "https://weather.gc.ca/" } }
            : // Beside a warning that leads too: a watch may be missing.
              input.unread && (fresh || level)
              ? { about: "partial", title: t("A weather alert is out that this app can't read"), detail: t("See weather.gov."), link: { label: t("See weather.gov."), href: weatherGov(place) } }
              : input.nearby
              ? { about: "partial", title: t("This was asked for a place nearby"), detail: t("There may be other warnings here.") }
              : input.partial && (fresh || level)
              ? {
                  about: "partial",
                  title: some ? t("Some county-wide alerts may be missing") : t("Tornado, thunderstorm and flash flood warnings only"),
                  detail: [some ? t("Watches may be missing too.") : t("Watches and county-wide alerts couldn't be loaded."), othersChecked].filter(Boolean).join(" "),
                }
              : check === "quiet" && out.is === "beside" && kind !== "storm"
                ? { about: "beside", title: besideLine(out.alerts, name, t), detail: t("Follow official warnings.") }
                : null;

  return {
    kind,
    world: (!covered || (!!input.abroad && kind !== "unknown")) && !input.canada && !example,
    calm: kind === "quiet" && !input.overhead && out.is !== "beside" && covered && !coming && !input.turning?.length && !(example && (alerts.length || !fresh)),
    warning: level ? describeWarning(alerts[0]!, place, say, { applies: true, alerts }) : null,
    rows,
    more,
    moreText: more > 0 ? t("{n} more", { n: more }) : null,
    storm,
    tame,
    notice,
    official: kind === "storm" ? official : null,
    noWarnings:
      check === "quiet" && !alerts.length && !example && none && !(kind === "storm" && out.is === "unknown")
        ? input.lookingBack
          ? { title: atPoint || (name ? t("No warnings for {place} right now", { place: name }) : t("No warnings for your area right now")), detail: t("This is about today, not the time on the map. {checked}", { checked: checkedLine(checkedAt, say) }) }
          : { title: atPoint || (name ? t("No warnings for {place}", { place: name }) : t("No warnings for your area")), detail: checkedLine(checkedAt, say) }
        : null,
    stale: !level ? null : input.unknown || (!fresh && answered && checked) ? `${checked ?? t("Other warnings can't be checked right now.")} ${newer}` : theirsLeads ? `${theirChecked} ${newer}` : othersChecked && !inNationalList(alerts[0]!) ? `${othersChecked} ${newer}` : null,
    alerts,
    example,
    unsure: example != null && (!fresh || !!input.partial || !!input.unread || !covered),
    unled: example ? coming : null,
  };
}
