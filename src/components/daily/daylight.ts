import type { Translator } from "@/lib/i18n/core";

/** "9 h 47 min of daylight". A file of its own: the page begins with it, and the sun and moon come after a scroll. */
export function daylight(sunrise: number | null | undefined, sunset: number | null | undefined, t: Translator) {
  if (!sunrise || !sunset || sunset <= sunrise) return undefined;
  const mins = Math.round((sunset - sunrise) / 60);
  return t("{h} h {m} min of daylight", { h: Math.floor(mins / 60), m: mins % 60 });
}
