"use client";

import { useCallback, useState } from "react";
import { reverseGeocode } from "@/lib/api/open-meteo";
import { getFreshPosition, PositionError } from "@/lib/device-position";
import { useAppStore } from "@/store/app-store";

/** Sets the location from GPS. `locate` answers whether it did; `error` (an English key) says why not. */
export function useGeolocate() {
  const setLocation = useAppStore((s) => s.setLocation);
  const [state, setState] = useState<"idle" | "locating" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  const locate = useCallback(async (): Promise<boolean> => {
    if (!("geolocation" in navigator)) {
      setState("error");
      setError("Geolocation isn't available in this browser");
      return false;
    }
    setState("locating");
    setError(null);
    // A fix can take 20 seconds: a place picked in the meantime stands.
    const before = useAppStore.getState().location;
    const moved = () => useAppStore.getState().location !== before;
    try {
      const { latitude: lat, longitude: lon } = (await getFreshPosition(navigator.geolocation)).coords;
      const name = moved() ? "" : await reverseGeocode(lat, lon).catch(() => "My location");
      if (!moved()) setLocation({ lat, lon, name, source: "gps" });
      setState("idle");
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
