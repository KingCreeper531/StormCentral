"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import { qk } from "@/hooks/queries";
import { preloadPart, usePart } from "@/hooks/use-part";
import type { AlertsResponse } from "@/lib/api/types";
import { page } from "@/lib/old-page";
import { likelyRoom, makeRoom } from "@/lib/red-room";
import { askAgain } from "@/lib/until-there";
import { useAppStore } from "@/store/app-store";

export const loadRedBar = () => import("./red-bar").then((m) => m.RedBar);
export const preloadRedBar = () => void preloadPart(loadRedBar);

const never = () => () => {};

/** The place's red warning, on pages that say nothing of the weather overhead. */
export function RedWarning() {
  const { Part, failed, gone, retry } = usePart(loadRedBar);
  // Its code may be here before React goes over the server's page, which has no bar: drawn right then, the whole page would be thrown away and drawn anew.
  const open = useSyncExternalStore(never, () => true, () => false);
  const qc = useQueryClient();
  // Coming from Daily or Radar the warning is known: the page is right in the very paint it comes in. The bar puts right what isn't.
  useLayoutEffect(() => {
    if (document.documentElement.style.getPropertyValue("--red-h")) return;
    const known = qc.getQueryData<AlertsResponse>(qk.localAlerts(useAppStore.getState().location));
    if (known?.alerts.some((a) => a.event === "Tornado Warning")) makeRoom(likelyRoom(window.innerWidth), true);
  }, [qc]);
  useEffect(() => {
    if (!failed) return;
    // Our server says "gone" once too while it's being changed: it's still asked for, only without haste.
    page.cannotWarn = gone;
    const stop = askAgain(retry, !gone);
    return () => {
      stop();
      page.cannotWarn = false;
    };
  }, [failed, gone, retry]);
  return Part && open ? <Part /> : null;
}
