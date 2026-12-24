/**
 * Answers asked for while the page was still loading (lib/opening-boot), handed over once each: whoever asks for the
 * same address first gets the one that's already on its way.
 */

declare global {
  interface Window {
    /** By address: the answer, and when it was asked for (performance.now()). Null: to be asked for once the page has loaded. */
    __early?: Record<string, { answer: Promise<Response>; at: number } | null>;
  }
}

/** Two of them the radar's list of reports and storms waits for. */
export const stormReportsPath = (hours: number, end: number | null = null) => `/api/storm-reports?hours=${hours}${end != null ? `&end=${new Date(end).toISOString()}` : ""}`;
export const STORM_CELLS_PATH = "/api/storm-cells";
/** A place's own warnings, to about 100 m (hooks/queries: qk.localAlerts). */
const r3 = (v: number) => Math.round(v * 1000) / 1000;
export const placeAlertsPath = (p: { lat: number; lon: number }) => `/api/alerts?lat=${r3(p.lat)}&lon=${r3(p.lon)}`;

/** Whether an address was asked for with the page and nobody has taken the answer yet. */
export const askedEarly = (url: string): boolean => typeof window !== "undefined" && !!window.__early?.[url];

/** Older than this it's asked for anew: a radar or a warnings list is only worth it fresh. */
const FRESH_MS = 20_000;

/** "Not a question I can answer" (the NWS about a place abroad) and "there's no such thing": they stay the answer. */
const FINAL: readonly number[] = [400, 404];

/** The early answer for an address, or null. One that failed is null too, and one whose turn hasn't come: then it's simply asked for. */
export async function takeEarly(url: string, signal?: AbortSignal | null): Promise<Response | null> {
  const early = typeof window === "undefined" ? undefined : window.__early?.[url];
  if (early === undefined) return null;
  delete window.__early![url];
  if (!early || performance.now() - early.at > FRESH_MS) return null;
  const answer = early.answer.then(
    (r) => (r.ok || FINAL.includes(r.status) ? r : null),
    () => null,
  );
  if (!signal) return answer;
  signal.throwIfAborted();
  return new Promise((ok, no) => {
    const stop = () => no(signal.reason);
    signal.addEventListener("abort", stop, { once: true });
    void answer.then(ok).finally(() => signal.removeEventListener("abort", stop));
  });
}
