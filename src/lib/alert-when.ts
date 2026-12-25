/**
 * When an alert holds, in words. Half of what the NWS sends is ahead of time
 * (a winter storm warning in the afternoon for the night, a gale watch two
 * days early): "until" alone would read as if it were already going on.
 */
import type { WeatherAlert } from "./api/types";
import { canadaColor } from "./canada";
import type { PlaceZone } from "./clock";
import type { Translator } from "./i18n/core";
import { endIn, untilIn } from "./weather/view";

/** When an alert sent ahead of time begins, in epoch ms; null once it has, or when it never said. */
export function startsAt(a: Pick<WeatherAlert, "onset">, now: number): number | null {
  const at = Date.parse(a.onset ?? "");
  return at > now ? at : null;
}

/** Those that have begun first, then the soonest to: to choose between alerts that weigh the same. */
export const begunFirst = (now: number) => (a: Pick<WeatherAlert, "onset">, b: Pick<WeatherAlert, "onset">) => (startsAt(a, now) ?? 0) - (startsAt(b, now) ?? 0);

/** When it ends, in epoch ms; null when that isn't known: a flood without an end has a message that can expire before the water rises (`begins`). */
export function endAfter(a: Pick<WeatherAlert, "ends" | "expires">, begins: number): number | null {
  const end = Date.parse(a.ends ?? a.expires);
  return end > begins ? end : null;
}

const OPEN_ENDED = /until further notice/i;

/** Whether it has no end yet: its text says so, and only the message itself expires. */
export const openEnded = (a: Pick<WeatherAlert, "ends" | "headline" | "description">) => !a.ends && (OPEN_ENDED.test(a.headline ?? "") || OPEN_ENDED.test(a.description));

/**
 * "until 8:00 PM", "until Wed 12:00 PM", "until midnight tonight", "from Wed 6:00 AM until 6:00 PM",
 * "until further notice"; null when it gives no usable time. One of Canada's says its color first, which counts there
 * more than its name and which the color of a row alone can't tell everybody: "red, until 8:00 PM".
 */
export function whenText(a: Timed & Partial<Pick<WeatherAlert, "source" | "severity">>, zone: PlaceZone, now: number, t: Translator): string | null {
  const color = canadaColor({ source: a.source, severity: a.severity ?? "" });
  const when = timeText(a, zone, now, t);
  return !color ? when : when ? t(IN_COLOR[color], { when }) : t(color);
}

const IN_COLOR = { Red: "red, {when}", Orange: "orange, {when}", Yellow: "yellow, {when}" };
type Timed = Pick<WeatherAlert, "onset" | "ends" | "expires" | "headline" | "description">;
function timeText(a: Timed, zone: PlaceZone, now: number, t: Translator): string | null {
  const begins = startsAt(a, now);
  const start = begins == null ? null : untilIn(zone, begins, now, t);
  if (openEnded(a)) return start ? t("from {start} until further notice", { start }) : t("until further notice");
  const end = endAfter(a, begins ?? -Infinity);
  if (end == null) return start ? t("from {start}", { start }) : null;
  // The end's day is only said when it isn't the day it begins.
  return begins != null && start ? t("from {start} until {when}", { start, when: endIn(zone, end, now, t, begins) }) : t("until {when}", { when: endIn(zone, end, now, t) });
}

/** The same, to stand on its own: "Until 8:00 PM". */
export const whenLine = (...of: Parameters<typeof whenText>) => (whenText(...of) ?? "").replace(/^./, (c) => c.toUpperCase());
