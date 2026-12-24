import { HttpError, isTransient, retryOnce, withTimeout } from "../api/http";
import { compareClock, ownTime } from "./true-time";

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

const WEATHER_SERVICE = /^https:\/\/api\.weather\.gov\//;

const fetchTransport: UpstreamTransport = async (url, { headers, timeoutMs }) => {
  const sentAt = ownTime();
  const res = await fetch(url, {
    cache: "no-store", // feeds manage caching themselves (see cache.ts)
    headers,
    signal: withTimeout(undefined, timeoutMs),
  });
  if (typeof window === "undefined" && WEATHER_SERVICE.test(url)) compareClock(res.headers, sentAt);
  if (!res.ok) throw new HttpError(`Upstream ${res.status} for ${new URL(url).host}`, res.status, url);
  return res.json();
};

/**
 * How many requests our server has open to one service at a time. When the National Weather Service doesn't answer
 * browsers, thousands of them ask our server for their own place instead, and passing all of that on would get the
 * server refused, with the warnings it loads for everybody. So the last SLOTS - PLACE_SLOTS are for what everybody
 * shares, which also goes first; and a place waits its turn for as long as a browser does (one asked for lately has its last answer meanwhile, cache.ts).
 */
export const SLOTS = 30;
export const PLACE_SLOTS = 24;
export const MAX_WAITING = 1_500;
/** Just short of what a browser waits for its place's warnings (15 seconds). */
export const MAX_WAIT_MS = 13_000;
/** Asked for one place, address or map section, not for everybody. */
const FOR_ONE_PLACE = /[?&](point|bbox|bbox\.xmin|geometry|lat|latitude|address|params)=|\/points\//i;

/** No turn to be had. Having waited, it isn't worth waiting all over again. */
class NoTurn extends HttpError {}

interface Turns {
  open: number;
  shared: (() => void)[];
  places: (() => void)[];
}
const turns = new Map<string, Turns>();

export async function inTurn<T>(url: string, run: () => Promise<T>): Promise<T> {
  if (typeof window !== "undefined") return run();
  const { host } = new URL(url);
  let t = turns.get(host);
  if (!t) turns.set(host, (t = { open: 0, shared: [], places: [] }));
  const { shared, places } = t;
  const place = FOR_ONE_PLACE.test(url);
  if (t.open >= (place ? PLACE_SLOTS : SLOTS)) {
    const busy = () => new NoTurn(`Too many requests to ${host} at the moment`, 503, url);
    if (place && places.length >= MAX_WAITING) throw busy();
    // Whoever hands over the turn has counted it already.
    await new Promise<void>((resolve, reject) => {
      const queue = place ? places : shared;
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
  } else t.open++;
  try {
    return await run();
  } finally {
    t.open--;
    const next = shared.shift() ?? (t.open < PLACE_SLOTS ? places.shift() : undefined);
    if (next) {
      t.open++;
      next();
    } else if (!t.open) turns.delete(host);
  }
}

/** Asks the weather service the time (any answer has it), so the server starts with the right one. */
export async function askTheTime(): Promise<void> {
  const sentAt = ownTime();
  const res = await fetch("https://api.weather.gov/", { method: "HEAD", cache: "no-store", headers: { "User-Agent": USER_AGENT }, signal: withTimeout(undefined, 5_000) });
  compareClock(res.headers, sentAt);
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

/** `mayPass`: which failures are worth a second try (retryOnce's own rule by default). */
export function upstreamJson<T>(url: string, { headers, timeoutMs = 12_000, mayPass }: { headers?: Record<string, string>; timeoutMs?: number; mayPass?: (err: unknown) => boolean } = {}) {
  const req = {
    // Browsers won't let scripts set User-Agent (and it would force a CORS preflight).
    headers: { ...(typeof window === "undefined" && { "User-Agent": USER_AGENT }), Accept: "application/json", ...headers },
    timeoutMs,
  };
  return retryOnce(() => inTurn(url, () => transport(url, req)), undefined, worthAnother(mayPass)) as Promise<T>;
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
export function upstreamText(url: string, { timeoutMs = 12_000, noCors = false }: { timeoutMs?: number; noCors?: boolean } = {}): Promise<string> {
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
