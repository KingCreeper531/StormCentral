import { HttpError, isTransient, retryOnce, withTimeout } from "../api/http";
import { compareClock } from "./true-time";
import { noteAnswer } from "./weather-service";

/**
 * Upstream access for the weather feeds. The default transport is `fetch`
 * (the Next.js server). The Android build swaps in native HTTP, because
 * several government APIs don't send CORS headers. A request that fails fast
 * (a dropped connection, a busy server) is tried once more (retryOnce).
 */
export const USER_AGENT = process.env.NWS_USER_AGENT ?? "StormCentral (github.com/KingCreeper531/StormCentral)";

export interface UpstreamRequest {
  headers: Record<string, string>;
  timeoutMs: number;
}

/** Resolves with the parsed JSON body; rejects with `HttpError` on a non-2xx status. */
export type UpstreamTransport = (url: string, req: UpstreamRequest) => Promise<unknown>;

const fetchTransport: UpstreamTransport = async (url, { headers, timeoutMs }) => {
  const sentAt = Date.now();
  const { host } = new URL(url);
  const res = await fetch(url, {
    cache: "no-store", // feeds manage caching themselves (see cache.ts)
    headers,
    signal: withTimeout(undefined, timeoutMs),
  }).catch((err: unknown) => {
    noteAnswer(host, null);
    throw err;
  });
  noteAnswer(host, res.status);
  if (typeof window === "undefined") compareClock(host, res.headers, sentAt);
  if (!res.ok) throw new HttpError(`Upstream ${res.status} for ${new URL(url).host}`, res.status, url);
  return res.json();
};

/**
 * How many requests our server has open to one service at a time, in three lines:
 *  - what everybody shares (the national warnings, the storm cells): first, and some turns are only for it;
 *  - one place's own (its warnings, its forecaster's notes). When the National Weather Service doesn't answer browsers,
 *    thousands of them ask our server for theirs instead. Nobody is to be without them, so there are many turns, and
 *    fewer only for a while after the service itself said it's too much;
 *  - what a visitor picks (`picked`: one alert, an old text, the past): a few turns, when nobody else is waiting.
 * Who can't have a turn in time is told so. (Each copy of this module counts for itself; Next.js's routes have their own.)
 */
export const SLOTS = 200;
export const PLACE_SLOTS = 190;
export const PICKED_SLOTS = 8;
/** After the service refused one (429 or 403), in all and for places. */
export const FEWER_SLOTS = 30;
export const FEWER_PLACE_SLOTS = 24;
export const FEWER_FOR_MS = 60_000;
/** With a second or two for the answer, that's within the 15 seconds a browser waits. */
export const MAX_WAIT_MS = 10_000;
const LINES = ["shared", "place", "picked"] as const;
type Line = (typeof LINES)[number];
export const MAX_WAITING: Record<Line, number> = { shared: 100, place: 2_000, picked: 100 };
/** Asked for one place, address or map section, not for everybody. */
const FOR_ONE_PLACE = /[?&](point|bbox|bbox\.xmin|geometry|lat|latitude|address|params)=|\/points\//i;

/** No turn to be had. Having waited, it isn't worth waiting all over again. */
class NoTurn extends HttpError {}

interface Turns {
  open: Record<Line, number>;
  waiting: Record<Line, (() => void)[]>;
  /** Few turns until then: the service refused one. */
  fewerUntil: number;
}
const turns = new Map<string, Turns>();

/** Whether the next one of this line may start. */
function free(t: Turns, line: Line): boolean {
  const few = Date.now() < t.fewerUntil;
  const { shared, place, picked } = t.open;
  if (line === "picked") return picked < PICKED_SLOTS && shared + place + picked < (few ? FEWER_PLACE_SLOTS : PLACE_SLOTS);
  if (line === "place") return place + shared < (few ? FEWER_PLACE_SLOTS : PLACE_SLOTS);
  return shared + place < (few ? FEWER_SLOTS : SLOTS);
}

export async function inTurn<T>(url: string, run: () => Promise<T>, picked = false): Promise<T> {
  if (typeof window !== "undefined") return run();
  const { host } = new URL(url);
  let t = turns.get(host);
  if (!t) turns.set(host, (t = { open: { shared: 0, place: 0, picked: 0 }, waiting: { shared: [], place: [], picked: [] }, fewerUntil: 0 }));
  const { open, waiting } = t;
  const line: Line = picked ? "picked" : FOR_ONE_PLACE.test(url) ? "place" : "shared";
  const queue = waiting[line];
  if (queue.length || !free(t, line)) {
    const busy = () => new NoTurn(`Too many requests to ${host} at the moment`, 503, url);
    if (queue.length >= MAX_WAITING[line]) throw busy();
    // Whoever hands over the turn has counted it already.
    await new Promise<void>((resolve, reject) => {
      const go = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        queue.splice(queue.indexOf(go), 1);
        reject(busy());
      }, MAX_WAIT_MS);
      queue.push(go);
    });
  } else open[line]++;
  try {
    return await run();
  } catch (err) {
    if (err instanceof HttpError && (err.status === 429 || err.status === 403)) t.fewerUntil = Date.now() + FEWER_FOR_MS;
    throw err;
  } finally {
    open[line]--;
    for (const l of LINES)
      while (waiting[l].length && free(t, l)) {
        open[l]++;
        waiting[l].shift()!();
      }
    if (LINES.every((l) => !open[l] && !waiting[l].length) && Date.now() >= t.fewerUntil) turns.delete(host);
  }
}

/** Whether questions about places are getting few turns from this service or none for now, and how many wait for one. */
export function crowded(host: string): { few: boolean; waiting: number } {
  const t = turns.get(host);
  return { few: !!t && Date.now() < t.fewerUntil, waiting: t?.waiting.place.length ?? 0 };
}

/** Asks the weather service the time (any answer has it), so the server starts with the right one. */
export async function askTheTime(): Promise<void> {
  const sentAt = Date.now();
  const res = await fetch("https://api.weather.gov/", { method: "HEAD", cache: "no-store", headers: { "User-Agent": USER_AGENT }, signal: withTimeout(undefined, 5_000) });
  compareClock("api.weather.gov", res.headers, sentAt);
}

let transport: UpstreamTransport = fetchTransport;

export function setUpstreamTransport(next: UpstreamTransport) {
  transport = next;
}

/**
 * The features of a GeoJSON or ArcGIS answer. ArcGIS reports a failed query as
 * an `error` in a 200 answer; read as an empty list, that would say there are
 * no warnings.
 */
export function featuresOf<F>(answer: { features?: F[] }): F[] {
  const error = (answer as { error?: { message?: string } } | null)?.error;
  if (error || !Array.isArray(answer?.features)) throw new HttpError(`Upstream: ${error?.message ?? "no features in the answer"}`, 502);
  return answer.features;
}

const worthAnother = (mayPass = isTransient) => (err: unknown) => !(err instanceof NoTurn) && mayPass(err);

/** `mayPass`: which failures are worth a second try (retryOnce's own rule by default). `picked`: only somebody's own pick (inTurn). */
export function upstreamJson<T>(url: string, { headers, timeoutMs = 12_000, mayPass, picked }: { headers?: Record<string, string>; timeoutMs?: number; mayPass?: (err: unknown) => boolean; picked?: boolean } = {}) {
  const req = {
    // Browsers won't let scripts set User-Agent (and it would force a CORS preflight).
    headers: { ...(typeof window === "undefined" && { "User-Agent": USER_AGENT }), Accept: "application/json", ...headers },
    timeoutMs,
  };
  return retryOnce(() => inTurn(url, () => transport(url, req), picked), undefined, worthAnother(mayPass)) as Promise<T>;
}

/** Resolves with the body as text; rejects with `HttpError` on a non-2xx status. */
export type UpstreamTextTransport = (url: string, req: UpstreamRequest) => Promise<string>;

/** The phone's native HTTP for text (set by the Android build), for hosts that send no CORS headers. */
let nativeText: UpstreamTextTransport | null = null;

export function setUpstreamTextTransport(next: UpstreamTextTransport) {
  nativeText = next;
}

/**
 * A text body (XML capabilities documents, NDBC's text files). Plain fetch on
 * every platform, except that `noCors` hosts (they send no CORS headers) go
 * through the phone's native HTTP in the Android app.
 */
export function upstreamText(url: string, { timeoutMs = 12_000, noCors = false, picked }: { timeoutMs?: number; noCors?: boolean; picked?: boolean } = {}): Promise<string> {
  const native = noCors ? nativeText : null;
  if (native) return retryOnce(() => native(url, { headers: { "User-Agent": USER_AGENT }, timeoutMs }));
  return retryOnce(() =>
    inTurn(url, async () => {
      const res = await fetch(url, {
        cache: "no-store",
        headers: typeof window === "undefined" ? { "User-Agent": USER_AGENT } : {},
        signal: withTimeout(undefined, timeoutMs),
      });
      if (!res.ok) throw new HttpError(`Upstream ${res.status} for ${new URL(url).host}`, res.status, url);
      return res.text();
    }, picked),
    undefined,
    worthAnother(),
  );
}

/** A text file, or null when it's still the one with this ETag: a file that is written anew now and then is only read when it was. */
export function upstreamIfNew(url: string, etag: string | null | undefined, { timeoutMs = 12_000 } = {}): Promise<{ text: string; etag: string | null } | null> {
  return retryOnce(() =>
    inTurn(url, async () => {
      const headers = { ...(typeof window === "undefined" && { "User-Agent": USER_AGENT }), ...(etag && { "If-None-Match": etag }) };
      const res = await fetch(url, { cache: "no-store", headers, signal: withTimeout(undefined, timeoutMs) });
      if (res.status === 304 && etag) return null;
      if (!res.ok) throw new HttpError(`Upstream ${res.status} for ${new URL(url).host}`, res.status, url);
      return { text: await res.text(), etag: res.headers.get("etag") };
    }),
    undefined,
    worthAnother(),
  );
}

export function parseLatLon(sp: URLSearchParams): { lat: number; lon: number } | null {
  const rawLat = sp.get("lat")?.trim();
  const rawLon = sp.get("lon")?.trim();
  // Number(null) and Number("") are 0: a missing coordinate must not mean 0°.
  if (!rawLat || !rawLon) return null;
  const lat = Number(rawLat);
  const lon = Number(rawLon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

export const badParams = (message: string) => new HttpError(message, 400);
