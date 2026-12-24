/**
 * What a failed request says, and whether it's worth another try. On its own, without imports: the video jobs
 * (shorts/, on GitHub) use it too, and they run without the app's packages.
 */
export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly url?: string,
    /** What the server asked to wait before the next try (Retry-After), in seconds. */
    readonly retryAfterSec?: number,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

/**
 * Whether a failed request is worth trying again: a dropped connection, a
 * timeout, a rate limit or a busy server (Open-Meteo answers "overloaded" with
 * a 429 or 503). Other client errors (bad parameters, 404) won't fix themselves.
 */
export function isTransient(err: unknown): boolean {
  if (!(err instanceof HttpError)) return true;
  if (usedUp(err)) return false;
  return err.status === 408 || err.status === 425 || err.status === 429 || err.status >= 500;
}

/**
 * A rate limit that lasts far longer than anyone waits for a screen: trying
 * again seconds later only delays saying so. Open-Meteo's own words count,
 * because browsers don't let a page read another site's Retry-After.
 */
export function usedUp(err: HttpError): boolean {
  if (err.status !== 429) return false;
  return (err.retryAfterSec ?? 0) > 120 || /\b(hourly|daily|monthly)\b.*\blimit\b/i.test(err.message);
}
