"use client";

import { useMemo } from "react";
import { useLocalAlerts, useNationalAlerts } from "@/hooks/queries";
import { useArchivedAlerts } from "@/hooks/radar-queries";
import { useIn48 } from "@/hooks/use-in48";
import { useNow } from "@/hooks/use-now";
import { alertsUnknown } from "@/lib/alerts";
import type { WeatherAlert } from "@/lib/api/types";
import { broadcastWarnings, placeAlerts, withOwnList } from "@/lib/broadcast/warnings";
import type { Nearby, WarningsState } from "@/lib/broadcast/model";
import { useListOld } from "@/hooks/use-list-old";
import { useAppStore } from "@/store/app-store";

export interface AirWarnings {
  /** The moment on air: now, or the archive's. */
  now: number;
  /** Really now, for how old the radar is and whether it's live. */
  clock: number;
  archived: boolean;
  /** The storm warnings in effect in the U.S., most serious first. */
  warnings: WeatherAlert[];
  state: WarningsState;
  /** An archive stands in for the NWS's list: it can't say that there are none, and the picture credits it. */
  standsIn: boolean;
  /** The NWS's own list is old, which can't say that either. */
  old: boolean;
  /** What the place's own list says besides. */
  local: { other: string | null; /** It was read and holds nothing but statements, so "no warnings" covers every kind. */ all: boolean; /** Whether the NWS warns there. */ covered: Nearby["covered"]; /** Something is out for it that nobody can read: it never says that there are none. */ unread: boolean; /** Its own that came without an outline, by id. */ bare: ReadonlySet<string> };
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
  // Those without an outline can't be on the map, and are said all the same.
  const national = useMemo(() => (archived ? old.data : live.data?.noOutline ? { ...live.data, alerts: [...live.data.alerts, ...live.data.noOutline] } : live.data), [archived, old.data, live.data]);
  const own = archived ? undefined : local.data;
  const warnings = useMemo(() => broadcastWarnings(withOwnList(national, own), now), [national, own, now]);
  const standsIn = !archived && !!live.data?.from;
  const failed = archived ? old.isError && !old.data : alertsUnknown(live, clock) || ((standsIn || (!archived && !!live.data?.unread)) && !warnings.length);
  // Too old to say that there are none, and a new one is on its way. What it has stays on the picture for as long as it's in effect.
  const [liveOld, localOld] = [useListOld(live, clock), useListOld(local, clock)];
  const past = !archived && liveOld;
  const state: WarningsState = failed ? "failed" : national && !(past && !warnings.length) ? "ready" : "loading";
  const known = !archived && !!own && !past && !localOld && !alertsUnknown(local, clock);
  // Before the NWS has said it, or while it can't, only the outline of the 48 states tells.
  const in48 = useIn48(useAppStore((s) => s.location));
  const covered = local.data ? local.data.covered !== false : in48 || (local.isError ? "failed" : "loading");
  const { other, none } = useMemo(() => placeAlerts(own?.alerts ?? [], now), [own, now]);
  const bare = useMemo(() => new Set((own?.alerts ?? []).filter((a) => !a.geometry).map((a) => a.id)), [own]);
  return { now, clock, archived, warnings, state, standsIn, old: past, local: { other: known ? other : null, all: known && none && !own?.partial && !own?.unread, covered, unread: !!own?.unread, bare } };
}
