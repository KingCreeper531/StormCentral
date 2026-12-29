"use client";

import { useEffect, useState } from "react";
import { page } from "@/lib/old-page";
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

const MINUTE_MS = 60_000;
/** A computer needs the memory back soon. A phone takes a second or two to build the map again: not after every short look elsewhere. */
const waits = () => (typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches ? 5 * MINUTE_MS : MINUTE_MS);
/** Pages whose map may be looked at though they count as hidden: other programs show Broadcast's, and Professional's own windows don't know of the place's warnings. */
const STAYS = /^\/(broadcast|pro-window)(\/|$)/;

/**
 * True once the page has been out of sight for a minute, on a phone for five. Then a map goes altogether: with its
 * pictures on the graphics card and its worker it's the largest thing the page holds. Back in sight it's built anew
 * where it was (MapView). Checking for warnings needs no map. While there's a warning to act on for the place, it stays:
 * whoever comes back sees it at once.
 */
export function useMapAsleep(): boolean {
  const [wait] = useState(waits);
  return usePageHidden(wait) && page.warned !== true && !needed.size && !STAYS.test(location.pathname);
}
