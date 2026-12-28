"use client";

import { useMemo } from "react";
import { useCanadaWarnings, useLocalAlerts, useNationalAlerts } from "@/hooks/queries";
import { useArchivedAlerts } from "@/hooks/radar-queries";
import { useIn48 } from "@/hooks/use-in48";
import { useNow } from "@/hooks/use-now";
import { neighboursInReach } from "@/lib/abroad";
import { alertsUnknown } from "@/lib/alerts";
import { isCanadianZone, warnedByCanada } from "@/lib/canada";
import { canadaZone } from "@/lib/canada-details";
import { trueTime } from "@/lib/feeds/true-time";
import { distanceToGeometryKm, geometryContains, type LatLon } from "@/lib/geo";
import { FRESH_MS } from "@/lib/opening";
import { usePlaceZone } from "@/hooks/use-place-zone";
import type { WeatherAlert } from "@/lib/api/types";
import { ACROSS_KM, LEAD_KM } from "@/lib/broadcast/lead";
import { placeAlerts } from "@/lib/broadcast/place-alerts";
import { broadcastWarnings, canadaWarnings, together, withOwnList } from "@/lib/broadcast/warnings";
import type { Nearby, WarningsState } from "@/lib/broadcast/model";
import { useListOld } from "@/hooks/use-list-old";
import { useAppStore } from "@/store/app-store";

/** Within this of a warned area's outline it may reach the place (the same in hooks/use-opening). */
const EDGE_KM = 2;

export interface AirWarnings {
  /** The moment on air: now, or the archive's. */
  now: number;
  /** Really now, for how old the radar is and whether it's live. */
  clock: number;
  archived: boolean;
  /** The storm warnings in effect in the U.S., and in Canada for a place or a scene there, most serious first. */
  warnings: WeatherAlert[];
  state: WarningsState;
  /** An archive stands in for the NWS's list: it can't say that there are none, and the picture credits it. */
  standsIn: boolean;
  /** The NWS's own list is old, which can't say that either. */
  old: boolean;
  /** What the place's own list says besides. */
  local: { other: string | null; /** Of one of Canada's: "Orange". */ color?: string; /** It was read and holds nothing but statements, so "no warnings" covers every kind. */ all: boolean; /** Whether the NWS warns there. */ covered: Nearby["covered"]; /** Something is out for it that nobody can read: it never says that there are none. */ unread: boolean; /** Its own that came without an outline, by id. */ bare: ReadonlySet<string> };
  /** For a place or a scene in Canada: whether its weather service's list is here and new. */
  canada?: WarningsState;
  /** The zone of a place in Canada that one of its alerts holds, until the forecast has named it: by the province. */
  zone?: string;
  /** For a place or a scene in the U.S. near Canada: Canada's, for what the map shows across the border. */
  across?: readonly WeatherAlert[];
}

/**
 * The warnings the on-air graphics follow: the national list and the
 * location's own, or the ones in effect at the archive's moment. Of their own
 * rather than the radar map's, so the Pro view has them too.
 */
export function useAirWarnings(scene: LatLon | null = null): AirWarnings {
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
  const loc = useAppStore((s) => s.location);
  const in48 = useIn48(loc);
  const zone = usePlaceZone();
  // Before the NWS has said it, or while it can't, only the outline of the 48 states tells.
  const covered = local.data ? local.data.covered !== false : in48 || (local.isError ? "failed" : "loading");
  const sceneIn48 = useIn48(scene ?? loc);
  // While the NWS hasn't answered, the place's own time zone says it too. Canada has no archive.
  const inCanada = !archived && (scene ? sceneIn48 === false && warnedByCanada(scene, null) : covered !== true && (covered === false || isCanadianZone(zone)) && warnedByCanada(loc, zone));
  const [at, reachKm] = scene ? [scene, LEAD_KM] : [loc, ACROSS_KM];
  // eslint-disable-next-line react-hooks/exhaustive-deps -- worked out again once the outline is here
  const beside = useMemo(() => !archived && !inCanada && neighboursInReach(at, reachKm).canada, [archived, inCanada, at, reachKm, in48, sceneIn48]);
  const canadaList = useCanadaWarnings(inCanada || beside);
  const canadaNew = clock - trueTime(canadaList.data?.kept?.eccc ?? canadaList.dataUpdatedAt) <= FRESH_MS;
  // One from an old list may have been cancelled, and the place's own words don't say how old it is.
  const across = useMemo(() => (beside ? canadaWarnings((canadaNew && canadaList.data?.alerts) || [], now) : undefined), [beside, canadaNew, canadaList.data, now]);
  const theirs = inCanada ? canadaList.data : undefined;
  const us = useMemo(() => broadcastWarnings(withOwnList(national, own), now), [national, own, now]);
  const warnings = useMemo(() => together(us, canadaWarnings(theirs?.alerts ?? [], now)), [us, theirs, now]);
  const standsIn = !archived && !!live.data?.from;
  const failed = archived ? old.isError && !old.data : alertsUnknown(live, clock) || ((standsIn || (!archived && !!live.data?.unread)) && !us.length);
  // Too old to say that there are none, and a new one is on its way. What it has stays on the picture for as long as it's in effect.
  const [liveOld, localOld] = [useListOld(live, clock), useListOld(local, clock)];
  const past = !archived && liveOld;
  const state: WarningsState = failed ? "failed" : national && !(past && !us.length) ? "ready" : "loading";
  const known = !archived && !!own && !past && !localOld && !alertsUnknown(local, clock);
  const { other, none } = useMemo(() => placeAlerts(own?.alerts ?? [], now), [own, now]);
  const there = useMemo(() => {
    const all = theirs?.alerts ?? [];
    // At the edge of a warned area, whose outline is rounded off: not for us to say that there's none.
    const beside = all.some((a) => a.geometry && !geometryContains(a.geometry, loc) && distanceToGeometryKm(a.geometry, loc) < EDGE_KM);
    const here = placeAlerts(all.filter((a) => geometryContains(a.geometry, loc)), now);
    const province = all.filter((a) => geometryContains(a.geometry, loc)).map((a) => /^eccc-([A-Z]{2})/.exec(a.id)?.[1]).find(Boolean);
    return { ...here, none: here.none && !beside, zone: province && canadaZone(loc, province) };
  }, [theirs, loc, now]);
  const bare = useMemo(() => new Set((own?.alerts ?? []).filter((a) => !a.geometry).map((a) => a.id)), [own]);
  if (inCanada) {
    // Kept from before, late, cut short or left out: it can't say that there are none.
    const fresh = !!theirs && !theirs.failed.length && !theirs.unsure && canadaNew;
    const canada: WarningsState = fresh ? "ready" : canadaList.isLoading ? "loading" : "failed";
    return { now, clock, archived, warnings, state, standsIn, old: past, canada, zone: there.zone, local: { other: fresh ? there.other : null, color: there.color, all: fresh && there.none, covered, unread: false, bare } };
  }
  return { now, clock, archived, warnings, state, standsIn, old: past, across, local: { other: known ? other : null, all: known && none && !own?.partial && !own?.unread, covered, unread: !!own?.unread, bare } };
}
