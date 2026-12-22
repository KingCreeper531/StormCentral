/**
 * When an alert holds, in words. Half of what the NWS sends is ahead of time
 * (a winter storm warning in the afternoon for the night, a gale watch two
 * days early): "until" alone would read as if it were already going on.
 */
import type { WeatherAlert } from "./api/types";
import type { Translator } from "./i18n/core";
import { untilIn } from "./weather/view";

/** When an alert sent ahead of time begins, in epoch ms; null once it has, or when it never said. */
export function startsAt(a: Pick<WeatherAlert, "onset">, now: number): number | null {
  const at = Date.parse(a.onset ?? "");
  return at > now ? at : null;
}

const OPEN_ENDED = /until further notice/i;

/** Whether it has no end yet: its text says so, and only the message itself expires. */
export const openEnded = (a: Pick<WeatherAlert, "ends" | "headline" | "description">) => !a.ends && (OPEN_ENDED.test(a.headline ?? "") || OPEN_ENDED.test(a.description));

/**
 * "until 8:00 PM", "until Wed 12:00 PM", "from Wed 6:00 AM until 6:00 PM",
 * "until further notice"; null when it gives no usable time.
 */
export function whenText(a: Pick<WeatherAlert, "onset" | "ends" | "expires" | "headline" | "description">, zone: string | undefined, now: number, t: Translator): string | null {
  const begins = startsAt(a, now);
  const start = begins == null ? null : untilIn(zone, begins, now, t);
  if (openEnded(a)) return start ? t("from {start} until further notice", { start }) : t("until further notice");
  const end = Date.parse(a.ends ?? a.expires);
  if (!Number.isFinite(end)) return start ? t("from {start}", { start }) : null;
  // The end's day is only said when it isn't the day it begins.
  return begins != null && start ? t("from {start} until {when}", { start, when: untilIn(zone, Math.max(end, begins), begins, t) }) : t("until {when}", { when: untilIn(zone, end, now, t) });
}

/** The same, to stand on its own: "Until 8:00 PM". */
export const whenLine = (...of: Parameters<typeof whenText>) => (whenText(...of) ?? "").replace(/^./, (c) => c.toUpperCase());
