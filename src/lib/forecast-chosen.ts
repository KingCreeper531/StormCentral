import { HttpError, withTimeout } from "./api/http";
import type { Forecast } from "./api/open-meteo";
import { trueNow } from "./feeds/true-time";
import { askOpenMeteo, fetchMixed, fetchOwn, fetchSteady, firstAnswer } from "./forecast-load";
import { standsIn } from "./forecast-code";
import { hasForecastData, type ForecastSourceId } from "./forecast-source-ids";
import { forecastSource } from "./forecast-sources";
import type { Translator } from "./i18n/core";
import { inTime } from "./in-time";
import { ownServes } from "./own-forecast";

/** Few people have a key of their own: this code only loads for them. */
const googleCode = inTime(() => import("./google-weather"));

/**
 * One national or AI model through Open-Meteo, Google, or our own as somebody's choice. When that source can't serve this
 * place (a regional model elsewhere, a missing or rejected Google key, a
 * failed request), Open-Meteo's best match is shown instead, with a notice
 * (in `t`'s language).
 */
export async function loadChosen(
  lat: number,
  lon: number,
  id: ForecastSourceId,
  googleKey: string,
  signal: AbortSignal | undefined,
  t: Translator,
): Promise<Forecast> {
  const src = forecastSource(id);
  const nothingHere = () => fallback(t("{source} has no forecast for this location, so this is Open-Meteo's best match.", { source: t(src.label) }));
  const steady = () => fetchSteady(lat, lon, signal, t);
  // The NWS standing in for Open-Meteo says so itself; that matters more than why the chosen source isn't here.
  const fallback = async (notice: string) => {
    const f = await steady();
    return standsIn(f) ? f : { ...f, notice };
  };

  if (src.model) {
    try {
      const f = await firstAnswer(askOpenMeteo(lat, lon, src.model), withTimeout(signal, 8_000));
      if (hasForecastData(f.hourly, trueNow())) return { ...f, source: id };
      return nothingHere();
    } catch (err) {
      if (signal?.aborted) throw err;
      // How Open-Meteo refuses a place outside the model's area.
      if (err instanceof HttpError && err.status === 400) return nothingHere();
      return fallback(t("Couldn't load {source} right now, so this is Open-Meteo's best match.", { source: t(src.label) }));
    }
  }

  if (id === "own") {
    const mixed = (s = signal) => fetchMixed(lat, lon, s, t);
    if (!ownServes(id, lat, lon)) return { ...(await mixed()), notice: t("{source} has no forecast for this location, so this is Open-Meteo's best match.", { source: t(src.label) }) };
    return fetchOwn(lat, lon, signal, async (s) => {
      const f = await mixed(s);
      return standsIn(f) ? f : { ...f, notice: t("Couldn't load {source} right now, so this is Open-Meteo's best match.", { source: t(src.label) }) };
    });
  }
  const base = await steady();
  if (id !== "google") return base;
  if (!googleKey) return { ...base, notice: t("Add your Google Weather API key to see Google's forecast.") };
  const google = await googleCode();
  try {
    if (!google) throw new Error("no connection");
    return await google.fetchGoogleForecast(googleKey, base, withTimeout(signal, 20_000));
  } catch (err) {
    if (signal?.aborted) throw err;
    return {
      ...base,
      notice:
        google && err instanceof google.GoogleKeyError
          ? err.quoted
            ? t("Google: {message}", { message: err.message })
            : t(err.message)
          : t("Couldn't reach Google right now, so this is Open-Meteo's best match."),
    };
  }
}
