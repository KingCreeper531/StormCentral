"use client";

import { useT } from "@/lib/i18n/use-t";
import { neverLoaded, type FailedQuery } from "../ui/load-failed";
import { ErrorNote } from "../ui/misc";

type Asked = Pick<FailedQuery, "data" | "error" | "errorUpdateCount" | "fetchStatus">;

/**
 * Why there's no answer, null while one may be on its way. Without a connection a question only waits, and has no error;
 * and once a first try has failed, the next one clears its error for as long as it runs.
 */
export function whyNoAnswer(q: Asked): unknown {
  const offline = new TypeError("offline");
  if (q.fetchStatus === "paused") return offline;
  return q.error ?? (neverLoaded(q) ? (navigator.onLine === false ? offline : new Error("failed before")) : null);
}

/** In place of a list, or of "none", while neither is known: "Loading", or why it can't be. */
export function Waits({ query, what }: { query: Asked; /** English, as in ErrorNote. */ what: string }) {
  const t = useT();
  const why = whyNoAnswer(query);
  return (
    <div role="status" className="px-4 pb-3 text-xs text-ink-3">
      {why ? <ErrorNote error={why} what={what} /> : t("Loading")}
    </div>
  );
}
