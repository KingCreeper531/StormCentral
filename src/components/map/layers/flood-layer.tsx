"use client";

import { useEffect, useState } from "react";
import { FLOOD_MIN_ZOOM } from "@/lib/flood-zones/mask";
import { emptyView, getFloodView, setFloodView } from "@/lib/flood-zones/view-state";
import { mapAlive, SLOTS, useMapContext } from "../map-view";

/** Loading the code again after the connection failed. */
const AGAIN_MS = 10_000;

/**
 * FEMA's flood zones as patterns over the radar (lib/flood-zones), from zoom 13. Until someone who switched them on
 * zooms in that far, neither the code nor any picture is loaded.
 */
export function FloodLayer() {
  const { map, dark, satellite } = useMapContext();
  const [close, setClose] = useState(false);
  const look = satellite ? "photo" : dark ? "dark" : "light";

  useEffect(() => {
    if (!mapAlive(map)) return;
    const check = () => setClose(map.getZoom() >= FLOOD_MIN_ZOOM);
    check();
    map.on("zoom", check);
    return () => {
      if (mapAlive(map)) map.off("zoom", check);
    };
  }, [map]);

  // Once shown they stay on the map: MapLibre hides them farther out by itself.
  const [started, setStarted] = useState(false);
  if (close && !started) setStarted(true);

  useEffect(() => {
    if (!close) setFloodView(emptyView(look));
  }, [close, look]);

  useEffect(() => {
    if (!started || !mapAlive(map)) return;
    let gone = false;
    let remove = () => {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = async () => {
      if (!getFloodView()?.close) setFloodView(emptyView(look, { close: true, loading: true }));
      try {
        const { showFloodZones } = await import("@/lib/flood-zones/on-map");
        if (!gone && mapAlive(map)) remove = showFloodZones(map, { look, before: SLOTS.flood, alive: () => mapAlive(map) });
      } catch {
        if (gone) return;
        setFloodView(emptyView(look, { close: true, failed: "all" }));
        timer = setTimeout(start, AGAIN_MS);
      }
    };
    void start();
    return () => {
      gone = true;
      clearTimeout(timer);
      remove();
    };
  }, [map, started, look]);

  useEffect(() => () => setFloodView(null), []);

  return null;
}
