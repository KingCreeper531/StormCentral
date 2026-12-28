import { startsAt } from "@/lib/alert-when";
import type { Forecast } from "@/lib/api/forecast-shape";
import type { WeatherAlert } from "@/lib/api/types";
import { isIce } from "@/lib/day-chance";
import type { Opening } from "@/lib/opening";
import { snowsNow } from "@/lib/snow";

/** Of snow or ice. A watch says that it may come. */
const OF_ICE = /\b(?:winter|snow|snowfall|blizzard|ice storm|freezing (?:rain|drizzle))\b.* (?:warning|advisory)$/i;
/** What no line may push further down. */
const KEEPS = /Warning$|^(?:Tornado|Severe Thunderstorm|Flash Flood) Watch$/;

/**
 * The alert of snow or ice that would stand behind "1 more" while that falls here, by the page's own word for now: on
 * December 28, 2026 Mount Pocono's Winter Weather Advisory did, under a Flood Watch and a Wind Advisory. It gets a line of
 * its own under the two rows (`OtherAlerts`), one at most, and none where that would push a graver one further down.
 */
export function iceThere({ warning, alerts }: Pick<Opening, "warning" | "alerts">, f: Forecast | undefined, now: number): WeatherAlert | null {
  if (!f || !(snowsNow(f) || (f.current.falls && isIce(f.current.code!)))) return null;
  const hidden = alerts.slice(warning ? 3 : 2);
  const ice = hidden.find((a) => OF_ICE.test(a.event) && startsAt(a, now) == null);
  return ice && !hidden.some((a) => a !== ice && KEEPS.test(a.event)) ? ice : null;
}
