"use client";

import { useSyncExternalStore } from "react";
import { useAlertsHere } from "@/hooks/queries";
import { preloadPart } from "@/hooks/use-part";
import { usePersistentPart } from "@/hooks/use-persistent-part";
import { isNativeApp } from "@/lib/platform";
import { ALERTS_STORE_KEY, useAlertsStore } from "@/store/alerts-store";

const loadChecks = () => import("./alert-checks").then((m) => m.AlertChecks);

/** Notifications are on, going by the saved settings as they lie in storage. */
function savedOn(): boolean {
  try {
    const saved = JSON.parse(window.localStorage.getItem(ALERTS_STORE_KEY) ?? "null") as { state?: { settings?: { enabled?: unknown } } } | null;
    return saved?.state?.settings?.enabled === true;
  } catch {
    return false;
  }
}

// Someone who wants to be told is told as soon as ever: the checks' code comes with the page's own.
if (typeof window !== "undefined" && (isNativeApp() || savedOn())) void preloadPart(loadChecks);

/**
 * On every page (mounted once, in Providers): asks for the place's warnings each minute, and runs the notification
 * checks (./alert-checks) where they're on. In the Android app always: they keep its widgets and its own checks current.
 */
export function AlertWatcher() {
  useAlertsHere();
  const on = useAlertsStore((s) => s.hydrated && s.settings.enabled);
  const native = useSyncExternalStore(
    () => () => {},
    isNativeApp,
    () => false,
  );
  const { Part: Checks } = usePersistentPart(loadChecks, on || native);
  return Checks ? <Checks /> : null;
}
