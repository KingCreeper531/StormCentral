/**
 * Asks for the three models of Europe's mix (lib/eu-mix) as seldom as possible. The request counts against the same free
 * allowance as the forecast itself (Open-Meteo: 600 calls a minute, 5,000 an hour, 10,000 a day for each connection), so
 * it's the first to go: a refusal of either stops it for a while, and there's a ceiling for a day. What was last heard
 * stands in meanwhile, so nothing on the page moves for that. The models themselves are new every six hours only.
 *
 * Runs in the Android background runner too: `store` is where it keeps things.
 */
import { HttpError, usedUp } from "./api/http-error";
import type { EuropeModels } from "./eu-mix";

export interface KeyValue {
  get: (key: string) => string | null;
  set: (key: string, value: string) => void;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Not asked again for a place before this. */
export const FRESH_MS = HOUR;
/** Good enough to stand in when nothing newer comes: two runs of the models. */
export const KEEP_MS = 12 * HOUR;
/** Requests a day from this device at most: at three calls each that is 6 % of a day's allowance. */
export const MOST_A_DAY = 200;
const PLACES = 8;
const KEY = "europe-models";

interface Kept {
  /** [place, when it was heard (ms), models], the newest last. */
  places: [string, number, EuropeModels][];
  /** Not asked before this (ms). */
  until: number;
  /** The UTC day `count` is for. */
  day: number;
  count: number;
}

function read(store: KeyValue): Kept {
  try {
    const k = JSON.parse(store.get(KEY) ?? "null") as Kept | null;
    if (k && Array.isArray(k.places)) return k;
  } catch {
    // Damaged or blocked: start again.
  }
  return { places: [], until: 0, day: 0, count: 0 };
}

const write = (store: KeyValue, k: Kept) => {
  try {
    store.set(KEY, JSON.stringify(k));
  } catch {
    // Storage full or blocked: it's asked for more often then, up to what a page asks for anyway.
  }
};

/** After a refusal by Open-Meteo, of this request or the forecast's own: quiet until its count starts again. */
export function pauseEurope(store: KeyValue, err: unknown, now = Date.now()): void {
  if (!(err instanceof HttpError) || err.status !== 429) return;
  const until = usedUp(err) && /daily/i.test(err.message) ? (Math.floor(now / DAY) + 1) * DAY : now + HOUR;
  const k = read(store);
  if (until > k.until) write(store, { ...k, until });
}

const placeOf = (lat: number, lon: number) => `${lat.toFixed(2)},${lon.toFixed(2)}`;

/** What is there without asking: the last answer for a place, if it can still stand in. */
export function keptEurope(store: KeyValue, lat: number, lon: number, now = Date.now()): { at: number; models: EuropeModels } | null {
  const p = read(store).places.find(([id]) => id === placeOf(lat, lon));
  return p && now - p[1] < KEEP_MS && now >= p[1] - HOUR ? { at: p[1], models: p[2] } : null;
}

/** The models for a place: asked for when the last answer is over an hour old and nothing speaks against it. Null when there are none. */
export async function europeModels(store: KeyValue, lat: number, lon: number, ask: () => Promise<EuropeModels | null>, now = Date.now()): Promise<EuropeModels | null> {
  const kept = keptEurope(store, lat, lon, now);
  if (kept && now - kept.at < FRESH_MS) return kept.models;
  const k = read(store);
  const day = Math.floor(now / DAY);
  const count = k.day === day ? k.count : 0;
  if (now < k.until || count >= MOST_A_DAY) return kept?.models ?? null;
  write(store, { ...k, day, count: count + 1 });
  try {
    const models = await ask();
    if (!models) return kept?.models ?? null;
    const id = placeOf(lat, lon);
    const then = read(store);
    write(store, { ...then, places: [...then.places.filter(([p]) => p !== id), [id, now, models] as [string, number, EuropeModels]].slice(-PLACES) });
    return models;
  } catch (err) {
    pauseEurope(store, err, now);
    return kept?.models ?? null;
  }
}
