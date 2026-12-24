"use client";

import { useGisStore } from "@/store/gis-store";
import { LayerPart } from "./layer-part";

const load = () => import("./gis-layers").then((m) => m.GisLayers);

/** The layers somebody has added to the map (gis-layers): their code, 8 KB, only loads for who has one switched on. */
export function AddedLayers() {
  const some = useGisStore((s) => s.layers.some((l) => l.enabled));
  return <LayerPart load={load} on={some} props={{}} />;
}
