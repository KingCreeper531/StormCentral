"use client";

import { useEffect } from "react";
import { reverseGeocode } from "@/lib/api/open-meteo";
import { isUsableFix, MIN_MOVE_KM } from "@/lib/device-position";
import { haversineKm } from "@/lib/geo";
import { isSameFix, NAMELESS } from "@/lib/place-name";
import { useAppStore } from "@/store/app-store";

/** The place is shown without its town's name after this long. */
const NAME_WAIT_MS = 4_000;
/** And at most this often, so a drive doesn't refetch every few seconds. */
const MIN_INTERVAL_MS = 60_000;
/** Farther than this from the shown place, the shown place was wrong: fix it now. */
const CORRECTION_KM = 25;
/** A failed name lookup keeps the old name only within this distance. */
const KEEP_NAME_KM = 10;

const round = (v: number) => Math.round(v * 1e4) / 1e4;

/**
 * Headless. While "My location" is the selected place and following is on,
 * watches the device position and moves the location with you, renaming it
 * as you pass through towns. Search for a place and following stops until
 * you pick My location again.
 *
 * Uses the GPS and ignores stale or vague fixes: Android first replays the
 * phone's last known position, which can be from somewhere else entirely.
 */
export function LocationFollower() {
  const hydrated = useAppStore((s) => s.hydrated);
  const follow = useAppStore((s) => s.followLocation);
  const gps = useAppStore((s) => s.location.source === "gps");

  useEffect(() => {
    if (!hydrated || !follow || !gps || typeof navigator === "undefined" || !("geolocation" in navigator)) return;
    return followPhone();
  }, [hydrated, follow, gps]);

  return null;
}

/** Watches the phone's position and moves the place with it, until the function it gives back is called. */
export function followPhone(): () => void {
  let last = 0;
  let busy = false;
  let live = true;
  const id = navigator.geolocation.watchPosition(
    async (pos) => {
      const { latitude: lat, longitude: lon } = pos.coords;
      const cur = useAppStore.getState().location;
      const now = Date.now();
      if (busy || cur.source !== "gps" || !isUsableFix(pos, now)) return;
      // Throttle small moves; a big jump (a stale place being corrected) goes through at once.
      const km = haversineKm(cur, { lat, lon });
      if (now - last < MIN_INTERVAL_MS && km < CORRECTION_KM) return;
      if (km < MIN_MOVE_KM) return;
      busy = true;
      last = now;
      // No signal for the name lookup: the old town's name is only right for a short hop.
      const without = km < KEEP_NAME_KM ? cur.name : NAMELESS;
      const naming = reverseGeocode(lat, lon, undefined, true).catch(() => without);
      // The place, and with it its warnings, doesn't wait long for a name: one that comes later follows.
      const name = await Promise.race([naming, new Promise<string>((r) => setTimeout(r, NAME_WAIT_MS, without))]);
      busy = false;
      // The user may have picked another place while the name was looked up.
      if (!live || useAppStore.getState().location.source !== "gps") return;
      const here = { lat: round(lat), lon: round(lon), name, source: "gps" as const };
      useAppStore.getState().setLocation(here);
      void naming.then((late) => {
        const shown = useAppStore.getState().location;
        if (late !== name && live && shown.name === name && isSameFix(shown, here)) useAppStore.getState().setLocation({ ...shown, name: late });
      });
    },
    () => {
      /* permission revoked or no fix: keep the last known location */
    },
    { enableHighAccuracy: true, maximumAge: 30_000, timeout: 60_000 },
  );
  return () => {
    live = false;
    navigator.geolocation.clearWatch(id);
  };
}
