"use client";

import { useMemo, useSyncExternalStore } from "react";
import { usListTells } from "@/lib/abroad";
import type { LatLon } from "@/lib/geo";
import { useLocalAlerts } from "./queries";
import { in48, onOutline, outlineIsHere } from "@/lib/us-outline";

/** Whether the outline of the 48 states is here: what was worked out without it is worth doing again then. */
export const useOutlineHere = (): boolean => useSyncExternalStore(onOutline, outlineIsHere, () => false);

/** Whether a place is in the 48 states; null for a moment at the borders and coasts (lib/us-outline). */
export function useIn48({ lat, lon }: LatLon): boolean | null {
  useOutlineHere();
  return in48(lat, lon);
}

/** What an empty list that only has the US says around the page's place (lib/abroad). `radiusKm`: undefined while the list isn't here. */
export function useUsListTells(at: LatLon, radiusKm: number | undefined): ReturnType<typeof usListTells> {
  const local = useLocalAlerts().data;
  const covered = local && local.covered !== false;
  const outline = useOutlineHere();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- worked out again once the outline is here
  return useMemo(() => (radiusKm == null ? null : usListTells(at, radiusKm, covered)), [at, radiusKm, covered, outline]);
}
