/** Apart from http.ts, for programs that have none of the app around them (radar-server/). */
import { isTransient } from "./http-error";

/** A request that ran out its time (or was cancelled), as opposed to one that failed fast. */
export const isTimeout = (err: unknown) => err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");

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
