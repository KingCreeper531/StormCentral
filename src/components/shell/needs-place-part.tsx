"use client";

import { useEffect } from "react";
import { preloadPart, usePart } from "@/hooks/use-part";
import { mayNeedPlace } from "@/lib/may-need-place";
import { ALERTS_STORE_KEY, useAlertsStore } from "@/store/alerts-store";
import { APP_STORE_KEY } from "@/store/app-store";

export const loadNeedsPlace = () => import("./needs-place").then((m) => m.NeedsPlaceIfOn);

// As soon as this code is here, before the stores have read their settings: late, it would push the page down.
if (typeof window !== "undefined") {
  try {
    if (mayNeedPlace(localStorage.getItem(APP_STORE_KEY), localStorage.getItem(ALERTS_STORE_KEY))) void preloadPart(loadNeedsPlace);
  } catch {
    // Site data is blocked: then nobody has switched notifications on either.
  }
}

const AGAIN_MS = 5_000;

/**
 * What stands beside the example's name for whoever has notifications on. Few have, without a place of their own: only
 * they load it. A load that failed is tried again, and when the page is seen again: nothing else says that nobody is told.
 */
export function NeedsPlacePart({ className }: { className?: string }) {
  const { Part, failed, gone, retry } = usePart(loadNeedsPlace, useAlertsStore((s) => s.settings.enabled));
  useEffect(() => {
    if (!failed || gone) return;
    const seen = () => document.visibilityState === "visible" && retry();
    const timer = setTimeout(seen, AGAIN_MS);
    document.addEventListener("visibilitychange", seen);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [failed, gone, retry]);
  return Part ? <Part className={className} /> : null;
}
