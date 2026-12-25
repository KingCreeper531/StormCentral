/**
 * Whether a real warning is known for the places someone cares about, and whether that is known at all. For what may
 * only run while there is none (the practice warning). Not knowing is never "none".
 *
 * Nothing here goes by the time of day: a clock that is wrong must neither hide a warning nor make an old list look new.
 * An alert that is in the list counts, whatever its end says, and the age of a list is time that has passed.
 */
import { calledEvent } from "./alerts";
import type { AlertsResponse, WeatherAlert } from "./api/types";
import type { LatLon } from "./geo";
import { isTest, levelRank } from "./opening";
import { slabLevel } from "./warning-advice";

export interface CheckedPlace extends LatLon {
  name: string;
  country?: string;
  /** The place on the screen; the others are saved ones that are watched. */
  selected: boolean;
}

export interface Moment {
  own: number;
  even: number;
}

export interface Answer {
  data: AlertsResponse;
  /** When the place's whole list was last asked for and came; null when it never did. */
  at: Moment | null;
}

const isPart = (data: AlertsResponse) => !!data.partial || !!data.from || !!data.unread;

/**
 * What's known of a place after another answer. One that is only a part of its list (`partial`: watches and more may be
 * missing) or has a message nobody can read counts for what is in it, but not as an answer: the time of the last whole one stays. So does one from the
 * archive (`from`), which never says that there are none.
 */
export const heard = (before: Answer | undefined, data: AlertsResponse, at: Moment): Answer => ({ data, at: isPart(data) ? (before?.at ?? null) : at });

export type RealCheck =
  | { kind: "clear" }
  /** Nothing recent is known, but the question is on its way. */
  | { kind: "asking" }
  /** No answer, or only an old one. */
  | { kind: "unknown" }
  /** The selected place is outside what the NWS covers. */
  | { kind: "abroad" }
  | ({ kind: "real" } & RealWarning);

/** How old an answer may be for something to start, and for it to go on. */
export const START_MS = 2 * 60_000;
export const GO_ON_MS = 5 * 60_000;
/** How long an answer is waited for before what is known counts as nothing. */
export const WAIT_MS = 10_000;

const isWarning = (a: WeatherAlert) => /(Warning|Emergency)$|^Evacuation Immediate$/.test(calledEvent(a)) || a.category === "warning";

/** Warnings that run for days and ask nobody to act this minute. A kind that isn't in this list, or is new, isn't one of them. */
const STANDING =
  /^((Areal |River )?Flood|Coastal Flood|Lakeshore Flood|High Surf|Winter Storm|Blizzard|Ice Storm|Lake Effect Snow|Extreme Cold|Wind Chill|Freeze|Hard Freeze|Extreme Heat|Excessive Heat|Red Flag|Gale|Storm|Hurricane Force Wind|Hazardous Seas|Heavy Freezing Spray) Warning$/;

/** A real warning that stands beside a practice, by name, but doesn't end it. Never one the app shows as one to act on now. */
export const standsBeside = (a: WeatherAlert): boolean => !isTest(a) && slabLevel(a) == null && STANDING.test(calledEvent(a));

/**
 * What a practice must not run beside: every warning to act on now (what the app shows in red or orange), any other
 * warning that isn't surely one of the long ones, and the two watches in which a warning can come any minute.
 */
export function countsAsReal(a: WeatherAlert): boolean {
  if (isTest(a) || standsBeside(a)) return false;
  return isWarning(a) || slabLevel(a) != null || /^(Tornado|Severe Thunderstorm) Watch$/.test(a.event);
}

export interface RealWarning {
  alert: WeatherAlert;
  place: CheckedPlace;
  /** Everything in effect there: with a flash flood warning too, nobody may be sent to a basement. */
  others?: readonly WeatherAlert[];
}

/** The long warnings in effect, the selected place's first. */
export const standing = (asked: readonly { place: CheckedPlace; answer: Answer | undefined }[]): RealWarning[] =>
  asked.flatMap(({ place, answer }) => (answer?.data.alerts ?? []).filter(standsBeside).map((alert) => ({ alert, place }))).sort((a, b) => Number(b.place.selected) - Number(a.place.selected));

/** What nobody may be asked to do at the selected place for an exercise, though its warnings leave time: go down where water may come in, or go out into that weather. */
export function cautions(beside: readonly RealWarning[]): { flood: boolean; outside: boolean } {
  const here = beside.filter((w) => w.place.selected).map((w) => w.alert.event);
  const flood = here.some((e) => /Flood/.test(e));
  return { flood, outside: flood || here.some((e) => /Winter Storm|Blizzard|Ice Storm|Snow|Cold|Chill|Freez|Heat|Wind|Gale|^Storm Warning/.test(e)) };
}

/** The longer of the two: a phone that slept has one clock that stood still, and one that was set back has the other. */
const since = (from: Moment, now: Moment) => Math.max(now.own - from.own, now.even - from.even);

/** Its whole list is here, and recent. */
const isKnown = (answer: Answer | undefined, now: Moment, maxAge: number) => !!answer?.at && since(answer.at, now) + (answer.data.old ?? 0) * 1000 <= maxAge;

/** As exactly as places are asked for, about 100 yards: a phone that lies still doesn't change places with every fix. */
export const placeKey = (p: LatLon) => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;

/** Places whose newest list is recent and whole: a warning that isn't in it is over. A part of a list may just not have it, and not knowing doesn't end one. Nor does a list that doesn't say when it was made: it can be older than the warning. */
export const wholePlaces = (asked: readonly { place: CheckedPlace; answer: Answer | undefined }[], { now, maxAge }: { now: Moment; maxAge: number }): string[] =>
  asked.filter(({ answer }) => isKnown(answer, now, maxAge) && !isPart(answer!.data) && answer!.data.covered !== false && !!answer!.data.listChanged).map(({ place }) => placeKey(place));

/** Saved places the weather service doesn't cover: nobody may be told that they're checked. */
export const uncheckedPlaces = (asked: readonly { place: CheckedPlace; answer: Answer | undefined }[]): string[] =>
  asked.filter(({ place, answer }) => !place.selected && answer?.data.covered === false).map(({ place }) => place.name);

/** Above 0 when the first is the more serious one, 0 when they are alike: by what the app calls urgent, then by its rank. */
export const moreSerious = (a: WeatherAlert, b: WeatherAlert) => levelRank(a) - levelRank(b) || a.rank - b.rank;

/** The same warning, or a newer message of it; for a place a few miles on, too. */
export const isSameWarning = (before: RealWarning, now: RealWarning) => before.alert.id === now.alert.id || !!now.alert.references?.includes(before.alert.id);

/** Every warning that counts as real. The most serious first, wherever it is: a wind warning here mustn't hide a tornado at a saved place. Then the selected place's. */
export const realOnes = (asked: readonly { place: CheckedPlace; answer: Answer | undefined }[]): RealWarning[] =>
  asked
    .flatMap(({ place, answer }) => (answer?.data.alerts ?? []).filter(countsAsReal).map((alert) => ({ alert, place, others: answer!.data.alerts })))
    .sort((a, b) => moreSerious(b.alert, a.alert) || Number(b.place.selected) - Number(a.place.selected));

/**
 * What the page goes on saying after a real warning's screen was closed: the most serious one here and the most serious
 * one at a saved place, the one from the screen (`real`) first. `told`: the id of the warning in the page's own red bar,
 * which knows only the selected place, and only red ones. That one isn't said a second time, as if there were two.
 */
export function barsFor(real: RealWarning, counted: readonly RealWarning[], told: string | null): RealWarning[] {
  const at = (selected: boolean) => (real.place.selected === selected ? real : counted.find((w) => w.place.selected === selected && w.alert.id !== real.alert.id));
  const other = at(!real.place.selected);
  return [real, ...(other ? [other] : [])].filter((w) => w.alert.id !== told);
}

export function checkReal(
  asked: readonly { place: CheckedPlace; answer: Answer | undefined }[],
  { now, maxAge, askingSince }: { now: Moment; maxAge: number; askingSince: Moment | null },
): RealCheck {
  const real = realOnes(asked)[0];
  if (real) return { kind: "real", ...real };
  if (asked.some(({ place, answer }) => place.selected && answer?.data.covered === false)) return { kind: "abroad" };
  const known = asked.length > 0 && asked.every(({ answer }) => isKnown(answer, now, maxAge));
  if (known) return { kind: "clear" };
  return askingSince && since(askingSince, now) < WAIT_MS ? { kind: "asking" } : { kind: "unknown" };
}
