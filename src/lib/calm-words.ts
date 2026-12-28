/** What a screen reader is told of a warning more quietly than the warning itself: that it lasts longer, and that it's over. Loads after the page (components/opening/calm-voice). */
import type { WeatherAlert } from "./api/types";
import { isOver, namesOf } from "./alerting/told";
import { inEffect } from "./alerts";
import { deviceByName } from "./clock";
import { describeWarning, placeInSentence, warningName, type Place, type Speaking } from "./opening";
import { noteUntil, UNSAID, untilOf, type Said } from "./opening-tracks";
import { slabLevel } from "./warning-advice";
import { oneStop } from "./weather/say-time";

/**
 * That a warning which was said already lasts longer now: once for each later end, or null; and the end `announceNew`
 * left out. It's no new warning and nothing worse, so it's for the quiet voice. Call it after `announceNew`, which says the end itself.
 */
export function announceLonger(alerts: readonly WeatherAlert[], said: Said, place: Place, say: Speaking): string | null {
  const out: string[] = [];
  if (deviceByName(say.timeZone)) return null;
  for (const a of alerts) {
    // One without an end that can be read (`readable` leaves it empty) has nothing to be later than.
    if (!slabLevel(a) || isOver(a, say.now) || !(a.ends || a.expires)) continue;
    const names = namesOf(a, said, "");
    const told = names.map((name) => said.until?.[name]).filter((at) => at != null);
    if (!told.length) continue;
    const [was, until] = [Math.max(...told), untilOf(a, say.now)];
    // Its next update may name only this message.
    noteUntil(said, names, Math.max(was, until));
    // (Until further notice, and still: no number.)
    if (!(until - was >= 60_000)) continue;
    const w = describeWarning(a, place, say, { applies: true });
    if (w.until) out.push(was === UNSAID ? `${w.name} ${w.until}.` : say.t("{warning} now {until}.", { warning: w.name, until: w.until }));
  }
  return out.length ? oneStop(out.join(" ")) : null;
}

/** The kinds of warnings to act on that were in effect, each with its name as last seen. */
export type Held = Map<string, string>;

/**
 * That a warning is over, for whoever can't see its slab go: once, and only by an answer about now (`answered`), for a
 * list that couldn't be had says nothing of it. By kind, not by message: while a second tornado warning holds, nothing
 * here may sound as if the danger were gone. What else to act on goes on is said with it. `red`: a page that tells of
 * nothing but red ones.
 */
export function announceOver(alerts: readonly WeatherAlert[], answered: boolean, held: Held, place: Place, say: Speaking, red = false): string | null {
  if (!answered) return null;
  const now = new Map(inEffect([...alerts], say.now).flatMap((a) => (red ? slabLevel(a) === "red" : slabLevel(a)) ? [[a.event, warningName(a, say.t)] as const] : []));
  const over = [...held].filter(([kind]) => !now.has(kind)).map(([, name]) => name);
  held.clear();
  for (const [kind, name] of now) held.set(kind, name);
  if (!over.length) return null;
  const { t } = say;
  const names = (list: Iterable<string>) => new Intl.ListFormat(t.locale).format(new Set(list));
  const at = placeInSentence(place.name);
  const gone = at ? t("No longer in effect for {place}: {warnings}.", { place: at, warnings: names(over) }) : t("No longer in effect for your area: {warnings}.", { warnings: names(over) });
  return now.size ? `${gone} ${t("Still in effect: {warnings}.", { warnings: names(now.values()) })}` : gone;
}
