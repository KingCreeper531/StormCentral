import { parseForecast, type Forecast } from "./api/forecast-shape";
import { getJson, HttpError } from "./api/http";
import { trueNow } from "./feeds/true-time";
import type { Translator } from "./i18n/core";
import { issuedIn } from "./weather/view";

/** What /api/store-forecast answers with: when it was read (epoch ms), and the forecast as Open-Meteo gives it. */
export interface StoreAnswer {
  at: number;
  forecast: unknown;
}

/** From this age on it says from when it is. */
const SAY_FROM_MS = 3_600_000;

/** Only in a build that says so. Android's background runner has no `process`, and no server of ours beside it either. */
function on(): boolean {
  try {
    return process.env.NEXT_PUBLIC_STORE_FORECAST === "on";
  } catch {
    return false;
  }
}

/** Open-Meteo's forecast by way of its public store, for when its service doesn't answer outside the 48 states (server/store-forecast). */
export async function fetchStoreForecast(lat: number, lon: number, signal: AbortSignal, t: Translator): Promise<Forecast> {
  if (!on()) throw new HttpError("Not in this build", 404);
  const { at, forecast } = await getJson<StoreAnswer>(`/api/store-forecast?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`, { signal, timeoutMs: 15_000 });
  const f = parseForecast(forecast, at);
  if (!f.hourly.time.length || !f.daily.time.length) throw new Error("No forecast from the store");
  const notice =
    trueNow() - at < SAY_FROM_MS
      ? t("Open-Meteo's service isn't answering right now, so this is its forecast from its public store.")
      : t("Open-Meteo's service isn't answering right now, so this is its forecast from its public store, read {time}.", { time: issuedIn(f.timezone, at, trueNow(), t) });
  return { ...f, us: false, source: "store", notice };
}
