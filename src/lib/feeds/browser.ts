import { HttpError } from "../api/http";
import { alertsFeed } from "./alerts";
import type { LatLon } from "../geo";
import { inTime } from "../in-time";
import type { HazardsResponse } from "./hazards";
import type { Feed } from "./types";

/**
 * Feeds the web app runs in the browser instead of on Vercel, the way the
 * Android app runs every feed on the phone. Every byte a Vercel Function sends
 * the CDN counts as Fast Origin Transfer, and these are the expensive ones:
 *
 * - /api/hazards: about 3 MB of polygons, refreshed every minute or two. Our own server keeps them ready for everybody
 *   and sends them in packs, once each (feeds/hazard-packs-client.ts). So they're asked for there first, and the
 *   browser goes to the sources only for what the server can't give: that takes it half a minute or more for the US
 *   map, and Canada's list alone is 800 kB each time.
 * - /api/alerts: one CDN entry per location, so nearly every poll ran the
 *   function and carried the full alert text through it.
 * - /api/forecaster-notes, /api/storm-history and /api/past-warnings: per location as well.
 *
 * Their sources send CORS headers (api.weather.gov, NOAA's map services, the
 * Iowa Environmental Mesonet, SPC, Open-Meteo), so the browser can read them
 * directly. The warnings for the place come first, so their code is here and the others' comes when they're asked for.
 * Anything that fails here falls back to the server route, so a
 * source that turns out not to allow it still works, at the old cost.
 */
const HAZARDS = "/api/hazards";
/** A feed whose code comes when it's asked for. Without it, or while its file hangs, the server is asked. */
function later(load: () => Promise<unknown>): () => Promise<Feed> {
  const code = inTime(load as () => Promise<Feed>);
  return async () => {
    const feed = await code();
    if (!feed) throw new Error("The feed's code isn't coming in");
    return feed;
  };
}
const BROWSER_FEEDS: ReadonlyMap<string, () => Feed | Promise<Feed>> = new Map<string, () => Feed | Promise<Feed>>([
  ["/api/alerts", () => alertsFeed as Feed],
  [HAZARDS, later(() => import("./hazards").then((m) => m.hazardsFeed))],
  ["/api/forecaster-notes", later(() => import("./forecaster-notes").then((m) => m.forecasterNotesFeed))],
  ["/api/storm-history", later(() => import("./storm-history").then((m) => m.stormHistoryFeed))],
  ["/api/past-warnings", later(() => import("./past-warnings").then((m) => m.pastWarningsFeed))],
]);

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

/** For the hazard map: where the page looks, and who wants what's there before the rest is in. */
export interface InHelpings<T> {
  near?: LatLon;
  part?: (data: T) => void;
}

/** Fetches from the server route; `begun` is called once its answer begins to arrive. */
type Server<T> = (url: string, begun?: () => void) => Promise<T>;

/**
 * Runs a browser feed. `server` fetches the same URL from the server route: the fallback when the browser can't
 * read a source (and, for the hazard map, for just the sources that failed here).
 */
export async function browserFeed<T>(url: string, server: Server<T>, signal?: AbortSignal, { near, part }: InHelpings<T> = {}): Promise<T> {
  const { pathname, searchParams } = new URL(url, "https://localhost");
  const path = pathname.replace(/\/$/, "");
  const feed = BROWSER_FEEDS.get(path);
  if (!feed) return server(url);
  const load = async () => untilAborted((await feed()).load(searchParams), signal) as Promise<T>;
  if (path === HAZARDS) {
    const whole = server as unknown as Server<HazardsResponse>;
    const here = load as () => Promise<unknown> as () => Promise<HazardsResponse>;
    const helpings = { near, part: part as InHelpings<HazardsResponse>["part"], signal };
    const source = searchParams.get("sources") ?? "";
    const packed: Server<HazardsResponse> = async (_, begun) => {
      // The list is asked for while the code that puts it together comes in (packsUrl in lib/hazard-packs.ts).
      const list = whole(`${HAZARDS}?sources=${source}&as=packs`, begun);
      list.catch(() => {}); // it's waited for there
      const code = await packsCode();
      if (!code) throw new Error("The code for the packs isn't coming in");
      return code.hazardsFromPacks(source, () => list, helpings);
    };
    if (source === "nws") return (await usMap(url, (u, begun) => packed(u, begun).catch((err) => (signal?.aborted ? Promise.reject(err) : whole(u, begun))), here, signal)) as T;
    if (!source.includes(",")) return (await otherMap(here, () => packed(url).catch((err) => (signal?.aborted ? Promise.reject(err) : whole(url))), whole, signal)) as T;
  }
  let data: T;
  try {
    data = await load();
  } catch (err) {
    if (signal?.aborted) throw err;
    // A bad request is just as bad on the server; anything else (CORS, a network error) gets one more try there.
    if (err instanceof HttpError && err.status === 400) throw err;
    return server(url);
  }
  if (path === HAZARDS) return (await withServerSources(data as HazardsResponse, server as unknown as Server<HazardsResponse>)) as T;
  return data;
}

/**
 * How long the server gets to begin its answer (3 seconds at most when it works) before the browser starts loading the US
 * map from the NWS as well. Once the answer is on its way it's waited for: on a slow phone, that can take a while.
 */
const BEGIN_MS = 5_000;
/** After a silence that long, this is how long the browser goes without waiting for the server first. */
const SILENT_MS = 2 * 60_000;
/** A request without any answer for this long is given up on: the next poll sends a new one. */
const GIVE_UP_MS = 20_000;

let silentUntil = 0;
/** The server's last answer didn't know what's out. */
let unsure = false;
/** The latest request to the server. A slow one outlives the poll that sent it, and the next poll waits for it too. */
let asked: { at: number; began: boolean; begun: Promise<void>; answer: Promise<HazardsResponse | null>; done: boolean; signal?: AbortSignal } | undefined;

const knowsWhatsOut = (data: HazardsResponse) => !data.failed.length || !!data.missing;

/** The server's copy of the US map, or null when it has none to give. */
function askServer(url: string, server: Server<HazardsResponse>, signal?: AbortSignal) {
  if (asked && !asked.done && !asked.signal?.aborted && (asked.began || Date.now() - asked.at < GIVE_UP_MS)) return asked;
  let begin = () => {};
  const begun = new Promise<void>((r) => (begin = r));
  const ask: NonNullable<typeof asked> = { at: Date.now(), began: false, begun, answer: Promise.resolve(null), done: false, signal };
  ask.answer = server(url, () => {
    ask.began = true;
    silentUntil = 0;
    begin();
  })
    .then((data) => {
      // Just started, it doesn't know what's out for a moment. Loading everything here as well would only slow it down.
      const use = knowsWhatsOut(data) || !unsure;
      unsure = !knowsWhatsOut(data);
      return use ? data : null;
    })
    .catch(() => null)
    .finally(() => (ask.done = true));
  return (asked = ask);
}

/** Whether the server begins to answer, or is done, within `ms`. */
async function begins(ask: NonNullable<typeof asked>, ms: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((r) => (timer = setTimeout(() => r(false), ms)));
  const began = await Promise.race([ask.begun.then(() => true), ask.answer.then(() => true), late]);
  clearTimeout(timer);
  return began;
}

/**
 * The US map: the server's copy, or loaded from the NWS here when the server can't be reached, doesn't know what's out,
 * or says nothing for a while. In that last case, whichever comes first.
 */
async function usMap(url: string, server: Server<HazardsResponse>, load: () => Promise<HazardsResponse>, signal?: AbortSignal): Promise<HazardsResponse> {
  const ask = askServer(url, server, signal);
  const patience = Date.now() < silentUntil ? 0 : BEGIN_MS;
  const began = await begins(ask, patience);
  if (!began && patience) silentUntil = Date.now() + SILENT_MS;
  const held = began ? await ask.answer : null;
  if (held) return held;
  signal?.throwIfAborted(); // nobody waits for it anymore: don't start loading it here
  const here = load();
  if (began) return here;
  const late = ask.answer.then((l) => l ?? here);
  // When it can't be loaded here (its code hangs too), what's still to come from the server is all there is.
  const first = await Promise.race([here.catch(() => late), late]);
  // It isn't known here what's out either: then the server gets its 5 seconds after all.
  return knowsWhatsOut(first) || !(await begins(ask, BEGIN_MS - patience)) ? first : ((await ask.answer) ?? first);
}

/** The code for the packs gets this long to come in: then the whole map is asked for, and each later look asks for that at once until the code is there. */
const packsCode = inTime(() => import("./hazard-packs-client"), 10_000);

/** Another source's part of the map: from our server, or from the source itself when the server hasn't got it. */
async function otherMap(load: () => Promise<HazardsResponse>, packed: () => Promise<HazardsResponse>, whole: Server<HazardsResponse>, signal?: AbortSignal): Promise<HazardsResponse> {
  const held = await packed().catch(() => null);
  if (held && !held.failed.length) return held;
  signal?.throwIfAborted();
  const here = await load().catch((err) => {
    if (!held || signal?.aborted) throw err;
    return held;
  });
  if (!here.failed.length) return here;
  return held ?? withServerSources(here, whole);
}

/** The hazard map's sources that failed in the browser (other countries' services may not allow it), from the server. */
async function withServerSources(data: HazardsResponse, server: Server<HazardsResponse>): Promise<HazardsResponse> {
  if (!data.failed.length) return data;
  try {
    const rest = await server(`/api/hazards?sources=${data.failed.join(",")}`);
    return { ...data, alerts: [...data.alerts, ...rest.alerts].sort((a, b) => b.rank - a.rank), failed: rest.failed };
  } catch {
    return data;
  }
}
