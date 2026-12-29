/**
 * Answers asked for while the page was still loading (lib/opening-boot), handed over once each: whoever asks for the
 * same address first gets the one that's already on its way.
 */

export interface EarlyAnswer {
  answer: Promise<Response>;
  /** When it was asked for: performance.now(), and the device's clock. On some devices the first stands still while they sleep. */
  at: number;
  clock: number;
  /** Calls it off, also while its body is coming in. */
  stop: (why?: unknown) => void;
}

declare global {
  interface Window {
    /** By address, or null: to be asked for once the radar's code is in. */
    __early?: Record<string, EarlyAnswer | null>;
    /** Asks for those. */
    __earlyRest?: () => void;
  }
}

/** Hours of storm reports on the radar's map and in its lists. */
export const LSR_HOURS = 6;
/** Our list of a NOAA radar layer's scans over the last `minutes`. */
export const noaaTimesPath = (l: { workspace: string; layer: string }, minutes: number) => `/api/radar/noaa?workspace=${l.workspace}&layer=${l.layer}&minutes=${minutes}`;
/** Two of them the radar's list of reports and storms waits for. */
export const stormReportsPath = (hours: number, end: number | null = null) => `/api/storm-reports?hours=${hours}${end != null ? `&end=${new Date(end).toISOString()}` : ""}`;
export const STORM_CELLS_PATH = "/api/storm-cells";
/** A place's own warnings, to about 100 m (hooks/queries: qk.localAlerts). */
const r3 = (v: number) => Math.round(v * 1000) / 1000;
export const placeAlertsPath = (p: { lat: number; lon: number }) => `/api/alerts?lat=${r3(p.lat)}&lon=${r3(p.lon)}`;

/** The weather service's own list, and what it has for a point: that's where a browser asks (feeds/browser). */
export const NWS = "https://api.weather.gov/alerts/active";
export const pointAlertsUrl = (point: string) => `${NWS}?status=actual&message_type=alert,update&point=${point}`;

/** Whether an address was asked for with the page and nobody has taken the answer yet. */
export const askedEarly = (url: string): boolean => typeof window !== "undefined" && !!window.__early?.[url];

const onRest = new Set<() => void>();
/** The radar's code is in: what the head script has kept back so that it wouldn't hold that up is asked for now. */
export function askRest() {
  window.__earlyRest?.();
  delete window.__earlyRest;
  for (const f of onRest) f();
  onRest.clear();
}
/** Calls `f` once that has been asked for; what's returned calls it off. */
export function whenRestAsked(f: () => void): () => void {
  onRest.add(f);
  return () => void onRest.delete(f);
}

/** Older than this it's asked for anew: a radar or a warnings list is only worth it fresh. */
const FRESH_MS = 20_000;

/** "Not a question I can answer" (the NWS about a place abroad) and "there's no such thing": they stay the answer. */
const FINAL: readonly number[] = [400, 404];

/** When the answers handed over were asked for (performance.now()). */
const asked = new WeakMap<Response, number>();
/** How long ago an early answer was asked for: what its `Date` says about the clock is said of then. */
export const askedAgo = (res: Response): number => performance.now() - (asked.get(res) ?? performance.now());

/** By either clock: also one that was asked for before the device slept. */
const isOld = (early: EarlyAnswer) => performance.now() - early.at > FRESH_MS || Date.now() - early.clock > FRESH_MS;

/**
 * The words of an early answer that nobody has taken yet, which stays there for whoever takes it. Null when there's none,
 * it's an old one, it failed, or whoever took it meanwhile called it off, also half way through.
 */
export async function peekEarly(url: string): Promise<string | null> {
  const early = typeof window === "undefined" ? undefined : window.__early?.[url];
  if (!early || isOld(early)) return null;
  return early.answer.then((r) => (r.ok && !r.bodyUsed ? r.clone().text() : null)).catch(() => null);
}

/** The early answer for an address, or null. One that failed is null too, and one whose turn hasn't come: then it's simply asked for. */
export async function takeEarly(url: string, signal?: AbortSignal | null): Promise<Response | null> {
  const early = typeof window === "undefined" ? undefined : window.__early?.[url];
  if (early === undefined) return null;
  delete window.__early![url];
  if (!early || isOld(early)) return null;
  const answer = early.answer.then(
    (r) => (r.ok || FINAL.includes(r.status) ? (asked.set(r, early.at), r) : null),
    () => null,
  );
  if (!signal) return answer;
  signal.throwIfAborted();
  // The question itself: a body that stops half way would never end, and everybody who asks for the same later waits for it.
  signal.addEventListener("abort", () => early.stop(signal.reason), { once: true });
  const res = await answer;
  signal.throwIfAborted();
  return res;
}

/**
 * On a slow line the map of all warnings and advisories, a megabyte, waits for the code of the radar's map, as it did
 * when that was a part of the page's own: with both on the line at once the map came last, and the rain stood still
 * until then. The place's own warnings and the country's storm warnings come another way, and never wait.
 */
let turn: Promise<unknown> = Promise.resolve();
/** They wait this long at most. */
const MOST_MS = 8_000;

/** `code` settles once the map's code is here, or can't be had. */
export function mapFirst(code: Promise<unknown>) {
  turn = Promise.race([code.catch(() => {}), new Promise((r) => setTimeout(r, MOST_MS))]);
}
export const afterMap = () => turn;

/** Longer than a very slow line needs for it; a map that can't be had mustn't hold the rest back for good. */
const WITHOUT_MAP_MS = 60_000;
/** The map's land, names and marks have the line this long. */
const ITS_OWN_MS = 5_000;
let opened: Promise<unknown> = Promise.resolve();
/** The page opens with the radar: what nobody needs yet leaves the line to its map. `map` settles once that has started. */
export const opensWithMap = (map: Promise<unknown>) => void (opened = Promise.race([map.then(() => new Promise((r) => setTimeout(r, ITS_OWN_MS))), new Promise((r) => setTimeout(r, WITHOUT_MAP_MS))]));
/** Once that map is there and has what it asks for itself; at once on every other page. */
export const afterOpening = () => opened;
