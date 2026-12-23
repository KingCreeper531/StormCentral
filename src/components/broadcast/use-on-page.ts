"use client";

import { useEffect } from "react";
import { useAirStore } from "@/store/air-store";
import { useAppStore } from "@/store/app-store";
import { haversineKm } from "@/lib/geo";

/** Another place this far away starts afresh: the picked warning and the scene belong to the old one. */
const FAR_KM = 40;

/** What both pages of Broadcast mode do to the document: no app chrome (globals.css), and a new place is shown by itself. */
export function useOnPage(kind: "on" | "pro" | "desk") {
  useEffect(() => {
    document.documentElement.dataset.broadcast = kind;
  }, [kind]);
  useEffect(
    () => () => {
      delete document.documentElement.dataset.broadcast;
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    },
    [],
  );
  useEffect(
    () =>
      useAppStore.subscribe((s, before) => {
        if (s.location === before.location || !s.hydrated || !before.hydrated || haversineKm(s.location, before.location) < FAR_KM) return;
        useAirStore.setState((a) => ({ follow: true, scene: null, tour: false, pick: typeof a.pick === "object" ? "auto" : a.pick }));
      }),
    [],
  );
}
