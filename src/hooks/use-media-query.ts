"use client";

import { useSyncExternalStore } from "react";

/**
 * Subscribe to a CSS media query. Server snapshot is `false`, so pass the
 * *larger* breakpoint (e.g. "(min-width: 48rem)") and treat false as mobile.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** The wide page: from 768 px, and on a phone held sideways from 640 px, as wider phones have it. The classes' `md:` says the same (globals.css). */
export const WIDE_PAGE = "(min-width: 48rem), (min-width: 40rem) and (max-height: 26.25rem)";
/**
 * md breakpoint: true on tablets/desktop, false on phones. 768 px at the usual text size, and in rem like the classes'
 * `md:`: in pixels, a window between the two (a tablet, a laptop with twice the text size) had neither menu.
 */
export const useIsDesktop = () => useMediaQuery(WIDE_PAGE);

/** Someone asked their device for less motion: a radar loop waits for a press then, on its newest picture. */
export const STILL = "(prefers-reduced-motion: reduce)";
