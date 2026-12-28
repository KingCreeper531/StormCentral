"use client";

import { useEffect } from "react";
import { page } from "@/lib/old-page";
import type { OpeningModel } from "./use-opening";

/**
 * Notes on the page that it tells of a warning, by whichever list, or can't be sure that there's none: an old page
 * doesn't load itself again then (lib/newer-version.ts). For what's on a page from its start: the bar's own file may be
 * the one that's gone. `null` where another part of the page does it.
 */
export function useWarned(model: OpeningModel | null) {
  const here = !!model;
  const warned = here && (!!model.opening.warning || model.opening.notice?.about === "beside" || (!model.known && "unsure"));
  useEffect(() => {
    if (!here) return;
    page.warned = warned;
    return () => void (page.warned = false);
  }, [here, warned]);
}
