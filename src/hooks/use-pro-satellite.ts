"use client";

import { useEffect, useState } from "react";
import { useAppStore } from "@/store/app-store";

/** Whether a panel of the Pro workspace shows the satellite map. Its store only loads for people with Professional mode on. */
export function useProSatellite(): boolean {
  const professional = useAppStore((s) => s.professional);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!professional) return;
    let stop: (() => void) | null = () => {};
    void import("@/store/pro-store").then(
      ({ useProStore }) => {
        if (!stop) return; // gone meanwhile
        const read = () => setOn(useProStore.getState().panes.some((p) => p.satelliteMap));
        stop = useProStore.subscribe(read);
        read();
      },
      () => {},
    );
    return () => {
      stop?.();
      stop = null;
    };
  }, [professional]);
  return professional && on;
}
