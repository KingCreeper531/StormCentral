import { startsAt } from "./alert-when";
import { isOrder } from "./alerts";
import type { Forecast } from "./api/forecast-shape";
import type { WeatherAlert } from "./api/types";
import { isIce } from "./day-chance";
import type { Opening } from "./opening";
import { snowsNow } from "./snow";

/** Of snow or ice. A watch says that it may come. */
const OF_ICE = /\b(?:winter|snow|snowfall|blizzard|ice storm|freezing (?:rain|drizzle))\b.* (?:warning|advisory)$/i;
/** What no line may push further down, beside orders and civil emergencies (`isOrder`). */
const KEEPS = /Warning$|^(?:Tornado|Severe Thunderstorm|Flash Flood) Watch$/;

/**
 * The alert of snow or ice that would stand behind "1 more" while that falls here, by the page's own word for now: on
 * December 28, 2026 Mount Pocono's Winter Weather Advisory did, under a Flood Watch and a Wind Advisory. It gets a line of
 * its own right under the two rows (`OtherAlerts`), one at most, and none where that would push a graver one further down.
 */
function iceThere({ warning, alerts }: Pick<Opening, "warning" | "alerts">, now: number): WeatherAlert | null {
  const hidden = alerts.slice(warning ? 3 : 2);
  const ice = hidden.find((a) => OF_ICE.test(a.event) && startsAt(a, now) == null);
  return ice && !hidden.some((a) => a !== ice && (isOrder(a.event) || KEEPS.test(a.event))) ? ice : null;
}

const led = <M extends { opening: Opening }>(m: M, now: number): M => {
  const there = iceThere(m.opening, now);
  if (!there) return m;
  const { warning, alerts } = m.opening;
  const rest = alerts.filter((a) => a !== there);
  const at = warning ? 3 : 2;
  return { ...m, opening: { ...m.opening, alerts: [...rest.slice(0, at), there, ...rest.slice(at)], show: 3 } };
};
/** The forecast with that rule in it while snow or ice falls. It comes with the airports' answer (hooks/word-near), so the page's first load doesn't carry it. */
export const withIceThere = (f: Forecast): Forecast => (snowsNow(f) || (f.current.falls && isIce(f.current.code!)) ? { ...f, current: { ...f.current, led } } : f);
