"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { PERMISSION_EVENT } from "@/lib/alerting/notify-web";
import { isExample } from "@/lib/first-visit";
import { thisDevice } from "@/lib/push/device";
import { noteVisit } from "@/lib/push/visits";
import { readState, stayRegistered, tappedPlace, useWebPush } from "@/lib/push/web-push";
import { useAppStore } from "@/store/app-store";
import { useWatchConfig } from "./alert-checks";

/** Changes to the settings come in bursts. */
const SETTLE_MS = 1500;

/**
 * For the whole app: keeps this browser registered for warnings while it's closed (lib/push), and goes to the place of
 * one that was tapped. Loaded by ./push-keeper. Does nothing more than count the visit where that was never switched on.
 */
export function PushKeeping() {
  const cfg = useWatchConfig();
  const router = useRouter();
  const path = usePathname();
  const hydrated = useAppStore((s) => s.hydrated);
  const active = useWebPush(({ state }) => !!state && (state.on || !!state.leaving));

  useEffect(() => {
    noteVisit();
    if (thisDevice() === "can") void readState();
  }, []);

  useEffect(() => {
    if (!active || !cfg) return;
    const keep = () => void stayRegistered(cfg).catch(() => {});
    const seen = () => document.visibilityState === "visible" && keep();
    const timer = setTimeout(keep, SETTLE_MS);
    window.addEventListener("online", keep);
    window.addEventListener(PERMISSION_EVENT, keep);
    document.addEventListener("visibilitychange", seen);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("online", keep);
      window.removeEventListener(PERMISSION_EVENT, keep);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [active, cfg]);

  useEffect(() => {
    if (!active || !hydrated) return;
    const go = async () => {
      const place = await tappedPlace();
      if (!place) return;
      // Opening a warning for the example doesn't make it theirs.
      const { location, setLocation } = useAppStore.getState();
      if (!place.example || !isExample(location)) setLocation({ name: place.name, lat: place.lat, lon: place.lon, country: place.country, source: place.example ? "url" : "search" });
      if (path !== "/") router.push("/");
    };
    const told = (e: MessageEvent) => (e.data as { type?: string } | null)?.type === "stormcentral:open-place" && void go();
    void go();
    navigator.serviceWorker.addEventListener("message", told);
    return () => navigator.serviceWorker.removeEventListener("message", told);
  }, [active, hydrated, path, router]);

  return null;
}
