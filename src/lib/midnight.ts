import type { Lang } from "./i18n/lang";

/**
 * An end at midnight, to go after "until", by the day that ends with it: "Fri 12:00 AM" on a Thursday evening reads as
 * a day later than it is. `day`: "today", its name ("Friday", "Jan 4"), or null when it's been said already. Android has
 * the same words (WarningText.end).
 */
export function midnightWords(day: string | null, lang: Lang): string {
  if (lang === "es") return day === "today" ? "la medianoche de hoy" : day ? `la medianoche del ${day}` : "la medianoche";
  return day === "today" ? "midnight tonight" : day ? `midnight ${day}` : "midnight";
}
