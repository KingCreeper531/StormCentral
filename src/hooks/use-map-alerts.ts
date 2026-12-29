"use client";

import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { getJson } from "@/lib/api/http";
import type { AlertsResponse, WeatherAlert } from "@/lib/api/types";
import { alertsUnknown, inEffect, inNationalList, sameWarning, type KnownAlerts } from "@/lib/alerts";
import { hazardsIncomplete } from "@/lib/hazards-incomplete";
import { inEffectAt, visibleHazards } from "@/lib/map-hazards";
import { useAppStore } from "@/store/app-store";
import { trueTime } from "@/lib/feeds/true-time";
import { knownAt } from "@/lib/warnings-age";
import type { SpotterWords } from "@/lib/warngen/on-map";
import { qk, takeNational, useEarlyWarnings, useKnownAlerts, useLocalAlerts, useNationalAlerts } from "./queries";
import { useArchivedAlerts, useHazards, useSpotterWarnings } from "./radar-queries";
import { useLasting } from "./use-lasting";
import { useListOld } from "./use-list-old";
import { useNow } from "./use-now";

const NONE: WeatherAlert[] = [];
/** The country's list comes every 45 seconds: one this old is late. */
const LATE_MS = 2 * 60_000;
/** The code for spotter warnings (lib/warngen/on-map): what draws them, or with `out`, when there are any, what words them as well. */
export const spotterWordsQuery = (out: boolean) => ({
  queryKey: ["code", "spotter-alerts", out],
  queryFn: async () => (await import("@/lib/warngen/on-map")).spotterWords(out),
  refetchInterval: ({ state }: { state: { data?: SpotterWords; status: string } }) => (state.data?.late || state.status === "error" ? 10_000 : false),
  staleTime: Infinity,
  gcTime: Infinity,
});

/** Whether the country's list (whole, and new) says that a storm's warning on the map is over: it lacks it, and was made since. */
const cancelledSince = (a: WeatherAlert, list: AlertsResponse): boolean =>
  (a.source ?? "nws") === "nws" && a.event.endsWith("Warning") && inNationalList(a) && Date.parse(a.sent) <= Date.parse(list.listChanged ?? "") && ![...list.alerts, ...(list.noOutline ?? [])].some((b) => sameWarning(a, b));

/** What is known of the place, with the warnings that so far only our server's list has (`useEarlyWarnings`): one that leads the page is on the map and in the lists as well. */
export function useHere(local: Parameters<typeof useKnownAlerts>[0]): KnownAlerts {
  const known = useKnownAlerts(local);
  const loc = useAppStore((s) => s.location);
  // The opening asks for it.
  const early = useEarlyWarnings(loc, false);
  return useMemo(() => {
    const more = early?.filter((a) => !known.here.some((b) => sameWarning(a, b)));
    return more?.length ? { ...known, here: [...known.here, ...more] } : known;
  }, [known, early]);
}

const askingCountry = new WeakSet<QueryClient>();
/** Asks for the country's list without waiting for its turn, nor for one kept from a moment ago. One that fails changes nothing: the next turn asks again. */
async function askNationalNow(client: QueryClient): Promise<void> {
  if (askingCountry.has(client)) return;
  askingCountry.add(client);
  const take = takeNational(client);
  const put = (answer: AlertsResponse) => void client.setQueryData(qk.nationalAlerts, take(answer));
  await getJson<AlertsResponse>("/api/alerts?scope=national&now=1", { timeoutMs: 25_000, helpings: { part: put } })
    .then(put, () => {})
    .finally(() => askingCountry.delete(client));
}

/**
 * The polygons every radar map draws: NWS storm-based warnings, plus the
 * hazard-map products (watches, advisories, statements, marine, SPC/WPC
 * discussions, other countries' warnings) picked in the radar settings,
 * plus the spotter network's own unofficial warnings for signed-in members.
 * `all` is ordered hazards first, so storm-based warnings paint on top.
 * `warnings` are the storm-based ones still in effect; `warningsFailed` says
 * they couldn't be loaded (or are old), so an empty list proves nothing.
 * `drawn` are those and the ones the place's own list names, so that what leads the page is
 * on the map with it (also in `all`); `warnings` stays the country's alone.
 * `listed` are the hazard map's whatever kinds are drawn, and `list` the state of the U.S. ones: null while they're switched off.
 * `isOver` tells whether a storm's warning from another list is over by the country's: undefined while that can't tell.
 * `shown` says whether the caller draws them at all, when that isn't the
 * radar page's own switch (Professional mode's panels have theirs). `germany`: as for `useHazards`.
 */
export function useMapAlerts(shown?: boolean, germany = true) {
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
  // Storms' warnings without an outline, which only a list can show; and whether one came that nobody can read.
  const noOutline = useMemo(() => inEffect((archiveAt == null && live.data?.noOutline) || NONE, liveNow), [live.data, archiveAt, liveNow]);
  const lacking = noOutline.length > 0 || (archiveAt == null && !!live.data?.unread);
  const warningsFailed = archiveAt != null ? archived.isError && !archived.data : alertsUnknown(live, liveNow);
  // Of these an empty list says nothing about now: made too long ago, or before the device slept. A new one is on its way.
  const liveOld = useListOld(live, liveNow);
  const warningsOld = archiveAt == null && liveOld;
  const { here, latest } = useHere(useLocalAlerts());
  // An older list of the place says nothing against the country's: what that lacks has been cancelled since.
  const countryAt = live.data ? knownAt(live) : 0;
  const alone = archiveAt == null && (!live.data || (liveNow - trueTime(countryAt) > LATE_MS && !!latest && latest.at > countryAt));
  const countryMade = Date.parse(live.data?.listChanged ?? "");
  // The two lists are asked for in turns, and the country's can be a moment behind: a warning only the place's has stays
  // until that is asked again, like the bar that tells of it. An update the country's names takes its place at once.
  const recent = !!latest && liveNow - trueTime(latest.at) <= LATE_MS;
  const drawn = useMemo(() => {
    // Only the kinds the country's list has: anything else would go again when that comes.
    // One sent after the country's list was made stays drawn: that list can't say it's over. Of two versions the later.
    const own = inEffect(here, liveNow).filter(
      (a) => inNationalList(a) && (alone || (archiveAt == null && (recent || Date.parse(a.sent) > countryMade) && !warnings.some((b) => sameWarning(a, b) && Date.parse(b.sent) >= Date.parse(a.sent)))),
    );
    if (!own.length && !alone) return warnings;
    // Each once, in its newest version, also when that has ended by now. An archive's have ids of their own: known by the event's number.
    const over = new Set([...(alone ? here : own), ...warnings].flatMap((a) => a.references ?? []));
    return [...warnings.filter((a) => !own.some((b) => sameWarning(a, b))), ...own].filter((a) => !over.has(a.id));
  }, [alone, archiveAt, countryMade, here, liveNow, recent, warnings]);
  // Something the country's list doesn't have yet: it's asked for now, not in up to 45 seconds. Once for each.
  const client = useQueryClient();
  const missing = archiveAt == null && live.data ? drawn.filter((a) => !warnings.includes(a)).map((a) => a.id).join() : "";
  useEffect(() => {
    if (missing) void askNationalNow(client);
  }, [client, missing]);
  const hazardsOn = archiveAt == null && showWarnings && (alertKinds.length > 0 || intlAlerts);
  const hazardsQ = useHazards(hazardsOn, alertKinds.length > 0, germany);
  // The country's own list, when it can tell what is over: here, new, from the weather service, and read whole.
  const says = archiveAt == null && live.data && !live.data.from && !live.data.unread && !warningsFailed && !liveOld ? live.data : undefined;
  const isOver = useMemo(() => says && ((a: WeatherAlert) => cancelledSince(a, says)), [says]);
  const listed = useMemo(() => {
    if (!hazardsOn) return NONE;
    const all = inEffect(hazardsQ.data?.alerts ?? NONE, now);
    // While the map's service is silent its last areas stay: not those of a storm's warning that has been cancelled since.
    return hazardsQ.data?.kept?.nws && isOver ? all.filter((a) => !isOver(a)) : all;
  }, [hazardsQ.data, isOver, now, hazardsOn]);
  const hazards = useMemo(() => visibleHazards(listed, drawn, alertKinds, intlAlerts), [listed, drawn, alertKinds, intlAlerts]);
  // The first load usually takes a few seconds: only a longer one is worth a word.
  const slowStart = useLasting(hazardsOn && hazardsQ.waiting, 8_000);
  const hazardsFailed = hazardsOn && (slowStart || hazardsIncomplete(hazardsQ, liveNow));
  const spotterQ = useSpotterWarnings(showSpotter && archiveAt == null);
  const spotters = useMemo(() => (showSpotter && archiveAt == null ? (spotterQ.data?.warnings ?? []).filter((w) => w.status === "active" && w.expiresAt > liveNow) : []), [spotterQ.data, showSpotter, archiveAt, liveNow]);
  // What draws them is there first, and does until their words are.
  const plain = useQuery({ ...spotterWordsQuery(false), enabled: !!spotterQ.data }).data;
  const words = useQuery({ ...spotterWordsQuery(true), enabled: spotters.length > 0 }).data ?? plain;
  const spotter = useMemo(() => (words ? spotters.map((w) => words.of(w)) : []), [spotters, words]);
  const all = useMemo(() => [...hazards, ...spotter, ...drawn], [hazards, spotter, drawn]);
  return { national, warnings, drawn, noOutline, lacking, warningsFailed, warningsOld, hazards, listed, isOver, list: hazardsOn && alertKinds.length ? hazardsQ : null, hazardsFailed, spotter, all };
}
