"use client";

import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { ErrorNote } from "./misc";

/** What these need of a query. */
export interface FailedQuery {
  data?: unknown;
  error: unknown;
  errorUpdateCount: number;
  fetchStatus: "fetching" | "paused" | "idle";
  refetch: () => unknown;
}

/**
 * Nothing to show, and it isn't the first try any more (or there's no connection to try with). A new try clears the
 * error while it runs; going back to an empty page meanwhile would take the button away from under a finger.
 */
export const neverLoaded = (q: Pick<FailedQuery, "data" | "errorUpdateCount" | "fetchStatus">) => q.data == null && (q.errorUpdateCount > 0 || q.fetchStatus === "paused");

/** Why a page has nothing to show, with a button to try again at once. */
export function LoadFailed({ query, what }: { query: FailedQuery; what: string }) {
  const t = useT();
  const trying = query.fetchStatus === "fetching";
  const [error, setError] = useState(query.error);
  if (query.error && query.error !== error) setError(query.error);
  return (
    <div className="flex flex-col items-start gap-3">
      <div role="status" className="w-full">
        <ErrorNote error={error} what={what} />
      </div>
      {/* Not `disabled`: that would take the keyboard's focus off it. */}
      <Button aria-disabled={trying} onClick={() => !trying && void query.refetch()} className="aria-disabled:opacity-60">
        <RefreshCw className={cn("size-4", trying && "animate-spin motion-reduce:animate-none")} aria-hidden />
        {t("Try again")}
      </Button>
    </div>
  );
}
