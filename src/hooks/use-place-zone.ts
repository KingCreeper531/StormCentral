"use client";

import { useMemo } from "react";
import { deviceZone } from "@/lib/clock";
import { geometryContains } from "@/lib/geo";
import { writtenElsewhere, zoneOfAlerts } from "@/lib/place-zone";
import { useAppStore } from "@/store/app-store";
import { useForecast, useLocalAlerts, useNationalAlerts } from "./queries";

/**
 * The selected place's time zone. The forecast names it; warnings are often there seconds earlier, or alone when the
 * forecast can't be had, so until then: the one the place's alerts were written in, or with My location the device's.
 * Null when nothing tells it: times then name the zone they're in (lib/weather/view `clockIn`).
 *
 * My location is no proof of the device's zone: it may be a place kept from a trip, or a laptop on its home time. So
 * it's null there too when an alert was written by another clock. Not the alert's zone: somebody who really is there,
 * in a county an hour away from its office, reads their own clock.
 */
export function usePlaceZone(): string | null {
  const loc = useAppStore((s) => s.location);
  const known = useForecast().data?.timezone;
  const local = useLocalAlerts().data;
  const national = useNationalAlerts().data;
  return useMemo(() => {
    if (known) return known;
    const alerts = [...(local?.alerts ?? []), ...(national?.alerts ?? []).filter((a) => geometryContains(a.geometry, loc))];
    const own = loc.source === "gps" ? deviceZone() : null;
    if (own) return writtenElsewhere(alerts, own) ? null : own;
    return zoneOfAlerts(alerts, loc) ?? null;
  }, [known, loc, local, national]);
}
