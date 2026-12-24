import { HttpError, withTimeout } from "./api/http";
import { fetchForecast, type Forecast } from "./api/open-meteo";
import { forecastSource, hasForecastData, type ForecastSourceId } from "./forecast-sources";
import { fetchGoogleForecast, GoogleKeyError } from "./google-weather";
import { translator, type Translator } from "./i18n/core";
import { fetchNwsForecast } from "./nws-forecast";

/** How long Open-Meteo may take before the National Weather Service is asked as well. */
export const HEDGE_MS = 6_000;

/**
 * Open-Meteo's best match, or, where that refuses, fails or takes too long, the National Weather Service's own
 * forecast with a notice, so a US place always has one. Whichever answers first is shown. When neither can, the
 * error is Open-Meteo's: it says why (used up, no connection), and outside the US it's the only source.
 */
export async function fetchSteady(lat: number, lon: number, signal?: AbortSignal, t: Translator = translator("en")): Promise<Forecast> {
  const stop = new AbortController();
  const cancel = () => stop.abort(signal?.reason);
  if (signal?.aborted) cancel();
  signal?.addEventListener("abort", cancel, { once: true });
  let hedge: ReturnType<typeof setTimeout> | undefined;
  try {
    const main = fetchForecast(lat, lon, stop.signal);
    // Settles once it's time for the other source: Open-Meteo failed, or it's late.
    const late = new Promise<void>((resolve) => {
      hedge = setTimeout(resolve, HEDGE_MS);
      main.catch(() => resolve());
    });
    const other = late.then(async () => {
      if (stop.signal.aborted) throw stop.signal.reason;
      const f = await fetchNwsForecast(lat, lon, stop.signal);
      return { ...f, notice: t("Open-Meteo isn't answering right now, so this is the National Weather Service's forecast.") };
    });
    other.catch(() => {}); // reported by `main` below
    try {
      return await Promise.any([main, other]);
    } catch {
      return await main;
    }
  } finally {
    clearTimeout(hedge);
    signal?.removeEventListener("abort", cancel);
    stop.abort();
  }
}

/**
 * The forecast from the chosen source. When that source can't serve this
 * place (a regional model elsewhere, a missing or rejected Google key, a
 * failed request), Open-Meteo's best match is shown instead, with a notice
 * (in `t`'s language; English when omitted).
 */
export async function loadForecast(
  lat: number,
  lon: number,
  id: ForecastSourceId,
  googleKey: string,
  signal?: AbortSignal,
  t: Translator = translator("en"),
): Promise<Forecast> {
  const src = forecastSource(id);
  const nothingHere = () => fallback(t("{source} has no forecast for this location, so this is Open-Meteo's best match.", { source: t(src.label) }));
  const steady = () => fetchSteady(lat, lon, signal, t);
  // The NWS standing in for Open-Meteo says so itself; that matters more than why the chosen source isn't here.
  const fallback = async (notice: string) => {
    const f = await steady();
    return f.source === "nws" ? f : { ...f, notice };
  };

  if (src.model) {
    try {
      const f = await fetchForecast(lat, lon, signal, src.model);
      if (hasForecastData(f.hourly, Date.now())) return { ...f, source: id };
      return nothingHere();
    } catch (err) {
      if (signal?.aborted) throw err;
      // How Open-Meteo refuses a place outside the model's area.
      if (err instanceof HttpError && err.status === 400) return nothingHere();
      return fallback(t("Couldn't load {source} right now, so this is Open-Meteo's best match.", { source: t(src.label) }));
    }
  }

  const base = await steady();
  if (id !== "google") return base;
  if (!googleKey) return { ...base, notice: t("Add your Google Weather API key to see Google's forecast.") };
  try {
    return await fetchGoogleForecast(googleKey, base, withTimeout(signal, 20_000));
  } catch (err) {
    if (signal?.aborted) throw err;
    return {
      ...base,
      notice:
        err instanceof GoogleKeyError
          ? err.quoted
            ? t("Google: {message}", { message: err.message })
            : t(err.message)
          : t("Couldn't reach Google right now, so this is Open-Meteo's best match."),
    };
  }
}

/** A short hash, so a changed key refetches without the key itself sitting in the query cache. */
export function keyTag(key: string): string {
  if (!key) return "none";
  let h = 5381;
  for (let i = 0; i < key.length; i++) h = ((h << 5) + h + key.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
