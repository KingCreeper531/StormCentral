import type { Forecast } from "../api/forecast-shape";
import { LIKELY } from "../day-code";
import { WET_MM } from "../weather/rain-outlook";

const HOUR = 3_600_000;
/** So many hours after this one are looked at. */
const HOURS = 3;
/**
 * Whether the forecast likely has more rain or snow in the hours after this one: then what the radar sees ending is a
 * pause. "Light rain here now, about to end" stood on Radar while Daily said "Rain now, over by 7 PM", and both were right.
 */
export const moreLater = ({ hourly: { time, precip, precipProb } }: Pick<Forecast, "hourly">, now: number): boolean =>
  // An hour's figures stand at its end.
  time.some((s, i) => s * 1000 - HOUR > now && s * 1000 - HOUR <= now + HOURS * HOUR && (precip[i] ?? 0) >= WET_MM && (precipProb[i] ?? 100) >= LIKELY);
