"use client";

import { useSyncExternalStore } from "react";
import type { LatLon } from "@/lib/geo";
import { in48, onOutline, outlineIsHere } from "@/lib/us-outline";

/** Whether the outline of the 48 states is here: what was worked out without it is worth doing again then. */
export const useOutlineHere = (): boolean => useSyncExternalStore(onOutline, outlineIsHere, () => false);

/** Whether a place is in the 48 states; null for a moment at the borders and coasts (lib/us-outline). */
export function useIn48({ lat, lon }: LatLon): boolean | null {
  useOutlineHere();
  return in48(lat, lon);
}
