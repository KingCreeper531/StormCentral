"use client";

import { useEffect, useState } from "react";
import { usePart } from "@/hooks/use-part";
import { useChaserStore } from "@/store/chaser-store";

const loadBeacon = () => import("./chaser-beacon").then((m) => m.ChaserBeacon);
const AGAIN_MS = 5_000;

/**
 * The beacon's code comes when somebody shares their position, not with every page. It stays from then on: switching the
 * sharing off is what deletes the position from the server.
 */
export function ChaserBeaconWhenSharing() {
  const sharing = useChaserStore((s) => s.hydrated && s.sharing);
  const [wanted, setWanted] = useState(false);
  if (sharing && !wanted) setWanted(true);
  const { Part: Beacon, failed, retry } = usePart(loadBeacon, wanted);
  // Without it nobody sees the chaser on the map, though the switch is on: asked for until it's there, and said meanwhile.
  useEffect(() => {
    if (!failed || !sharing) return;
    useChaserStore.getState().setStatus("error");
    const id = setTimeout(retry, AGAIN_MS);
    return () => clearTimeout(id);
  }, [failed, sharing, retry]);
  return Beacon ? <Beacon /> : null;
}
