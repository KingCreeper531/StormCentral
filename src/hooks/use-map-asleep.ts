"use client";

import { useSyncExternalStore } from "react";
import { usePageHidden } from "./use-page-hidden";

/**
 * Out of sight this long, a map goes altogether: with its pictures on the graphics card and its worker it's the largest
 * thing the page holds. Back in sight it's built anew where it was (MapView). Checking for warnings needs no map.
 */
export const MAP_SLEEPS_MS = 60_000;

let needed = 0;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Something works with the map also when nobody looks (an export). Call what it returns when that's over. */
export function keepMapAwake(): () => void {
  needed++;
  tell();
  let over = false;
  return () => {
    if (over) return;
    over = true;
    needed--;
    tell();
  };
}

/** Another program may show a broadcast's picture while its window is behind others, or minimized. */
const onAir = () => window.location.pathname.startsWith("/broadcast");

/** True while the map shouldn't be there. */
export function useMapAsleep(): boolean {
  const hidden = usePageHidden(MAP_SLEEPS_MS);
  const free = useSyncExternalStore(subscribe, () => !needed, () => true);
  return hidden && free && !onAir();
}
