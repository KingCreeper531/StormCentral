import type { Forecast } from "./api/forecast-shape";
import { HttpError } from "./api/http";
import type { Translator } from "./i18n/core";
import { in48, knownIn48 } from "./us-outline";

/**
 * Who stands in for Open-Meteo outside the 48 states, once the National Weather Service has said no (Alaska's southeast
 * lies among Canada's cities): in Canada Environment Canada, and elsewhere, or where that has nothing, Open-Meteo's
 * public store, where a build has it (lib/store-forecast). A file of its own: hardly anybody ever needs it.
 */
export async function fetchAbroad(lat: number, lon: number, signal: AbortSignal, t: Translator): Promise<Forecast> {
  // Detroit and Windsor: only the outline tells them apart, and it may still be on its way. If it doesn't come, a neighbour's forecast is better than none.
  const inUs = await knownIn48(lat, lon);
  if (in48(lat, lon)) throw new HttpError("Not abroad", 404);
  // Roughly Canada: its own lines come with the rest, only when it's asked.
  if (lat > 41 && lon > -142 && lon < -52) {
    try {
      const { fetchCanadaForecast } = await import("./canada-forecast");
      return await fetchCanadaForecast(lat, lon, signal);
    } catch (err) {
      if (signal.aborted) throw err;
    }
  }
  if (inUs) throw new HttpError("Perhaps in the US", 404);
  return (await import("./store-forecast")).fetchStoreForecast(lat, lon, signal, t);
}
