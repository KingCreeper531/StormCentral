"use client";

import { useMemo } from "react";
import { useArchivedAlerts, useLocalAlerts, useNationalAlerts } from "@/hooks/queries";
import { useNow } from "@/hooks/use-now";
import { alertsUnknown, inEffect } from "@/lib/alerts";
import type { WeatherAlert } from "@/lib/api/types";
import { BROADCAST_EVENTS, broadcastWarnings } from "@/lib/broadcast/warnings";
import type { WarningsState } from "@/lib/broadcast/model";
import { useAppStore } from "@/store/app-store";

/** Kinds worth a word about the place on a day without storm warnings. */
const WORTH_SAYING = /\b(Warning|Watch|Advisory|Emergency)$/;

export interface AirWarnings {
  /** The moment on air: now, or the archive's. */
  now: number;
  /** Really now, for how old the radar is and whether it's live. */
  clock: number;
  archived: boolean;
  /** The storm warnings in effect in the U.S., most serious first. */
  warnings: WeatherAlert[];
  state: WarningsState;
  /** What the place's own list says besides. */
  local: { other: string | null; /** It was read, so "no warnings" covers every kind. */ all: boolean; covered: boolean };
}

/**
 * The warnings the on-air graphics follow: the national list and the
 * location's own, or the ones in effect at the archive's moment. Of their own
 * rather than the radar map's, so the Pro view has them too.
 */
export function useAirWarnings(): AirWarnings {
  // Looking back at the archive: that moment stands in for now, for the warnings and the time they have left.
  const archiveAt = useAppStore((s) => s.archiveAt);
  const clock = useNow(30_000);
  const now = archiveAt ?? clock;
  const old = useArchivedAlerts(archiveAt);
  const live = useNationalAlerts(archiveAt == null);
  const local = useLocalAlerts();
  const archived = archiveAt != null;
  const national = archived ? old.data : live.data;
  const own = archived ? undefined : local.data;
  const warnings = useMemo(() => broadcastWarnings([...(national?.alerts ?? []), ...(own?.alerts ?? [])], now), [national, own, now]);
  const failed = archived ? old.isError && !old.data : alertsUnknown(live, clock);
  const state: WarningsState = failed ? "failed" : national ? "ready" : "loading";
  const known = !archived && !!own && !alertsUnknown(local, clock);
  const other = useMemo(() => {
    const rest = inEffect(own?.alerts ?? [], now).filter((a) => !(BROADCAST_EVENTS as readonly string[]).includes(a.event) && WORTH_SAYING.test(a.event));
    return rest.reduce<WeatherAlert | null>((best, a) => (!best || a.rank > best.rank ? a : best), null)?.event ?? null;
  }, [own, now]);
  return { now, clock, archived, warnings, state, local: { other: known ? other : null, all: known, covered: own?.covered !== false } };
}
