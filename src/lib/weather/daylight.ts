import type { Translator } from "../i18n/core";

const DAY = 86_400;
/** Whether the sun stays down or up all of a day, by its seconds of daylight: weeks of it in the far north of Alaska and Canada. */
export const sunAllDay = (seconds: number | null | undefined): "down" | "up" | null => (seconds == null ? null : seconds < 60 ? "down" : seconds > DAY - 60 ? "up" : null);

/** The same in words, null on any other day. */
export function sunAllDayText(seconds: number | null | undefined, t: Translator): string | null {
  const all = sunAllDay(seconds);
  return all && t(all === "down" ? "The sun doesn't rise today" : "The sun doesn't set today");
}

/** "9 h 18 min of daylight", from the sun's rise and set (epoch seconds). */
export function daylight(sunrise: number | null | undefined, sunset: number | null | undefined, t: Translator) {
  if (!sunrise || !sunset || sunset <= sunrise) return undefined;
  const mins = Math.round((sunset - sunrise) / 60);
  return t("{h} h {m} min of daylight", { h: Math.floor(mins / 60), m: mins % 60 });
}
