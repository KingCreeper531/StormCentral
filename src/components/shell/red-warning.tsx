"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect } from "react";
import { qk } from "@/hooks/queries";
import { preloadPart, usePart } from "@/hooks/use-part";
import type { AlertsResponse } from "@/lib/api/types";
import { likelyRoom, makeRoom } from "@/lib/red-room";
import { useAppStore } from "@/store/app-store";

const loadRedBar = () => import("./red-bar").then((m) => m.RedBar);
export const preloadRedBar = () => void preloadPart(loadRedBar);

/** The place's red warning, on pages that say nothing of the weather overhead. */
export function RedWarning() {
  const { Part, failed, retry } = usePart(loadRedBar);
  const qc = useQueryClient();
  // Coming from Daily or Radar the warning is known: the page is right in the very paint it comes in. The bar puts right what isn't.
  useLayoutEffect(() => {
    if (document.documentElement.style.getPropertyValue("--red-h")) return;
    const known = qc.getQueryData<AlertsResponse>(qk.localAlerts(useAppStore.getState().location));
    if (known?.alerts.some((a) => a.event === "Tornado Warning")) makeRoom(likelyRoom(window.innerWidth), true);
  }, [qc]);
  useEffect(() => {
    if (!failed) return;
    const timer = setTimeout(retry, 5000);
    return () => clearTimeout(timer);
  }, [failed, retry]);
  return Part ? <Part /> : null;
}
