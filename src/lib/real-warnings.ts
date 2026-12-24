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
import { isTest } from "./opening";
import { slabLevel } from "./warning-advice";

export interface CheckedPlace extends LatLon {
  name: string;
  /** The place on the screen; the others are saved ones that are watched. */
  selected: boolean;
}

export interface Moment {
  own: number;
  even: number;
}

export interface Answer {
  data: AlertsResponse;
  /** When it was asked for. */
  at: Moment;
}

export type RealCheck =
  | { kind: "clear" }
  /** Nothing recent is known, but the question is on its way. */
  | { kind: "asking" }
  /** No answer, or only an old one. */
  | { kind: "unknown" }
  /** The selected place is outside what the NWS covers. */
  | { kind: "abroad" }
  | { kind: "real"; alert: WeatherAlert; place: CheckedPlace };

/** How old an answer may be for something to start, and for it to go on. */
export const START_MS = 2 * 60_000;
export const GO_ON_MS = 5 * 60_000;
/** How long an answer is waited for before what is known counts as nothing. */
export const WAIT_MS = 10_000;

/** Any warning in effect, of whatever kind, and the two watches in which a warning can come any minute. */
export function countsAsReal(a: WeatherAlert): boolean {
  if (isTest(a)) return false;
  return /(Warning|Emergency)$|^Evacuation Immediate$|^(Tornado|Severe Thunderstorm) Watch$/.test(calledEvent(a)) || a.category === "warning" || slabLevel(a) != null;
}

/** The longer of the two: a phone that slept has one clock that stood still, and one that was set back has the other. */
const since = (from: Moment, now: Moment) => Math.max(now.own - from.own, now.even - from.even);

export function checkReal(
  asked: readonly { place: CheckedPlace; answer: Answer | undefined }[],
  { now, maxAge, askingSince }: { now: Moment; maxAge: number; askingSince: Moment | null },
): RealCheck {
  // The most serious first, wherever it is: a wind warning here mustn't hide a tornado at a saved place.
  const real = asked
    .flatMap(({ place, answer }) => (answer?.data.alerts ?? []).filter(countsAsReal).map((alert) => ({ kind: "real" as const, alert, place })))
    .sort((a, b) => b.alert.rank - a.alert.rank || Number(b.place.selected) - Number(a.place.selected))[0];
  if (real) return real;
  if (asked.some(({ place, answer }) => place.selected && answer?.data.covered === false)) return { kind: "abroad" };
  const known = asked.length > 0 && asked.every(({ answer }) => answer && since(answer.at, now) + (answer.data.old ?? 0) * 1000 <= maxAge);
  if (known) return { kind: "clear" };
  return askingSince && since(askingSince, now) < WAIT_MS ? { kind: "asking" } : { kind: "unknown" };
}
