"use client";

import { useCallback, useState } from "react";
import { reverseGeocode } from "@/lib/api/open-meteo";
import { getFreshPosition, PositionError } from "@/lib/device-position";
import { haversineKm } from "@/lib/geo";
import { useAppStore } from "@/store/app-store";

/** Two fixes of a phone that lies still are up to this far apart. */
const JITTER_KM = 0.1;

/**
 * Sets the location from GPS. `locate` answers whether it did; `error` (an English key) says why not.
 * `wanted` is asked once there is a fix: false drops it.
 */
export function useGeolocate() {
  const setLocation = useAppStore((s) => s.setLocation);
  const [state, setState] = useState<"idle" | "locating" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  const locate = useCallback(async (wanted: () => boolean = () => true): Promise<boolean> => {
    if (!("geolocation" in navigator)) {
      setState("error");
      setError("Geolocation isn't available in this browser");
      return false;
    }
    setState("locating");
    setError(null);
    // A fix can take 20 seconds: a place picked in the meantime stands.
    const before = useAppStore.getState().location;
    const dropped = () => useAppStore.getState().location !== before || !wanted();
    try {
      const { latitude: lat, longitude: lon } = (await getFreshPosition(navigator.geolocation)).coords;
      const name = dropped() ? "" : await reverseGeocode(lat, lon).catch(() => "My location");
      setState("idle");
      if (dropped()) return false;
      // On the same spot it stays the same place, so its warnings aren't asked for anew.
      const at = before.source === "gps" && haversineKm(before, { lat, lon }) < JITTER_KM ? before : { lat, lon };
      setLocation({ lat: at.lat, lon: at.lon, name, source: "gps" });
      return true;
    } catch (err) {
      setState("error");
      setError(err instanceof PositionError ? err.message : "Couldn't get your location");
      return false;
    }
  }, [setLocation]);
  const clearError = useCallback(() => {
    setError(null);
    setState((s) => (s === "error" ? "idle" : s));
  }, []);

  return { locate, state, error, clearError };
}
