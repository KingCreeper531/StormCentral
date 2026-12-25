"use client";

import type { FailedQuery } from "./load-failed";

/**
 * Nothing to show, and it isn't the first try any more (or there's no connection to try with). A new try clears the
 * error while it runs; going back to an empty page meanwhile would take the button away from under a finger.
 */
export const neverLoaded = (q: Pick<FailedQuery, "data" | "errorUpdateCount" | "fetchStatus">) => q.data == null && (q.errorUpdateCount > 0 || q.fetchStatus === "paused");
