"use client";

import { useMemo } from "react";
import { usListTells } from "@/lib/abroad-words";
import type { LatLon } from "@/lib/geo";
import { useLocalAlerts } from "./queries";
import { useOutlineHere } from "./use-in48";

/** What an empty list that only has the US says around the page's place (lib/abroad). `radiusKm`: undefined while the list isn't here. */
export function useUsListTells(at: LatLon, radiusKm: number | undefined): ReturnType<typeof usListTells> {
  const local = useLocalAlerts().data;
  const covered = local && local.covered !== false;
  const outline = useOutlineHere();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- worked out again once the outline is here
  return useMemo(() => (radiusKm == null ? null : usListTells(at, radiusKm, covered)), [at, radiusKm, covered, outline]);
}
