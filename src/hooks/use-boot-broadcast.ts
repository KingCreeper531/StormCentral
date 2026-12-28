"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const BOOTED = "stormcentral:booted-broadcast";

/**
 * Sends the app to /broadcast on start when Settings says to boot into it, once in a tab: leaving Broadcast mode or
 * coming back from Settings stays in the app. The code that reads the setting only comes where Broadcast has saved any.
 */
export function useBootBroadcast() {
  const router = useRouter();
  useEffect(() => {
    let [booted, saved]: [boolean, string | null] = [false, null];
    try {
      saved = localStorage.getItem("stormcentral:broadcast:v1");
    } catch {
      // Site data is blocked: nothing is saved.
    }
    try {
      booted = sessionStorage.getItem(BOOTED) === "1";
      sessionStorage.setItem(BOOTED, "1");
    } catch {
      // No session storage (private mode): booting once per load is still right.
    }
    const { search } = window.location;
    if (saved && !booted) void import("@/lib/broadcast/boot").then((m) => m.shouldBootBroadcast(m.savedBoot(saved), search) && router.replace("/broadcast"), () => {});
  }, [router]);
}
