import type { WeatherAlert } from "../api/types";
import { floodOf, riverOf } from "../rivers";
import { eventOf, floodLevel, isOver, type News, type Told } from "./told";

/**
 * Which flood warnings are shown without a sound. Every river gauge has a warning of its own, many for a whole county: on
 * August 27, 2017 one place in Houston had thirty, one after the other through the night. After thirty sounds that say
 * nothing new people switch warnings off, and miss the one for a tornado.
 *
 * Without a sound: while another flood warning that rang is still on at the place, and this one is no worse. It's shown
 * all the same: the two end at different times, and the end of the first would look like the end of the flood.
 *
 * With one: when it's worse; when it's the first whose outline has the place in it; and major flooding always, since it
 * cuts off another way out, but for a second gauge of the same river within the hour; and always where a dam or a levee
 * fails. The other one counts for no more than it still is now: a flood moves down a
 * river, and a gauge that rang as major and has gone down must not silence the next one that gets there.
 *
 * Android: Floods.java, held to the same answers by quiet-floods-checks.json.
 */
const isFlood = (a: WeatherAlert) => a.event === "Flood Warning" && !a.said;
const HOUR = 3_600_000;
/** A flood unlike the others that are on: a dam or a levee that fails, or one the bulletin itself calls deadly. Only its WHAT line counts: places "below the dam" are in many. */
const GRAVE = /\* WHAT\.\.\.[^*]*?\b(?:dams?|levees?|dikes?|breach\w*|fail(?:s|ed|ing|ures?)?|catastrophic|emergency|life[- ]threatening|particularly dangerous)\b/i;

/** The other flood warnings at the place that rang there and are on now, by its whole list. */
const others = ({ a, event, place }: News, listed: readonly WeatherAlert[], told: Told, now: number) =>
  listed.flatMap((b) => {
    const key = `${eventOf(b, (name) => told.ends[`${name}@${place}`])}@${place}`;
    const rang = told.rang?.[key];
    return isFlood(b) && b !== a && key !== `${event}@${place}` && rang != null && !isOver(b, now) ? [{ b, level: Math.min(rang[0], floodLevel(b)), at: rang[1] }] : [];
  });

/** `outline`: this one has an outline, with the place in it. `listed`: everything the weather service lists for the place now; null when that isn't known, and then it rings. */
export function isQuietFlood(news: News, outline: boolean, listed: readonly WeatherAlert[] | null, told: Told, now: number): boolean {
  const { a, event } = news;
  if (!isFlood(a) || !listed || GRAVE.test(a.description)) return false;
  const on = others(news, listed, told, now);
  if (!on.length) return false;
  const river = riverOf(a)?.river;
  const same = on.filter((o) => river && riverOf(o.b)?.river === river);
  // A gauge's warning that doesn't say how bad it gets may be anything. One without a gauge (FA) never says it, but it
  // says what happens: without that (too long for our server's message) it may be a dam.
  if (!floodOf(a) && !(/\.FA\.W\./.test(event) && /\* WHAT\.\.\./.test(a.description))) return same.length > 0;
  const level = floodLevel(a);
  if (level === 2) return same.some((o) => o.level === 2 && now - o.at <= HOUR);
  if (outline && !on.some((o) => o.b.geometry)) return false;
  return on.some((o) => o.level >= level);
}

/** Whether any flood warning rang at a place, so that it's worth asking what is on there. */
export const floodRang = (told: Told, place: string, now: number) => Object.keys(told.rang ?? {}).some((k) => k.endsWith(`@${place}`) && !/\.(?:SS|FF)\.W\./.test(k) && (told.ends[k] ?? 0) > now);

/** Notes that this one was shown with a sound. */
export function noteRang(told: Told, { a, event, place }: News, now: number) {
  if (isFlood(a)) (told.rang ??= {})[`${event}@${place}`] = [floodLevel(a), now];
}
