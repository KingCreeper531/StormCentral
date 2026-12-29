"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useAlertsHere } from "@/hooks/queries";
import { preloadPart, usePart } from "@/hooks/use-part";
import { useRest } from "@/hooks/use-soon";
import { isNativeApp } from "@/lib/platform";
import { untilThere } from "@/lib/until-there";
import { ALERTS_STORE_KEY, useAlertsStore } from "@/store/alerts-store";
import { savedIn } from "@/store/late-store";

const loadChecks = untilThere(() => import("./alert-checks").then((m) => m.AlertChecks), true);

/** Notifications are on, going by the saved settings as they lie in storage. */
function savedOn(): boolean {
  try {
    const saved = JSON.parse(savedIn(ALERTS_STORE_KEY) ?? "null") as { state?: { settings?: { enabled?: unknown } } } | null;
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
  const wanted = on || native;
  // Everyone else gets the code once the page is quiet: switched on days later, the checks don't depend on whether the
  // server still has this version's files.
  const soon = useRest();
  useEffect(() => {
    if (soon) void preloadPart(loadChecks).then(async () => (await import("./alert-checks")).moreChecks()).catch(() => {});
  }, [soon]);
  const { Part: Checks } = usePart(loadChecks, wanted);
  return wanted && Checks ? <Checks /> : null;
}
