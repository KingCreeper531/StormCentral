"use client";

import { useMemo } from "react";
import { useCanadaWarnings, useKnownAlerts, useLocalAlerts } from "@/hooks/queries";
import type { useMapAlerts } from "@/hooks/use-map-alerts";
import { neighboursInReach } from "@/lib/abroad";
import { nearAlerts } from "@/lib/near-alerts";
import { alertsUnknown, inEffect } from "@/lib/alerts";
import type { WeatherAlert } from "@/lib/api/types";
import { useListOld } from "@/hooks/use-list-old";
import type { StormCell } from "@/lib/feeds/storm-cells";
import type { LatLon } from "@/lib/geo";
import { atStorm, EDGE_KM, warnedAt } from "@/lib/storm-course";

const NONE: readonly WeatherAlert[] = [];

/**
 * What the details in the inspector need to know of the warnings for the place, as the radar page has it: whether one
 * for a storm holds there, and which alerts are its own. From the lists themselves, whatever the panels draw.
 */
export function usePlaceWarned({ warnings, warningsFailed, warningsOld, national }: Pick<ReturnType<typeof useMapAlerts>, "warnings" | "warningsFailed" | "warningsOld" | "national">, place: LatLon, now: number, archived: boolean) {
  const local = useLocalAlerts();
  const { here, answered } = useKnownAlerts(local);
  const localOld = useListOld(local, now);
  const canada = useMemo(() => !archived && neighboursInReach(place, EDGE_KM).canada, [archived, place]);
  const canadian = useCanadaWarnings(canada).data?.alerts;
  return useMemo(() => {
    // The place's own list is of today.
    const own = archived ? [] : inEffect(here, now);
    const near = nearAlerts([...warnings, ...(canada ? inEffect(canadian ?? [], now) : NONE)], own, place, EDGE_KM);
    const known = !warningsFailed && !warningsOld && !!national.data && (archived || (answered && !localOld && !alertsUnknown(local, now))) && (!canada || !!canadian);
    return { warned: warnedAt(near, known), isOwn: (id: string) => near.some((x) => x.inside && x.alert.id === id) };
  }, [archived, here, now, warnings, canada, canadian, place, warningsFailed, warningsOld, national.data, answered, local, localOld]);
}

/** The warnings at a storm itself, for its card (lib/storm-course). */
export const useAtStorm = ({ drawn, warningsFailed, warningsOld, national }: Pick<ReturnType<typeof useMapAlerts>, "drawn" | "warningsFailed" | "warningsOld" | "national">, cell: StormCell | undefined, now: number) =>
  useMemo(() => (cell ? atStorm(cell, drawn, now, !warningsFailed && !warningsOld && !!national.data) : null), [cell, drawn, warningsFailed, warningsOld, national.data, now]);
