"use client";

import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { useOnline } from "@/hooks/use-online";
import { OTHER_MS } from "@/lib/forecast-load";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { ErrorNote } from "./misc";

/** What these need of a query. */
export interface FailedQuery {
  data?: unknown;
  error: unknown;
  errorUpdateCount: number;
  /** Of the load that's running. */
  failureCount: number;
  fetchStatus: "fetching" | "paused" | "idle";
  refetch: () => unknown;
}

/**
 * Nothing to show, and it isn't the first try any more (or there's no connection to try with). A new try clears the
 * error while it runs; going back to an empty page meanwhile would take the button away from under a finger.
 */
export const neverLoaded = (q: Pick<FailedQuery, "data" | "errorUpdateCount" | "fetchStatus">) => q.data == null && (q.errorUpdateCount > 0 || q.fetchStatus === "paused");

/** The first load gets this long before the page says something. */
const PATIENCE_MS = 4_000;
/** The forecast has a stand-in, which is asked late and gets its time too: a page mustn't say nobody answers while it's on its way. */
export const FORECAST_PATIENCE_MS = OTHER_MS + 3_500;
/** Once a try has failed, only this long: the next one often works. */
const AFTER_FAILING_MS = 1_500;

/** `neverLoaded`, or still without an answer after a few seconds: the tries go on, but nobody should look at grey boxes meanwhile. */
export function useNeverLoaded(q: FailedQuery, patienceMs = PATIENCE_MS): boolean {
  const never = neverLoaded(q);
  const waiting = q.data == null && !never && q.fetchStatus === "fetching";
  const failing = q.failureCount > 0;
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const id = setTimeout(() => setLate(true), failing ? AFTER_FAILING_MS : patienceMs);
    return () => clearTimeout(id);
  }, [waiting, failing, patienceMs]);
  if (late && q.data != null) setLate(false);
  return never || (late && q.data == null);
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Why a page has nothing to show, with a button to try again at once. What's missing comes by itself once it can. */
export function LoadFailed({ query, what }: { query: FailedQuery; what: string }) {
  const t = useT();
  const online = useOnline();
  const [error, setError] = useState(query.error);
  if (query.error && query.error !== error) setError(query.error);
  // The tries in the background don't take the button away: pressed, it starts the next one at once.
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    if (!pressed) return;
    const id = setTimeout(() => setPressed(false), 3_000);
    return () => clearTimeout(id);
  }, [pressed]);
  const trying = pressed && query.fetchStatus === "fetching";
  const press = () => {
    setPressed(true);
    void query.refetch();
  };
  return (
    <div className="flex flex-col items-start gap-3">
      <div role="status" className="w-full">
        {error || !online ? (
          <ErrorNote error={online ? error : new TypeError("offline")} what={what} />
        ) : (
          <p className="text-sm text-ink-2">{t("{what} isn't answering. We keep trying.", { what: capital(t(what)) })}</p>
        )}
      </div>
      {/* Not `disabled`: that would take the keyboard's focus off it. */}
      <Button aria-disabled={trying} onClick={() => !trying && press()} className="aria-disabled:opacity-60">
        <RefreshCw className={cn("size-4", trying && "animate-spin motion-reduce:animate-none")} aria-hidden />
        {t("Try again")}
      </Button>
    </div>
  );
}
