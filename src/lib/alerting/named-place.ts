/**
 * Warnings for the example's place, for whoever got them before the app said that it's an example (lib/first-visit
 * `wasWatched`). They go on, but may be about a town where nobody of them lives: so the place comes first, by its name,
 * what to do is for whoever is there, and they're asked. On Android: WarningText.body and AlertsWorker.warningTitle.
 */
import { calledEvent } from "../alerts";
import type { WeatherAlert } from "../api/types";
import { translate } from "../i18n/core";
import type { Lang } from "../i18n/lang";
import { eventName } from "../i18n/nws-events";
import { slabLevel, warningKind } from "../warning-advice";

/** "Norman, OK: Tornado Warning". */
export const namedTitle = (a: WeatherAlert, place: string, lang: Lang) => translate(lang, "{place}: {rule}", { place, rule: eventName(lang, calledEvent(a)) });

/** `both`: a tornado and a flash flood warning are on at once, and the text says what goes for both. */
export function namedAction(a: WeatherAlert, both: boolean, lang: Lang): string {
  const kind = slabLevel(a) && !both ? warningKind(a) : null;
  return kind === "tornado" ? translate(lang, "If you're there: take cover now.") : kind === "flashFlood" ? translate(lang, "If you're there: move to higher ground now.") : "";
}

/** The last line, which the page has too. */
export const ASK = "Is this your place? Say where you are.";
