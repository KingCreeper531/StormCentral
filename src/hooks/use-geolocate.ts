"use client";

import { useCallback, useState } from "react";
import { reverseGeocode } from "@/lib/api/open-meteo";
import { getFreshPosition, PositionError } from "@/lib/device-position";
import { haversineKm } from "@/lib/geo";
import { namingWords } from "@/lib/place-search/words";
import { useAppStore } from "@/store/app-store";

/** Two fixes of a phone that lies still are up to this far apart. */
const JITTER_KM = 0.1;
/** `quick`: the weather waits this long for the town's name. */
const NAME_WAIT_MS = 1_500;

/**
 * Sets the location from GPS. `locate` answers whether it did; `error` (an English key) says why not.
 * `wanted` is asked once there is a fix: false drops it. `quick`: the town is enough, so it doesn't wait for a precise
 * fix (device-position), nor long for the town's name, which then follows the weather.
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
    const dropped = () => useAppStore.getState().location !== before || !wanted();
    try {
      const { latitude: lat, longitude: lon } = (await getFreshPosition(navigator.geolocation, { quick })).coords;
      const naming = dropped() ? Promise.resolve("") : reverseGeocode(lat, lon, undefined, namingWords()).catch(() => "My location");
      const name = await (quick ? Promise.race([naming, new Promise<string>((r) => setTimeout(r, NAME_WAIT_MS, "My location"))]) : naming);
      setState("idle");
      if (dropped()) return false;
      // On the same spot it stays the same place, so its warnings aren't asked for anew.
      const at = before.source === "gps" && haversineKm(before, { lat, lon }) < JITTER_KM ? before : { lat, lon };
      const here = { lat: at.lat, lon: at.lon, name, source: "gps" as const };
      setLocation(here);
      void naming.then((late) => late !== name && useAppStore.getState().location === here && setLocation({ ...here, name: late }));
      return true;
    } catch (err) {
      setState("error");
      setDenied(err instanceof PositionError && err.denied);
      setError(err instanceof PositionError ? err.message : "Couldn't get your location");
      return false;
    }
  }, [setLocation, quick]);
  const clearError = useCallback(() => {
    setError(null);
    setState((s) => (s === "error" ? "idle" : s));
  }, []);

  return { locate, state, error, denied, clearError };
}
