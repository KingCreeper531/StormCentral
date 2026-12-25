import { hearServer, moment } from "../device-clock";
import type { InHelpings } from "../feeds/browser";
import { askedAgo, takeEarly } from "../early";
import { eitherWayWith } from "./either-way";
import { HttpError, isTransient, usedUp } from "./http-error";

export { HttpError, isTransient };

/** A request that ran out its time (or was cancelled), as opposed to one that failed fast. */
export const isTimeout = (err: unknown) => err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");

/**
 * Why something couldn't be loaded, in words for the person reading it (English; the caller translates). What browsers and
 * other services say ("Failed to fetch", "Upstream 503 for services.swpc.noaa.gov") helps nobody; a sentence of our own stays.
 */
export function whyFailed(err: unknown): string {
  if (isTimeout(err)) return "It took too long to answer. Try again in a moment.";
  if (err instanceof TypeError) return "Check your connection and try again."; // what fetch() throws without one
  if (err instanceof HttpError) {
    if (usedUp(err)) return "Too many requests from this connection for now. Try again later.";
    // Open-Meteo's limit for a minute, in its own words.
    if (/API request limit/i.test(err.message)) return "Too many requests from this connection. Try again in a minute.";
    if (/^[A-Z].*\.$/.test(err.message) && !/^Upstream\b/.test(err.message)) return err.message;
  }
  return "The service isn't answering right now. Try again in a few minutes.";
}

/**
 * Runs `run`, and once more after `delayMs` if it failed fast for a reason
 * that may pass (a dropped connection, a 5xx or 429; `mayPass` can be
 * stricter). A timeout isn't tried again: the caller already waited its whole
 * budget, and clients retry later.
 */
export async function retryOnce<T>(run: () => Promise<T>, delayMs = 750, mayPass: (err: unknown) => boolean = isTransient): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (isTimeout(err) || !mayPass(err)) throw err;
    await new Promise((r) => setTimeout(r, delayMs));
    return run();
  }
}

/** Wait before retry `n` (0-based): 1, 2, 4, 8 … seconds up to 30, with jitter so many tabs don't retry in step. */
export const retryDelay = (n: number) => Math.min(30_000, 1_000 * 2 ** n) * (0.75 + Math.random() * 0.5);

export interface GetJsonOptions<T = unknown> extends RequestInit {
  timeoutMs?: number;
  /** For the hazard map in a browser: see feeds/browser.ts. */
  helpings?: InHelpings<T>;
}

/** Combine a caller's abort signal with a timeout (falls back gracefully on older engines). */
export function withTimeout(signal: AbortSignal | null | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!signal) return timeout;
  if (typeof AbortSignal.any === "function") return AbortSignal.any([signal, timeout]);
  return signal;
}

/** fetch → JSON with timeout, abort propagation and typed errors. */
export async function getJson<T>(url: string, { timeoutMs = 15_000, signal, helpings, ...init }: GetJsonOptions<T> = {}): Promise<T> {
  // The Android app is a static bundle with no server: its /api routes run in-process.
  // (Inline env check so web builds drop this branch and the lazy chunk entirely.)
  if (process.env.NEXT_PUBLIC_BUILD_TARGET === "mobile" && url.startsWith("/api/")) {
    const { localApi } = await import("../native/local-api");
    return localApi<T>(url, withTimeout(signal, timeoutMs));
  }
  // On the web, a few heavy or per-location feeds run in the browser (see feeds/browser.ts), with the server as fallback.
  if (process.env.NEXT_PUBLIC_BUILD_TARGET !== "mobile" && typeof window !== "undefined" && BROWSER_FEED.test(url)) {
    return eitherWay<T>(
      /^\/api\/alerts/.test(url),
      ({ browserFeed }) => browserFeed<T>(url, (u, begun) => fetchJson<T>(u, init, withTimeout(signal, timeoutMs), begun), withTimeout(signal, timeoutMs), helpings),
      () => fetchJson<T>(url, init, withTimeout(signal, timeoutMs)),
    );
  }
  return fetchJson<T>(url, init, withTimeout(signal, timeoutMs));
}

const eitherWay = eitherWayWith(() => import("../feeds/browser"));

/** Gets the code of those feeds before the first of them is asked for. The promise never fails. */
export async function warmBrowserFeeds(): Promise<void> {
  if (process.env.NEXT_PUBLIC_BUILD_TARGET !== "mobile") await import("../feeds/browser").catch(() => {}); // getJson() asks again
}

/** The /api feeds the web app runs in the browser (feeds/browser.ts lists the same ones). */
export const BROWSER_FEED = /^\/api\/(alerts|hazards|forecaster-notes|storm-history|past-warnings)\/?(\?|$)/;

/**
 * "Now" is for the browser's own question to the weather service. Our server doesn't look at it (feeds/alerts.ts), and with
 * it the national warnings would miss the way that Caddy keeps free for them (vps/setup.sh: @national).
 */
const asOurs = (url: string) => (url.startsWith("/api/alerts?") ? url.replace(/&now=1$/, "") : url);

/** `begun` is called once the answer begins to arrive. */
async function fetchJson<T>(asked: string, init: RequestInit, signal: AbortSignal, begun?: () => void): Promise<T> {
  const url = asOurs(asked);
  const early = await takeEarly(url, signal);
  const sentAt = moment(early ? askedAgo(early) : 0);
  const res = early ?? (await fetch(url, { ...init, signal }));
  if (typeof window !== "undefined" && url.startsWith("/")) hearServer(res, sentAt);
  begun?.();
  if (!res.ok) {
    let detail = "";
    try {
      const body = (await res.json()) as { reason?: string; error?: string; detail?: string };
      detail = body.reason ?? body.error ?? body.detail ?? "";
    } catch {
      /* non-JSON error body */
    }
    throw new HttpError(detail || `${res.status} ${res.statusText}`, res.status, url);
  }
  return (await res.json()) as T;
}

export { qs } from "./qs";
