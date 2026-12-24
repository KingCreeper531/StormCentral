"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import type { WeatherAlert } from "@/lib/api/types";
import { alertsUnknown, eventNumber, hazardsIncomplete, inEffect, inEffectAt, inNationalList, visibleHazards } from "@/lib/alerts";
import { useAppStore } from "@/store/app-store";
<<<<<<< HEAD
import { eventOf } from "@/lib/alerting/told";
=======
import { spotterAlert } from "@/lib/warngen/alerts";
>>>>>>> origin/archive-only-after-repeats
import { trueTime } from "@/lib/feeds/true-time";
import { knownAt } from "@/lib/warnings-age";
import { useArchivedAlerts, useHazards, useKnownAlerts, useLocalAlerts, useNationalAlerts, useSpotterWarnings } from "./queries";
import { useLasting } from "./use-lasting";
import { useNow } from "./use-now";

const NONE: WeatherAlert[] = [];
/** The country's list comes every 45 seconds: one this old is late. */
const LATE_MS = 2 * 60_000;

/**
 * The polygons every radar map draws: NWS storm-based warnings, plus the
 * hazard-map products (watches, advisories, statements, marine, SPC/WPC
 * discussions, other countries' warnings) picked in the radar settings,
 * plus the spotter network's own unofficial warnings for signed-in members.
 * `all` is ordered hazards first, so storm-based warnings paint on top.
 * `warnings` are the storm-based ones still in effect; `warningsFailed` says
 * they couldn't be loaded (or are old), so an empty list proves nothing.
 * Until the country's list is here, or while it's late, `all` has those the place's
 * own list names too, so what leads the page is drawn; `warnings` stays the country's alone.
 * `shown` says whether the caller draws them at all, when that isn't the
 * radar page's own switch (Professional mode's panels have theirs).
 */
export function useMapAlerts(shown?: boolean) {
  const { showWarnings: onRadar, alertKinds, intlAlerts, showSpotter } = useAppStore(
    useShallow((s) => ({ showWarnings: s.radar.showWarnings, alertKinds: s.radar.alertKinds, intlAlerts: s.radar.intlAlerts, showSpotter: s.radar.showSpotterWarnings })),
  );
  const showWarnings = shown ?? onRadar;
  // Looking back at the radar archive: the warnings in effect then, and nothing else.
  const archiveAt = useAppStore((s) => s.archiveAt);
  const archived = useArchivedAlerts(archiveAt);
  const live = useNationalAlerts(archiveAt == null);
  const national = archiveAt != null ? archived : live;
  const liveNow = useNow(60_000);
  const now = archiveAt ?? liveNow;
  const warnings = useMemo(() => inEffectAt(national.data?.alerts ?? NONE, archiveAt, liveNow), [national.data, archiveAt, liveNow]);
  const warningsFailed = archiveAt != null ? archived.isError && !archived.data : alertsUnknown(live, liveNow);
  const { here, latest } = useKnownAlerts(useLocalAlerts());
  // An older list of the place says nothing against the country's: what that lacks has been cancelled since.
  const countryAt = live.data ? knownAt(live) : 0;
  const alone = archiveAt == null && (!live.data || (liveNow - trueTime(countryAt) > LATE_MS && !!latest && latest.at > countryAt));
  const countryMade = Date.parse(live.data?.listChanged ?? "");
  const drawn = useMemo(() => {
    // Only the kinds the country's list has: anything else would go again when that comes.
    // One sent after the country's list was made stays drawn: that list can't say it's over.
    const own = inEffect(here, liveNow).filter((a) => inNationalList(a) && (alone || (archiveAt == null && Date.parse(a.sent) > countryMade)));
    if (!own.length && !alone) return warnings;
    // Each once, in its newest version, also when that has ended by now. An archive's have ids of their own: known by the event's number.
    const over = new Set([...(alone ? here : own), ...warnings].flatMap((a) => a.references ?? []));
    const numberOf = (a: WeatherAlert) => eventNumber(a) ?? a.id;
    const has = new Set(own.map(numberOf));
    return [...warnings.filter((a) => !has.has(numberOf(a))), ...own].filter((a) => !over.has(a.id));
  }, [alone, archiveAt, countryMade, here, liveNow, warnings]);
  const hazardsOn = archiveAt == null && showWarnings && (alertKinds.length > 0 || intlAlerts);
  const hazardsQ = useHazards(hazardsOn, alertKinds.length > 0);
  const hazards = useMemo(
    () => (hazardsOn ? visibleHazards(inEffect(hazardsQ.data?.alerts ?? NONE, now), drawn, alertKinds, intlAlerts) : NONE),
    [hazardsQ.data, drawn, now, hazardsOn, alertKinds, intlAlerts],
  );
  // The first load usually takes a few seconds: only a longer one is worth a word.
  const slowStart = useLasting(hazardsOn && hazardsQ.waiting, 8_000);
  const hazardsFailed = hazardsOn && (slowStart || hazardsIncomplete(hazardsQ, liveNow));
  const spotterQ = useSpotterWarnings(showSpotter && archiveAt == null);
  const spotters = useMemo(() => (showSpotter && archiveAt == null ? (spotterQ.data?.warnings ?? []).filter((w) => w.status === "active") : []), [spotterQ.data, showSpotter, archiveAt]);
  // Only members get any, and few are ever out: the code that words them comes with the first.
  const words = useQuery({ queryKey: ["code", "spotter-alerts"], queryFn: async () => ({ of: (await import("@/lib/warngen/alerts")).spotterAlert }), enabled: spotters.length > 0, staleTime: Infinity, gcTime: Infinity }).data;
  const spotter = useMemo(() => (words ? spotters.map((w) => words.of(w)) : []), [spotters, words]);
  const all = useMemo(() => [...hazards, ...spotter, ...drawn], [hazards, spotter, drawn]);
  return { national, warnings, warningsFailed, hazards, hazardsFailed, spotter, all };
}
