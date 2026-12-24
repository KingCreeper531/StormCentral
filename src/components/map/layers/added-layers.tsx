"use client";

import { useEffect } from "react";
import { usePart } from "@/hooks/use-part";
import { useGisStore } from "@/store/gis-store";

const AGAIN_MS = 5_000;
const load = () => import("./gis-layers").then((m) => m.GisLayers);

/** The layers somebody has added to the map (gis-layers): their code, 8 KB, only loads for who has one switched on. A load that fails is tried again. */
export function AddedLayers() {
  const some = useGisStore((s) => s.layers.some((l) => l.enabled));
  const { Part, failed, gone, retry } = usePart(load, some);
  useEffect(() => {
    if (!some || !failed || gone) return;
    const timer = setTimeout(retry, AGAIN_MS);
    return () => clearTimeout(timer);
  }, [some, failed, gone, retry]);
  return some && Part ? <Part /> : null;
}
