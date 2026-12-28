/** What a screen reader is told of a warning more quietly than the warning itself: that it lasts longer, and that it's over. Loads after the page (components/opening/calm-voice). */
import type { WeatherAlert } from "./api/types";
import { endOf, isOver, namesOf } from "./alerting/told";
import { inEffect } from "./alerts";
import { deviceByName } from "./clock";
import { describeWarning, placeInSentence, warningName, type Place, type Speaking } from "./opening";
import { noteUntil, seriousness, UNSAID, untilOf, type Said } from "./opening-tracks";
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

/** What is known of one agency's list: when the answer that stands in was made (epoch ms), and whether it's one that can say "there's none": all of it, and from the agency itself. */
export interface ListState {
  at: number;
  whole: boolean;
}
export type Lists = Partial<Record<NonNullable<WeatherAlert["source"]>, ListState>>;

/** A kind of warning to act on that was in effect, as last seen. */
interface Kept {
  name: string;
  level: number;
  red: boolean;
  /** When it ends by itself. */
  until: number;
  /** What `said` knows its messages by. */
  names: Set<string>;
  /** The lists that had it, and of what time each was then. */
  seen: Map<string, number>;
}
export type Held = Map<string, Kept>;

/**
 * That a warning is over, for whoever can't see its slab go: once. Only when the very list that had it was asked again
 * since, is whole and lacks it; one that ran out by the clock, once a list from after its end is here. A list that can't
 * be had says nothing of an end, and neither does this.
 *
 * By kind, not by message: while a second tornado warning holds, nothing here may sound as if the danger were gone. What
 * else to act on goes on is said with it, and `beside`, the line of one right beside the place. An emergency that is a
 * plain warning now is told as that, and a red one that is orange now by its words of now ("Move indoors now."). What was
 * told as over or lowered is news again when it comes back (`said`): the measure is what somebody last heard.
 */
export function announceOver(alerts: readonly WeatherAlert[], lists: Lists, held: Held, said: Said, place: Place, say: Speaking, beside: string | null = null): string | null {
  const { t } = say;
  const now = new Map<string, WeatherAlert[]>();
  for (const a of inEffect([...alerts], say.now)) if (slabLevel(a)) now.set(a.event, [...(now.get(a.event) ?? []), a]);
  const worst = (list: WeatherAlert[]) => list.reduce((a, b) => (seriousness(b) > seriousness(a) ? b : a));
  const over: string[] = [];
  const lower: string[] = [];
  /** Kinds that seem lowered, only not for sure: they're kept as they were. */
  const waits = new Set<string>();
  /** Lists that had one of a kind that is on by another list, and may have it still. */
  const left: [kind: string, source: string, at: number, until: number][] = [];
  for (const [kind, was] of held) {
    const on = now.get(kind);
    // The lists that may still have what they had, for all that's known: they weren't asked again, can't be had or lack some,
    // or, where the warning's time ran out, aren't from after its end.
    const unsure = [...was.seen].filter(([source, seen]) => {
      const list = lists[source as keyof Lists];
      const listed = on?.some((b) => (b.source ?? "nws") === source);
      return !(list?.whole && list.at > seen && (listed || say.now < was.until || list.at >= was.until));
    });
    if (on) {
      const a = worst(on);
      if (seriousness(a) >= was.level) {
        for (const [source, at] of unsure) if (!on.some((b) => (b.source ?? "nws") === source)) left.push([kind, source, at, was.until]);
        continue;
      }
      // The worse one may still be on.
      if (unsure.length) {
        waits.add(kind);
        continue;
      }
      if (warningName(a, t) !== was.name) over.push(was.name);
      else if (was.red && slabLevel(a) !== "red") {
        const w = describeWarning(a, place, say, { applies: true });
        // With its end, so `announceLonger` needn't say that again.
        noteUntil(said, namesOf(a, said, ""), untilOf(a, say.now));
        lower.push(`${[w.name, w.until].filter(Boolean).join(" ")}. ${w.action}.`);
      } else continue;
      for (const b of on) for (const name of namesOf(b, said, "")) if (said.levels[`${name}@`] != null) said.levels[`${name}@`] = seriousness(b);
      // Told once: where only the early list has the one of now, nothing below writes that down.
      Object.assign(was, { name: warningName(a, t), level: seriousness(a), red: slabLevel(a) === "red" });
      continue;
    }
    if (unsure.length) continue;
    over.push(was.name);
    held.delete(kind);
    for (const name of was.names) {
      delete said.ends[`${name}@`];
      delete said.levels[`${name}@`];
    }
  }
  for (const [kind, all] of now) {
    // One that only the early list had may have been over before, or may still come: its going says nothing.
    const on = all.filter((a) => !a.early);
    if (!on.length) continue;
    const a = worst(on);
    const seen = new Map(on.map((b) => [b.source ?? "nws", lists[b.source ?? "nws"]?.at ?? 0] as [string, number]));
    const was = held.get(kind);
    if (was && waits.has(kind)) {
      for (const [source, at] of seen) if (!was.seen.has(source)) was.seen.set(source, at);
      for (const b of on) for (const name of namesOf(b, said, "")) was.names.add(name);
      continue;
    }
    const still = left.filter(([k]) => k === kind);
    for (const [, source, at] of still) seen.set(source, at);
    held.set(kind, {
      name: warningName(a, t),
      level: seriousness(a),
      red: slabLevel(a) === "red",
      until: Math.max(...on.map((b) => endOf(b, say.now)), ...still.map(([, , , until]) => until)),
      names: new Set(on.flatMap((b) => namesOf(b, said, ""))),
      seen,
    });
  }
  if (!over.length) return lower.length ? oneStop(lower.join(" ")) : null;
  const names = (list: Iterable<string>) => new Intl.ListFormat(t.locale).format(new Set(list));
  const at = placeInSentence(place.name);
  return [
    at ? t("No longer in effect for {place}: {warnings}.", { place: at, warnings: names(over) }) : t("No longer in effect for your area: {warnings}.", { warnings: names(over) }),
    now.size > 0 && t("Still in effect: {warnings}.", { warnings: names([...now.values()].map((on) => warningName(worst(on), t))) }),
    ...lower,
    beside && `${beside}.`,
  ]
    .filter(Boolean)
    .join(" ");
}
