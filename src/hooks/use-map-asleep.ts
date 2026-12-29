"use client";

import { useEffect } from "react";
import { usePageHidden } from "./use-page-hidden";

/** What works with the map also when nobody looks (an export). */
const needed = new Set<object>();
/** Keeps the maps from going to sleep. Call what it returns when that's over. */
export function keepMapAwake(): () => void {
  const by = {};
  needed.add(by);
  return () => void needed.delete(by);
}
/** The same while `on`: something was begun on the map that would be gone with it (a measurement, a line's first point, a label being typed). */
export const useMapAwake = (on: boolean) => useEffect(() => (on ? keepMapAwake() : undefined), [on]);

/**
 * True once the page has been out of sight for a minute. Then a map goes altogether: with its pictures on the graphics
 * card and its worker it's the largest thing the page holds. Back in sight it's built anew where it was (MapView).
 * Checking for warnings needs no map. Broadcast's pages keep theirs: another program may show them from behind.
 */
export const useMapAsleep = (): boolean => usePageHidden(60_000) && !needed.size && !location.pathname.startsWith("/broadcast");
