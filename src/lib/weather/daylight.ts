import type { Translator } from "../i18n/core";

/** "9 h 18 min of daylight", from the sun's rise and set (epoch seconds). */
export function daylight(sunrise: number | null | undefined, sunset: number | null | undefined, t: Translator) {
  if (!sunrise || !sunset || sunset <= sunrise) return undefined;
  const mins = Math.round((sunset - sunrise) / 60);
  return t("{h} h {m} min of daylight", { h: Math.floor(mins / 60), m: mins % 60 });
}
