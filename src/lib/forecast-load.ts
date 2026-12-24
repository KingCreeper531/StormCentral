import { HttpError, withTimeout } from "./api/http";
import { fetchBlend, fetchForecast, type Forecast } from "./api/open-meteo";
import { nearConus } from "./day-chance";
import { forecastSource, hasForecastData, type ForecastSourceId } from "./forecast-sources";
import { fetchGoogleForecast, GoogleKeyError } from "./google-weather";
import { translator, type Translator } from "./i18n/core";
import { fetchNwsForecast } from "./nws-forecast";
import { nwsPoint } from "./nws-point";
import { mixUs, type Blend } from "./us-mix";

/** An Open-Meteo request that hasn't answered by now is asked again: one that hangs would otherwise hold the page up for 15 s. */
export const AGAIN_MS = 2_000;
/** …and by now the National Weather Service is asked as well. */
export const OTHER_MS = 2_500;

interface Try<T> {
  /** Start after this long without an answer, or as soon as every earlier one has failed. */
  after: number;
  run: (signal: AbortSignal) => Promise<T>;
  /** Only against a slow answer: after a refusal it would be refused too. */
  onlyIfSlow?: boolean;
}

/**
 * The first of several requests to answer; each starts only when the ones before it are slow or have failed, and the
 * rest are cancelled. When none answers, the error is the first one's.
 */
export function firstAnswer<T>(tries: readonly Try<T>[], signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const stop = new AbortController();
    const timers: ReturnType<typeof setTimeout>[] = [];
    let started = 0;
    let failed = 0;
    let first: { err: unknown } | undefined;
    const finish = (done: () => void) => {
      timers.forEach(clearTimeout);
      signal?.removeEventListener("abort", cancel);
      done();
      stop.abort();
    };
    const cancel = () => finish(() => reject(signal!.reason));
    const start = (k: number) => {
      if (k !== started || stop.signal.aborted) return;
      started++;
      tries[k]!.run(stop.signal).then(
        (v) => finish(() => resolve(v)),
        (err) => {
          failed++;
          if (k === 0 || !first) first = { err };
          if (failed < started || stop.signal.aborted) return;
          while (tries[started]?.onlyIfSlow) {
            started++;
            failed++;
          }
          if (started < tries.length) start(started);
          else finish(() => reject(first!.err));
        },
      );
    };
    if (signal?.aborted) return cancel();
    signal?.addEventListener("abort", cancel, { once: true });
    tries.forEach((t, k) => k > 0 && timers.push(setTimeout(() => start(k), t.after)));
    start(0);
  });
}

/** Open-Meteo, asked a second time when the first request is slow. */
const askOpenMeteo = (lat: number, lon: number, model: string | null): Try<Forecast>[] => [
  { after: 0, run: (s) => fetchForecast(lat, lon, s, model) },
  // Not from the browser's cache: there, the same request would wait for the first one.
  { after: AGAIN_MS, run: (s) => fetchForecast(lat, lon, s, model, "no-store"), onlyIfSlow: true },
];

/**
 * Open-Meteo's best match, or, where that refuses, fails or takes too long, the National Weather Service's own
 * forecast with a notice, so a US place always has one. When neither can, the error is Open-Meteo's: it says why (used
 * up, no connection), and outside the US it's the only source.
 */
export function fetchSteady(lat: number, lon: number, signal?: AbortSignal, t: Translator = translator("en")): Promise<Forecast> {
  const nws: Try<Forecast> = {
    after: OTHER_MS,
    run: async (s) => ({
      ...(await fetchNwsForecast(lat, lon, s, { point: nwsPoint })),
      notice: t("Open-Meteo isn't answering right now, so this is the National Weather Service's forecast."),
    }),
  };
  return firstAnswer([...askOpenMeteo(lat, lon, null), nws], signal);
}

/** How long the page waits for the National Blend once the best match is there. */
export const BLEND_WAIT_MS = 1_500;
/** A Blend this old still goes in when the next one doesn't come, so the page doesn't change forecasts for that. */
const BLEND_KEEP_MS = 3 * 3_600_000;
const blends = new Map<string, { at: number; blend: Blend }>();

/**
 * The best match, with the National Blend mixed in (lib/us-mix) in the contiguous US. The two are asked for at once,
 * and the page shows what is there once: a Blend that's late waits for the next refresh, it never changes a forecast
 * somebody is reading.
 */
async function fetchMixed(lat: number, lon: number, signal: AbortSignal | undefined, t: Translator): Promise<Forecast> {
  if (!nearConus(lat, lon)) return fetchSteady(lat, lon, signal, t);
  const stop = new AbortController();
  const cancel = () => stop.abort(signal?.reason);
  signal?.addEventListener("abort", cancel, { once: true });
  const place = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const asked = firstAnswer<Blend>(
    [
      { after: 0, run: (s) => fetchBlend(lat, lon, s) },
      { after: AGAIN_MS / 2, run: (s) => fetchBlend(lat, lon, s, "no-store"), onlyIfSlow: true },
    ],
    stop.signal,
  ).then(
    (blend) => {
      blends.delete(place);
      blends.set(place, { at: Date.now(), blend });
      if (blends.size > 20) blends.delete(blends.keys().next().value!);
      return blend;
    },
    () => null,
  );
  try {
    const base = await fetchSteady(lat, lon, signal, t);
    if (base.source === "nws") return base;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fresh = await Promise.race([asked, new Promise<null>((r) => (timer = setTimeout(r, BLEND_WAIT_MS, null)))]);
    clearTimeout(timer);
    const kept = blends.get(place);
    const blend = fresh ?? (kept && Date.now() - kept.at < BLEND_KEEP_MS ? kept.blend : null);
    return blend ? mixUs(base, blend) : base;
  } finally {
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
      const f = await firstAnswer(askOpenMeteo(lat, lon, src.model), withTimeout(signal, 8_000));
      if (hasForecastData(f.hourly, Date.now())) return { ...f, source: id };
      return nothingHere();
    } catch (err) {
      if (signal?.aborted) throw err;
      // How Open-Meteo refuses a place outside the model's area.
      if (err instanceof HttpError && err.status === 400) return nothingHere();
      return fallback(t("Couldn't load {source} right now, so this is Open-Meteo's best match.", { source: t(src.label) }));
    }
  }

  const base = id === "auto" ? await fetchMixed(lat, lon, signal, t) : await steady();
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
