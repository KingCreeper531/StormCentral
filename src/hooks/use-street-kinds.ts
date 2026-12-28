"use client";

import { useMemo, useSyncExternalStore } from "react";
import { streetKinds, type StreetKind } from "@/lib/map/street-lines";
import { useMapStyleStore } from "@/store/map-style-store";

type SavingConnection = EventTarget & { saveData?: boolean };
/** Safari and Firefox don't have it. */
const connection = () => (navigator as Navigator & { connection?: SavingConnection }).connection;
const onConnection = (changed: () => void) => {
  const c = connection();
  c?.addEventListener("change", changed);
  return () => c?.removeEventListener("change", changed);
};
const savesData = () => !!connection()?.saveData;

/** Which lines a map draws; without `satellite` those it opens with (MapView: `streets`). */
export function useStreetKinds(onAir: boolean, satellite = false): StreetKind[] {
  const on = useMapStyleStore((s) => s.style.streetLines);
  const saveData = useSyncExternalStore(onConnection, savesData, () => false);
  return useMemo(() => streetKinds({ on, onAir, satellite, saveData }), [on, onAir, satellite, saveData]);
}
