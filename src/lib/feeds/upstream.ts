import { HttpError, retryOnce, withTimeout } from "../api/http";
import { takeEarly } from "../early";

/**
 * Upstream access for the weather feeds. The default transport is `fetch`
 * (the Next.js server). The Android build swaps in native HTTP, because
 * several government APIs don't send CORS headers. A request that fails fast
 * (a dropped connection, a busy server) is tried once more (retryOnce).
 */
export const USER_AGENT = process.env.NWS_USER_AGENT ?? "StormCentral/0.1 (github.com/KingCreeper531/StormCentral)";

export interface UpstreamRequest {
  headers: Record<string, string>;
  timeoutMs: number;
}

/** Resolves with the parsed JSON body; rejects with `HttpError` on a non-2xx status. */
export type UpstreamTransport = (url: string, req: UpstreamRequest) => Promise<unknown>;

const fetchTransport: UpstreamTransport = async (url, { headers, timeoutMs }) => {
  const signal = withTimeout(undefined, timeoutMs);
  const res =
    (await takeEarly(url, signal)) ??
    (await fetch(url, {
      cache: "no-store", // feeds manage caching themselves (see cache.ts)
      headers,
      signal,
    }));
  if (!res.ok) throw new HttpError(`Upstream ${res.status} for ${new URL(url).host}`, res.status, url);
  return res.json();
};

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

/** `mayPass`: which failures are worth a second try (retryOnce's own rule by default). */
export function upstreamJson<T>(url: string, { headers, timeoutMs = 12_000, mayPass }: { headers?: Record<string, string>; timeoutMs?: number; mayPass?: (err: unknown) => boolean } = {}) {
  const req = {
    // Browsers won't let scripts set User-Agent (and it would force a CORS preflight).
    headers: { ...(typeof window === "undefined" && { "User-Agent": USER_AGENT }), Accept: "application/json", ...headers },
    timeoutMs,
  };
  return retryOnce(() => transport(url, req), undefined, mayPass) as Promise<T>;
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
  return retryOnce(async () => {
    const res = await fetch(url, {
      cache: "no-store",
      headers: typeof window === "undefined" ? { "User-Agent": USER_AGENT } : {},
      signal: withTimeout(undefined, timeoutMs),
    });
    if (!res.ok) throw new HttpError(`Upstream ${res.status} for ${new URL(url).host}`, res.status, url);
    return res.text();
  });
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
