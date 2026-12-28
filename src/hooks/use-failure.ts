"use client";

import { useEffect } from "react";

/** The last failure of each kind of question: a part of the page that is put somewhere else is made anew, and would have forgotten it. */
const last = new Map<string, Error>();

/**
 * Why a question's answer isn't here, also while it's asked again: the error is taken back for each new try then, and a
 * page that goes by it alone would say "loading" and "couldn't load" in turns, and move with each. `what`: what's asked for.
 */
export function useFailure(what: string, { error, data, errorUpdateCount }: { error: Error | null; data: unknown; errorUpdateCount: number }): Error | null {
  useEffect(() => {
    if (error) last.set(what, error);
  }, [what, error]);
  return error ?? (data === undefined && errorUpdateCount > 0 ? (last.get(what) ?? null) : null);
}
