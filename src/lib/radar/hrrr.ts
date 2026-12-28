/**
 * Future radar: HRRR model simulated reflectivity from IEM's tile cache.
 * Layer `hrrr::REFD-F{minutes}-{init}` is the forecast `minutes` (4 digits,
 * every 15) after model run `init` (YYYYMMDDHHmm, UTC). IEM starts processing
 * a run at :40 past the following hour and finishes ~10 minutes later, so a
 * run is mostly there two hours after its start. Some days it's hours late:
 * then the newest run that is there is used (`newestRun`).
 * https://mesonet.agron.iastate.edu/GIS/model.phtml
 *
 * It comes once the radar is up (radar-queries, `useHrrrRun`): the page's first load has only ./hrrr-when.
 */
import { compactUtc, IEM_TILE_ROOT, type RadarFrame } from "./frames";
import { HRRR_BACK_MS, HRRR_LATENCY_MS, hrrrInit, standsIn } from "./hrrr-when";

const HOUR = 3_600_000;
const STEP_MIN = 15;
/** IEM serves HRRR to forecast hour 18. */
const MAX_FORECAST_MIN = 18 * 60;

/** By then a run is all there, also when IEM was late with it: until then a picture that came out empty is asked for again. */
const COMPLETE_MS = HRRR_LATENCY_MS + 15 * 60_000;

export function hrrrTileUrl(init: number, forecastMin: number): string {
  return `${IEM_TILE_ROOT}/hrrr::REFD-F${String(forecastMin).padStart(4, "0")}-${compactUtc(new Date(init))}/{z}/{x}/{y}.png`;
}

/** One small picture of the lower 48, as late in the run as the bar can ask for within the hour: with it, what comes before is there too. */
const lookUrl = (init: number, wanted: number) =>
  hrrrTileUrl(init, (wanted + 9 * HOUR - init) / 60_000).replace("{z}/{x}/{y}", "3/1/3");

/** Whether IEM has a run. For one it hasn't it answers 503, without a picture. Throws when nobody answers at all. */
async function isThere(init: number, wanted: number): Promise<boolean> {
  try {
    const res = await fetch(lookUrl(init, wanted), { credentials: "omit", signal: AbortSignal.timeout(8000) });
    return res.ok && (res.headers.get("content-type") ?? "").startsWith("image/");
  } catch (err) {
    if (err instanceof Error && err.name === "TimeoutError") return false;
    throw err;
  }
}

/** The last run found: it isn't asked for again. */
let found: number | null = null;

/** The newest run that's there, from `wanted` (`hrrrInit`) back, or null. One question for each, one after the other. */
export async function newestRun(wanted: number): Promise<number | null> {
  const have = standsIn(found, wanted) ? found : null;
  try {
    for (let init = wanted; init >= wanted - HRRR_BACK_MS; init -= HOUR) {
      if (init === have) return init;
      if (await isThere(init, wanted)) return (found = init);
    }
  } catch (err) {
    if (have === null) throw err;
    return have;
  }
  return null;
}

/**
 * Forecast frames from just after `after` (the last observed scan) to
 * `hours` ahead of `now`, every `everyMin` minutes, on the 15-minute grid.
 * Each keeps its own time, whichever run (`init`) it comes from.
 */
export function hrrrFrames(after: number, now: number, hours: number, init = hrrrInit(now), everyMin = 30): RadarFrame[] {
  if (hours <= 0) return [];
  const step = Math.max(STEP_MIN, Math.round(everyMin / STEP_MIN) * STEP_MIN) * 60_000;
  const end = Math.min(now + hours * HOUR, init + MAX_FORECAST_MIN * 60_000);
  const frames: RadarFrame[] = [];
  for (let t = Math.ceil((Math.max(after, now) + 1) / step) * step; t <= end; t += step) {
    const minutes = Math.round((t - init) / 60_000);
    if (minutes < 0 || minutes % STEP_MIN) continue;
    frames.push({ id: `hrrr-${compactUtc(new Date(init))}-${minutes}`, time: t, tileUrl: hrrrTileUrl(init, minutes), maxzoom: 8, forecast: true, fixedFrom: init + COMPLETE_MS, ...(init < hrrrInit(now) && { run: init }) });
  }
  return frames;
}
