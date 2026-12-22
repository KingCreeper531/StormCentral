"use client";

import { useSyncExternalStore } from "react";

function subscribe(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-sky"] });
  return () => mo.disconnect();
}
const snapshot = () => document.documentElement.dataset.sky === "vivid";

/**
 * Whether the theme on screen has the live sky behind the page (the "Sky"
 * theme). Read from <html data-sky>, which the boot script sets before the
 * page paints; false on the server and during hydration. For looks alone use
 * the `vivid:` variant instead.
 */
export function useVividSky(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
