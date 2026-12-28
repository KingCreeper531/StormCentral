"use client";

import { useCallback, useState } from "react";
import { reverseGeocode } from "@/lib/api/open-meteo";
import { getFreshPosition, NO_FIX_ON_LINUX, PositionError } from "@/lib/fresh-position";
import { haversineKm } from "@/lib/geo";
import { isSameFix, NAMELESS } from "@/lib/place-name";
import { useAppStore } from "@/store/app-store";

/** Trying again wouldn't help: what does is typing the town. */
export const TYPE_ON_LINUX = "The Linux app can't find out where you are. Type your town instead.";
/** Two fixes of a phone that lies still are up to this far apart. */
const JITTER_KM = 0.1;

/**
 * Sets the location from GPS. `locate` answers whether it did; `error` (an English key) says why not.
 * `wanted` is asked once there is a fix: false drops it. `quick`: the town is enough, so it doesn't wait for a precise
 * fix (device-position). The place is set at once: its warnings don't wait for the town's name, which follows.
 */
export function useGeolocate({ quick = false }: { quick?: boolean } = {}) {
  const setLocation = useAppStore((s) => s.setLocation);
  const [state, setState] = useState<"idle" | "locating" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  /** The device or the person said no: asking again gets the same answer. */
  const [denied, setDenied] = useState(false);

  const locate = useCallback(async (wanted: () => boolean = () => true): Promise<boolean> => {
    if (!("geolocation" in navigator)) {
      setState("error");
      setError("Geolocation isn't available in this browser");
      return false;
    }
    setState("locating");
    setError(null);
    setDenied(false);
    // A fix can take 20 seconds: a place picked in the meantime stands.
    const before = useAppStore.getState().location;
    const dropped = () => !isSameFix(useAppStore.getState().location, before) || !wanted();
    try {
      const { latitude: lat, longitude: lon } = (await getFreshPosition(navigator.geolocation, { quick })).coords;
      setState("idle");
      if (dropped()) return false;
      // On the same spot it stays the same place, so its warnings aren't asked for anew.
      const at = before.source === "gps" && haversineKm(before, { lat, lon }) < JITTER_KM ? before : { lat, lon };
      const here = { lat: at.lat, lon: at.lon, name: at === before ? before.name : NAMELESS, source: "gps" as const };
      setLocation(here);
      void reverseGeocode(lat, lon, undefined, true).then(
        (name) => {
          const now = useAppStore.getState().location;
          if (name !== here.name && now.name === here.name && isSameFix(now, here)) setLocation({ ...now, name });
        },
        () => {}, // components/shell/names-later asks again
      );
      return true;
    } catch (err) {
      setState("error");
      setDenied(err instanceof PositionError && err.denied);
      setError(err instanceof PositionError ? (err.message === NO_FIX_ON_LINUX ? TYPE_ON_LINUX : err.message) : "Couldn't get your location");
      return false;
    }
  }, [setLocation, quick]);
  const clearError = useCallback(() => {
    setError(null);
    setState((s) => (s === "error" ? "idle" : s));
  }, []);

  return { locate, state, error, denied, clearError };
}
