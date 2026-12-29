import { getJson, HttpError } from "./api/http";
import { parseBlend, unlikePlace } from "./api/forecast-shape";
import { fetchBlend, fetchBlendRun, fetchForecast, type Forecast } from "./api/open-meteo";
import { trueNow } from "./feeds/true-time";
import { OTHER_MS, standsIn } from "./forecast-code";
import type { ForecastSourceId } from "./forecast-source-ids";
import { translator, type Translator } from "./i18n/core";
import { dataFrom } from "./own-age";
import { OWN_WAIT_MS, ownServes, ownStandsIn, ownUrl, readOwn, STAND_IN_OLDEST_MS } from "./own-forecast";
import type { Blend } from "./us-mix";
import { in48, knownIn48 } from "./us-outline";
import { inTime } from "./in-time";

export { fetchAirQuality } from "./api/open-meteo";
export { putRightAtTheBorder } from "./border-forecast";

/** For when Open-Meteo doesn't answer: asked for along with it, so it's here by then. */
const nwsCode = inTime(() => import("./nws-stand-in"));
/** That code with what reads the answer: asked for ahead, so an outage of ours too finds both here. */
export const nwsReady = async (): Promise<boolean> => !!(await (await nwsCode())?.nwsGrid());
/** These two come with the first forecast, not with the page. */
const mixCode = inTime(() => import("./us-mix"));
const valleyCode = inTime(() => import("./valley"));
/** Only for places outside the US. */
const canadaCode = inTime(() => import("./canada-mix"));

/** An Open-Meteo request that hasn't answered by now is asked again: one that hangs would otherwise hold the page up for 15 s. */
export const AGAIN_MS = 2_000;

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
export const askOpenMeteo = (lat: number, lon: number, model: string | null): Try<Forecast>[] => [
  { after: 0, run: (s) => fetchForecast(lat, lon, s, model) },
  // Not from the browser's cache: there, the same request would wait for the first one.
  { after: AGAIN_MS, run: (s) => fetchForecast(lat, lon, s, model, "no-store"), onlyIfSlow: true },
];

const askOwn = async (lat: number, lon: number, signal: AbortSignal, oldest?: number) => readOwn(await getJson(ownUrl(lat, lon), { signal, timeoutMs: 8_000 }), trueNow(), oldest);

/** How long our own forecast has when it stands in, before the National Weather Service is asked as well. */
const OWN_HEAD_START_MS = 1_000;

/**
 * Open-Meteo's best match, or, where that refuses, fails or takes too long, our own forecast (where a build has it,
 * lib/own-forecast) or the National Weather Service's, with a notice, so a US place always has one. Where that has
 * none, in Canada Environment Canada's for a city nearby. When nobody can, the error is Open-Meteo's: it says why (used
 * up, no connection), and elsewhere it's the only source.
 */
export function fetchSteady(lat: number, lon: number, signal?: AbortSignal, t: Translator = translator("en")): Promise<Forecast> {
  void nwsCode();
  const askOurs = async (s: AbortSignal): Promise<Forecast> => {
    const f = await askOwn(lat, lon, s, STAND_IN_OLDEST_MS);
    const time = dataFrom(f, trueNow(), t);
    const notice = time
      ? t("Open-Meteo isn't answering right now, so this is Storm Central's own forecast, made from data of {time}.", { time })
      : t("Open-Meteo isn't answering right now, so this is Storm Central's own forecast.");
    return { ...f, notice };
  };
  const own: Try<Forecast>[] = ownStandsIn(lat, lon) ? [{ after: OTHER_MS, run: askOurs }] : [];
  const nws: Try<Forecast> = {
    after: OTHER_MS + (own.length ? OWN_HEAD_START_MS : 0),
    run: async (s) => {
      const code = await nwsCode();
      if (!code) throw new Error("no connection");
      return {
        ...(await code.fetchNwsForecast(lat, lon, s, { point: code.nwsPoint })),
        notice: t("Open-Meteo isn't answering right now, so this is the National Weather Service's forecast."),
      };
    },
  };
  // Only once the National Weather Service has said no: Alaska's southeast lies among Canada's cities.
  const canada: Try<Forecast> = {
    after: OTHER_MS + 10_000,
    run: async (s) => {
      const { fetchCanadaForecast } = await import("./canada-forecast");
      // Detroit and Windsor: only the outline tells them apart, and it may still be on its way. If it doesn't come, a neighbour's forecast is better than none.
      await knownIn48(lat, lon);
      if (in48(lat, lon)) throw new HttpError("Not in Canada", 404);
      return fetchCanadaForecast(lat, lon, s);
    },
  };
  // Roughly Canada: its own lines come with the rest, only when it's asked, and so may the outline that knows a border town.
  const near = lat > 41 && lon > -142 && lon < -52 && in48(lat, lon) !== true;
  const [first, again] = askOpenMeteo(lat, lon, null) as [Try<Forecast>, Try<Forecast>];
  // A slow answer may be none: the code that reads the other forecast comes in meanwhile.
  const slow = { ...again, run: (s: AbortSignal) => (void nwsReady(), again.run(s)) };
  return firstAnswer([first, slow, ...own, nws, ...(near ? [canada] : [])], signal);
}

/** How long the page waits for the National Blend once the best match is there. */
export const BLEND_WAIT_MS = 1_500;
/** A Blend this old still goes in when the next one doesn't come, so the page doesn't change forecasts for that. */
const BLEND_KEEP_MS = 3 * 3_600_000;
const blends = new Map<string, { at: number; blend: Blend }>();
/** When its newest run began: the same for every place, asked at most every half hour. */
const RUN_KEEP_MS = 30 * 60_000;
let run: { at: number; began: Promise<number | null> } | null = null;

/** The note about it is a safeguard: after this long the Blend counts as a new one. */
const RUN_WAIT_MS = 500;
/** The land's height around the place is one small file, asked for with the forecast and kept: a slow one waits for the next refresh. */
const HEIGHT_WAIT_MS = 500;
/** `p`, or null when it takes longer. */
async function soon<T>(p: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((r) => (timer = setTimeout(r, ms, null)));
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

function blendRun(): Promise<number | null> {
  if (!run || Date.now() - run.at > RUN_KEEP_MS) {
    const asked = { at: Date.now(), began: fetchBlendRun().catch(() => null) };
    run = asked;
    // Not known this time: ask again with the next forecast.
    void asked.began.then((t) => t == null && run === asked && (run = null));
  }
  return run.began;
}

/**
 * Asks for the Blend at once, twice when it's slow. What it returns gives it within `BLEND_WAIT_MS`, or the last one of
 * the place while that's young enough; null when there is none.
 */
function askBlend(lat: number, lon: number, height: Promise<number | null>, signal: AbortSignal | undefined): () => Promise<Blend | null> {
  const place = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const began = soon(blendRun(), RUN_WAIT_MS);
  const mix = mixCode();
  const ask = (land: boolean) =>
    firstAnswer(
      [
        { after: 0, run: (s) => fetchBlend(lat, lon, land, s) },
        { after: AGAIN_MS / 2, run: (s) => fetchBlend(lat, lon, land, s, "no-store"), onlyIfSlow: true },
      ],
      signal,
    );
  const asked = ask(false)
    // Once it's there: a slow best match, which says how high the place is, is no reason to ask for it again.
    .then(async (raw): Promise<Blend | null> => {
      const blend = parseBlend(raw, undefined, unlikePlace(raw, await height) ? await ask(true) : undefined);
      const code = await mix;
      if (!code || code.runTooOld(await began, trueNow())) return null;
      blends.delete(place);
      blends.set(place, { at: Date.now(), blend });
      if (blends.size > 20) blends.delete(blends.keys().next().value!);
      return blend;
    })
    .catch(() => null);
  return async () => {
    const fresh = await soon(asked, BLEND_WAIT_MS);
    const kept = blends.get(place);
    return fresh ?? (kept && Date.now() - kept.at < BLEND_KEEP_MS ? kept.blend : null);
  };
}

/**
 * The best match, with the National Blend mixed in (lib/us-mix) in the 48 states. Everything is asked for at once, and
 * the page shows what is there once: a Blend that's late never changes a forecast somebody is reading. It is still
 * waited for behind the page, for the next refresh; on a slow phone it would otherwise never arrive.
 */
export async function fetchMixed(lat: number, lon: number, signal: AbortSignal | undefined, t: Translator): Promise<Forecast> {
  // Where the outline has to say it and isn't here yet, the Blend is asked for all the same: nothing waits for it.
  if (in48(lat, lon) === false) return nearCanada(lat, lon) ? fetchCanadaMixed(lat, lon, signal, t) : fetchSteady(lat, lon, signal, t);
  const mix = mixCode();
  const depth = valleyCode()
    .then(async (v) => {
      const around = v && (await v.heightAround(lat, lon));
      return (elevation: number) => v?.valleyDepth(elevation, around) ?? 0;
    })
    .catch(() => null);
  const steady = fetchSteady(lat, lon, signal, t);
  const height = steady.then((f) => f.elevation, () => null);
  const blendNow = askBlend(lat, lon, height, signal);
  const base = await steady;
  if (standsIn(base)) return base;
  // A place on the border that turned out to be Canada's: with what was asked for already.
  if (!(await knownIn48(lat, lon))) return nearCanada(lat, lon) ? withCanada(base, lat, lon, blendNow) : base;
  const blend = await blendNow();
  // There with any Blend: none is kept without it.
  const code = blend && (await mix);
  return code ? code.mixUs(base, blend, undefined, (await soon(depth, HEIGHT_WAIT_MS))?.(base.elevation) ?? 0) : base;
}

/** Roughly where Canada's temperatures may have the Blend in them; lib/canada-mix knows its map's edge. */
const nearCanada = (lat: number, lon: number) => lat > 41.6 && lat < 58 && lon > -141 && lon < -52;

async function withCanada(base: Forecast, lat: number, lon: number, blendNow: () => Promise<Blend | null>): Promise<Forecast> {
  const code = await canadaCode();
  const blend = code?.canadaMixed(lat, lon) ? await blendNow() : null;
  return code && blend ? code.mixCanada(base, blend, code.blendShare(lat, lon)) : base;
}

/** The best match in southern Canada, its temperatures with the National Blend in them, asked for and kept as in the US. */
async function fetchCanadaMixed(lat: number, lon: number, signal: AbortSignal | undefined, t: Translator): Promise<Forecast> {
  const steady = fetchSteady(lat, lon, signal, t);
  const height = steady.then((f) => f.elevation, () => null);
  // Which places have one, its code knows.
  const asked = canadaCode().then((code) => (code?.canadaMixed(lat, lon) ? askBlend(lat, lon, height, signal) : null));
  const base = await steady;
  const blendNow = await asked;
  return standsIn(base) || !blendNow ? base : withCanada(base, lat, lon, blendNow);
}

/** Our own forecast, or `other` when it fails or takes too long: whichever is there first then. */
export const fetchOwn = (lat: number, lon: number, signal: AbortSignal | undefined, other: (signal: AbortSignal) => Promise<Forecast>) =>
  firstAnswer<Forecast>([{ after: 0, run: (s) => askOwn(lat, lon, s) }, { after: OWN_WAIT_MS, run: other }], signal);

/** Few people pick a source of their own: what asks those comes then. */
const chosenCode = inTime(() => import("./forecast-chosen"));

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
  if (id === "auto") {
    const mixed = (s = signal) => fetchMixed(lat, lon, s, t);
    return ownServes(id, lat, lon) ? fetchOwn(lat, lon, signal, mixed) : mixed();
  }
  const code = await chosenCode();
  if (code) return code.loadChosen(lat, lon, id, googleKey, signal, t);
  const f = await fetchMixed(lat, lon, signal, t);
  return standsIn(f) ? f : { ...f, notice: t("Couldn't load the forecast source you chose right now, so this is Open-Meteo's best match.") };
}
