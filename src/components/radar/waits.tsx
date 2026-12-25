"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import type { FailedQuery } from "../ui/load-failed";
import { neverLoaded } from "../ui/never-loaded";
import { ErrorNote } from "../ui/misc";

type Asked = Pick<FailedQuery, "data" | "error" | "errorUpdateCount" | "fetchStatus"> & { /** Another view's answer stands in: none to this question. */ isPlaceholderData?: boolean };

/**
 * Why there's no answer, null while one may be on its way. Without a connection a question only waits, and has no error;
 * and once a first try has failed, the next one clears its error for as long as it runs (`last`: what that said).
 */
export function whyNoAnswer(q: Asked, last?: unknown): unknown {
  const offline = new TypeError("offline");
  if (q.fetchStatus === "paused") return offline;
  const failed = neverLoaded(q) || (q.isPlaceholderData && q.errorUpdateCount > 0);
  return q.error ?? (failed ? (navigator.onLine === false ? offline : (last ?? new Error("failed before"))) : null);
}

/** The same, with the last try's reason while the next one runs: one that changes back and forth every two minutes would be read out each time. */
export function useWhyNoAnswer(q: Asked): unknown {
  const [last, setLast] = useState(q.error);
  if (q.error && q.error !== last) setLast(q.error);
  return whyNoAnswer(q, last);
}

/** In place of a list, or of "none", while neither is known: "Loading", or why it can't be. */
export function Waits({ query, what }: { query: Asked; /** English, as in ErrorNote. */ what: string }) {
  const t = useT();
  const why = useWhyNoAnswer(query);
  return (
    <div role="status" className="px-4 pb-3 text-xs text-ink-3">
      {why ? <ErrorNote error={why} what={what} /> : t("Loading")}
    </div>
  );
}
