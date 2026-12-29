/** Freezing rain that is over leaves its ice on the roads for as long as it stays cold: the day's name no longer tells of it then. */
import type { Forecast } from "../api/open-meteo";
import { isIce } from "../day-chance";

const HOUR = 3_600_000;
/** 34 °F. */
const COLD_C = 1.2;
/** So long after the ice it's looked back for: an evening's is there on the way to work. */
const BACK = 36 * HOUR;
/** From this chance (%) on an hour's ice is taken as fallen. */
const FELL = 50;

/** When the freezing rain ended (ms) whose ice may still be there: never warmer than 34 °F since, by the hours and now. Null while some falls or is about to. */
export function icyUntil(f: Forecast, now: number): number | null {
  const { time, precipProb, temp } = f.hourly;
  const code = f.hourly.code ?? [];
  if (!code.some((c) => isIce(c ?? 0))) return null;
  const ends = time.map((s) => s * 1000);
  const next = ends.findIndex((to) => to > now);
  if (next < 0 || isIce(code[next] ?? 0) || isIce(f.current.code ?? 0) || (f.current.temp ?? 99) > COLD_C) return null;
  const last = ends.findLastIndex((to, i) => to <= now && now - to <= BACK && isIce(code[i] ?? 0) && (precipProb[i] ?? 100) >= FELL);
  return last >= 0 && temp.slice(last, next).every((c) => c != null && c <= COLD_C) ? ends[last]! : null;
}
