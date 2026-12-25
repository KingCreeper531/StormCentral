import type { PlaceZone } from "../clock";
import type { Translator } from "../i18n/core";
import { parts, word, hourIn } from "./say-time";

/**
 * "7:45 to 8:15 PM", "11 AM to 2 PM", "noon to 3 PM", "19:45 to 20:15"; with
 * `from`, "from 1 to 6 PM". Spanish reads "de 7:45 a 8:15 p. m." either way.
 */
export function hourSpan(zone: PlaceZone, start: number, end: number, t: Translator, { from = false } = {}): string {
  const a = parts(zone, start, t);
  const b = parts(zone, end, t);
  let first = hourIn(zone, start, t);
  if (a && b) {
    const sameHalf = a.half === b.half && !word(a, t) && !word(b, t);
    first = (sameHalf ? a.time : (word(a, t) ?? a.time + a.half)) + (a.zone === b.zone ? "" : a.zone);
  }
  const vars = { start: first, end: hourIn(zone, end, t) };
  return from ? t("from {start} to {end}", vars) : t("{start} to {end}", vars);
}
