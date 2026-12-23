import { HttpError } from "../api/http";
import { alertsFeed } from "./alerts";
import { forecasterNotesFeed } from "./forecaster-notes";
import { hazardsFeed, type HazardsResponse } from "./hazards";
import { stormHistoryFeed } from "./storm-history";
import type { Feed } from "./types";

/**
 * Feeds the web app runs in the browser instead of on Vercel, the way the
 * Android app runs every feed on the phone. Every byte a Vercel Function sends
 * the CDN counts as Fast Origin Transfer (10 GB a month on Hobby), and these
 * are the expensive ones:
 *
 * - /api/hazards: about 2 MB of polygons, refreshed every couple of minutes. Except the US map: the server keeps that
 *   one ready for everybody (feeds/held-shapes.ts), while putting it together takes a browser half a minute or more.
 *   So it's asked for there first, and the browser does it only when the server can't.
 * - /api/alerts: one CDN entry per location, so nearly every poll ran the
 *   function and carried the full alert text through it.
 * - /api/forecaster-notes and /api/storm-history: per location as well.
 *
 * Their sources send CORS headers (api.weather.gov, NOAA's map services, the
 * Iowa Environmental Mesonet, SPC, Open-Meteo), so the browser can read them
 * directly. Anything that fails here falls back to the server route, so a
 * source that turns out not to allow it still works, at the old cost.
 */
const BROWSER_FEEDS: ReadonlyMap<string, Feed> = new Map([alertsFeed, hazardsFeed, forecasterNotesFeed, stormHistoryFeed].map((f) => [f.path, f as Feed]));

/** The paths of the feeds the browser runs itself (api/http.ts matches them with BROWSER_FEED before loading this module). */
export const BROWSER_FEED_PATHS = [...BROWSER_FEEDS.keys()];

/** Waits for `p`, but stops waiting (not the shared work) when `signal` aborts. */
function untilAborted<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return p;
  signal.throwIfAborted();
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    p.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

/**
 * Runs a browser feed. `server` fetches the same URL from the server route: the fallback when the browser can't
 * read a source (and, for the hazard map, for just the sources that failed here).
 */
export async function browserFeed<T>(url: string, server: (url: string) => Promise<T>, signal?: AbortSignal): Promise<T> {
  const { pathname, searchParams } = new URL(url, "https://localhost");
  const feed = BROWSER_FEEDS.get(pathname.replace(/\/$/, ""));
  if (!feed) return server(url);
  if (feed === hazardsFeed && searchParams.get("sources") === "nws") {
    const held = await usMapFromServer(url, server as unknown as (url: string) => Promise<HazardsResponse>);
    if (held) return held as T;
    signal?.throwIfAborted(); // nobody waits for it anymore: don't start loading it here
    return (await untilAborted(feed.load(searchParams), signal)) as T;
  }
  let data: T;
  try {
    data = (await untilAborted(feed.load(searchParams), signal)) as T;
  } catch (err) {
    if (signal?.aborted) throw err;
    // A bad request is just as bad on the server; anything else (CORS, a network error) gets one more try there.
    if (err instanceof HttpError && err.status === 400) throw err;
    return server(url);
  }
  if (feed === hazardsFeed) return (await withServerSources(data as HazardsResponse, server as unknown as (url: string) => Promise<HazardsResponse>)) as T;
  return data;
}

/** How long the server gets to send its copy of the US map before the browser loads it from the NWS. */
const SERVER_MS = 20_000;

/** The server's copy of the US map, or null when it has none (it can't be reached, or doesn't know what's out). */
function usMapFromServer(url: string, server: (url: string) => Promise<HazardsResponse>): Promise<HazardsResponse | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), SERVER_MS);
    server(url)
      .then((data) => resolve(!data.failed.length || data.missing ? data : null))
      .catch(() => resolve(null))
      .finally(() => clearTimeout(timer));
  });
}

/** The hazard map's sources that failed in the browser (other countries' services may not allow it), from the server. */
async function withServerSources(data: HazardsResponse, server: (url: string) => Promise<HazardsResponse>): Promise<HazardsResponse> {
  if (!data.failed.length) return data;
  try {
    const rest = await server(`/api/hazards?sources=${data.failed.join(",")}`);
    return { ...data, alerts: [...data.alerts, ...rest.alerts].sort((a, b) => b.rank - a.rank), failed: rest.failed };
  } catch {
    return data;
  }
}
