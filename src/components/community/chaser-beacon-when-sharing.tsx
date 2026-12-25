"use client";

import { useEffect, useState } from "react";
import { usePart } from "@/hooks/use-part";
import type { useChaserStore } from "@/store/chaser-store";
import { CHASER } from "@/store/late";
import { useFrom, useLate } from "@/store/late-store";

const loadBeacon = () => import("./chaser-beacon").then((m) => m.ChaserBeacon);
const AGAIN_MS = 5_000;

/**
 * The beacon's code comes when somebody shares their position, not with every page. It stays from then on: switching the
 * sharing off is what deletes the position from the server.
 */
export function ChaserBeaconWhenSharing() {
  const store = useLate<typeof useChaserStore>(CHASER);
  const sharing = useFrom(store, (s) => s.hydrated && s.sharing, false);
  const [wanted, setWanted] = useState(false);
  if (sharing && !wanted) setWanted(true);
  const { Part: Beacon, failed, retry } = usePart(loadBeacon, wanted);
  // Without it nobody sees the chaser on the map, though the switch is on: asked for until it's there, and said meanwhile.
  useEffect(() => {
    if (!failed || !sharing) return;
    store?.getState().setStatus("error");
    const id = setTimeout(retry, AGAIN_MS);
    return () => clearTimeout(id);
  }, [failed, sharing, retry, store]);
  return Beacon ? <Beacon /> : null;
}
