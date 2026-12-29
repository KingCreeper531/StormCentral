"use client";

import { useEffect, useSyncExternalStore } from "react";
import { type FarState, farState, farUnknown, INTL_RADARS, isOutside, onFar, wantFar } from "@/lib/radar/intl";

/** Whether all radars that could be in this view [w, s, e, n] are known (lib/radar/intl.ts); asks for those that aren't. Changes when they come, and draws anew. */
export function useFarRadars(view: readonly number[] | null | undefined): Exclude<FarState, "no"> {
  const state = useSyncExternalStore(onFar, farState, () => "no" as const);
  // Europe's comes with or without Italy (intl-load.ts).
  useSyncExternalStore(onFar, () => INTL_RADARS.opera, () => null);
  const outside = !!view && isOutside(view);
  useEffect(() => {
    if (outside) wantFar(view);
  });
  return !outside || !farUnknown(view) ? "here" : state === "no" ? "loading" : state === "here" ? "failed" : state;
}
