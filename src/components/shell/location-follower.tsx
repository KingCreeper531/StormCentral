"use client";

import { useEffect } from "react";
import { untilThere } from "@/lib/until-there";
import { useAppStore } from "@/store/app-store";

const loadFollowing = untilThere(() => import("@/lib/follow-phone").then((m) => m.followPhone), true);

/**
 * Headless. While "My location" is the selected place and following is on,
 * watches the device position and moves the location with you, renaming it
 * as you pass through towns. Search for a place and following stops until
 * you pick My location again.
 *
 * Uses the GPS and ignores stale or vague fixes: Android first replays the
 * phone's last known position, which can be from somewhere else entirely.
 * How is in lib/follow-phone, which only comes for whoever follows, asked for as the page starts (app/providers).
 */
export function LocationFollower() {
  const hydrated = useAppStore((s) => s.hydrated);
  const follow = useAppStore((s) => s.followLocation);
  const gps = useAppStore((s) => s.location.source === "gps");

  useEffect(() => {
    if (!hydrated || !follow || !gps || typeof navigator === "undefined" || !("geolocation" in navigator)) return;
    let live = true;
    let stop = () => {};
    void loadFollowing().then((follow) => live && (stop = follow()));
    return () => {
      live = false;
      stop();
    };
  }, [hydrated, follow, gps]);

  return null;
}
