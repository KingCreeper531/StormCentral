"use client";

import { useCallback, useMemo, useState } from "react";
import type { FrameTone } from "@/components/shell/frame-tone";
import type { WeatherAlert } from "@/lib/api/types";
import { timePrefsVersion } from "@/lib/clock";
import { isCanadianZone, isMexicanZone, warnedByCanada } from "@/lib/canada";
import { isExample } from "@/lib/first-visit";
import { useRivers } from "@/lib/flood-part";
import { distanceToGeometryKm, geometryContains, type LatLon } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import type { StormMark } from "@/lib/map-marks";
import { FRESH_MS, dueLine, isAnswered, isRecent, isWarned, lostDueLine, lostLine, noArrivalLine, openingState, overheadLine, overheadNow, trackingRows, warningArrival, type Opening, type Place, type Speaking, type StormWords } from "@/lib/opening";
import { fallsAlready, onlyRainAt, thundery } from "@/lib/only-rain";
import { ownTracks } from "@/lib/own-tracks";
import { mainTracks, sameMarks, stormMarks, trackLines, type TrackLine } from "@/lib/opening-tracks";
import { stormWarned, withCanada } from "@/lib/rotation-rule";
import type { IncomingStorm, PassingStorm, StormEtaResponse } from "@/lib/storm-eta";
import { stormPosition } from "@/lib/storm-position";
import { anyMinute } from "@/lib/path-words";
import { PATH_EVENTS, pathTimed } from "@/lib/storm-path-rules";
import { slabLevel, tellsToMove, toCover } from "@/lib/warning-advice";
import { knownAt } from "@/lib/warnings-age";
import { useAppStore } from "@/store/app-store";
import { usePageMode } from "./poll-as";
import { useAirportsHeard } from "./use-airports-now";
import { useCanadaWarnings, useEarlyWarnings, useForecast, useForeignHazards, useIncomingStorms, useKnownAlerts, useLocalAlerts, useNationalAlerts, useStormCells } from "./queries";
import { useListOld } from "./use-list-old";
import { useNow } from "./use-now";
import { useOnline } from "./use-online";
import { useCame, useJustHere, useWasOver } from "./use-overhead";
import { trueTime } from "@/lib/feeds/true-time";
import { usePlaceUnknown } from "./use-place-unknown";
import { usePlaceZone } from "./use-place-zone";

const NO_ALERTS: readonly WeatherAlert[] = [];
const NO_SPOTS: readonly LatLon[] = [];
const NO_STORMS: TrackLine[] = [];
/** Storm tracks older than this say nothing any more: the storm turned, grew or died since. */
const TRACK_MS = 20 * 60_000;
/** That what is overhead is no storm counts only from an answer as new as the storms': lightning can begin any minute. */
const TRACK_FRESH_MS = 3 * 60_000;
/** This near a warned area counts as in it when it's about saying there's no warning. */
const EDGE_KM = 2;
/** A page that shows the national list asks for it every minute: one this much older than the place's own answer was left behind by another. */
const LEFT_BEHIND_MS = 2 * 60_000;
/** The server answers for the place rounded like this; so must anything worked out here, or the times would differ. */
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Where the storm tracks are: not asked for on this page, on their way, here, or not to be had. */
export type TrackStatus = "off" | "loading" | "ready" | "failed";

export interface OpeningModel {
  /** What leads and all its words (lib/opening). */
  opening: Opening;
  /** The place's warnings are known in full: a recent answer, not only the storm-based ones, and in Canada its list too. */
  known: boolean;
  /** Nobody has answered yet whether a warning is on, or not since the last one ended: nothing here may sound calm (`Calm` in components/daily/now). */
  asking: boolean;
  /** Nobody can say whether a warning is on: they can't be had, the list is old or lacks some, or one in it can't be read. The page says so, and promises no dry weather beside it (`doubt` in components/daily/stage). */
  unanswered: boolean;
  /** When the list of whoever warns there was last known to be right, epoch ms; 0 when none came yet. */
  checkedAt: number;
  /** The page's surface under the opening: "sky" only on a day that is known to be quiet. */
  tone: FrameTone;
  /** Storms on their way or passing, soonest first. Our estimate. */
  tracks: TrackLine[];
  /** The storms at the example's place, where they aren't shown. They count all the same: beside them nothing dry is said, nor how hard it rains now. */
  unshown: readonly Pick<StormWords, "at" | "from" | "passes">[];
  trackStatus: TrackStatus;
  /** When the list of storms was made, which may be long ago: the server gives out an old one while its source fails. 0 without one: no answer, or not asked for. */
  tracksAsOf: number;
  /** A strong storm is, or may be, over the place now, or was when anyone last knew. */
  overhead: boolean;
  /** By an answer about now: when it was had, with one overhead, or 0. Null without such an answer. */
  overAt: number | null;
  /** That is no storm, only a strong echo of rain or snow (lib/storm-word). */
  rain?: boolean;
  /** What `overAt` tells of is a storm, or may be, by an answer of the server that has looked at it. */
  stormOver?: boolean;
  /** A strong storm was here, near, or on its way when its radar stopped sending (lib/silent-radar). */
  lost: boolean;
  /** A strong storm is within 10 miles. */
  near: boolean;
  /** Above the list: that a storm is overhead. In place of it: why there's no arrival time under a storm warning. */
  trackNote: string | null;
  /** The same in one short sentence. */
  trackNoteBrief: string | null;
  /**
   * "It can be here any minute.", before the radar's times while a storm warning covers the place: a time alone would
   * let somebody wait for it, and the radar's track may be another storm's than the warned one. Also while they load. Null once one is here: "now" says more.
   */
  soon: string | null;
  /** The main storms for the map, same words and times as the list. The same array until something about them changes. */
  marks: readonly StormMark[];
  /** The moment `marks` show: hand this to the map as `now`, not the ticking clock. */
  marksAt: number;
  /** The warning that leads, for `useWarningFrame` and the map's `area`. */
  lead: WeatherAlert | null;
  place: Place;
  /** Warnings around the place, as recent as those for it. */
  around: readonly WeatherAlert[];
  /** The time, language, units and zone the words were made with. */
  say: Speaking;
  /** Asks for the place's warnings (and storm tracks) again: "Try again". */
  retry: () => void;
  retrying: boolean;
  /** The forecast on screen is recent, for "the forecast is still up to date" when warnings can't be checked. */
  forecastFresh: boolean;
}

/** A country's warnings as this page has them. `known`: here, whole and recent. `late`: not that, and it can't be had now. One that is on its way isn't late, nor an old one nobody asks for any more: after a pause a weak rotation would flash by. */
interface Listed {
  alerts: readonly WeatherAlert[];
  known: boolean;
  late: boolean;
}
export function listed(q: { data?: { alerts: readonly WeatherAlert[]; failed?: readonly string[] }; dataUpdatedAt: number; isError: boolean; failureCount: number; fetchStatus: string }, at: number, now: number): Listed {
  const known = !!q.data && !q.data.failed?.length && now - at <= FRESH_MS;
  return { alerts: q.data?.alerts ?? NO_ALERTS, known, late: !known && (q.isError || q.failureCount > 1 || (!!q.data && (q.fetchStatus === "paused" || now - trueTime(q.dataUpdatedAt) <= FRESH_MS))) };
}

/** The storms heading for the place and passing it, without asking for anything today's page doesn't ask for. */
function useTracks(place: Place, wanted: boolean, now: number, us: Listed, canada: Listed): { storms?: IncomingStorm[]; passing?: PassingStorm[]; turning?: (IncomingStorm | PassingStorm)[]; over?: number; overAt?: readonly LatLon[]; /** What is over the place is no storm (lib/storm-word). */ rain?: boolean; /** The server has judged that. */ judged?: boolean; /** Nor is anything within 10 miles. */ nearRain?: boolean; /** All on its way is weak rain alone. */ weak?: boolean; /** Nor are these, on their way. */ echoes?: string | false; near?: boolean; lost?: StormEtaResponse["lost"]; status: TrackStatus; asOf: number; /** For `noArrivalLine`. */ tracksAt: number; failing: boolean; retry: () => void } {
  const mode = usePageMode();
  const loaded = useAppStore((s) => s.radar.showCells || s.radar.showTvs);
  const archived = useAppStore((s) => s.archiveAt != null);
  // Radar loads every storm cell for its map already: the same sums as the server's, on the same data. Where it
  // doesn't (the cells and the rotation triangles are off), it asks the server like Daily.
  const from = !wanted || archived ? "none" : mode === "severe" && loaded && ownTracks.of ? "cells" : mode === "severe" || mode === "daily" ? "server" : "none";
  const cells = useStormCells(false);
  const lat = r2(place.lat);
  const lon = r2(place.lon);
  const cellsAt = trueTime(cells.dataUpdatedAt);
  const warned = useMemo(
    () => withCanada(stormWarned(us.alerts, cellsAt, us.known, us.late), stormWarned(canada.alerts, cellsAt, canada.known, canada.late)),
    [us.alerts, us.known, us.late, canada.alerts, canada.known, canada.late, cellsAt],
  );
  const own = useMemo(
    () => (from === "cells" && cells.data ? ownTracks.of?.(cells.data.cells, { lat, lon }, cellsAt, warned) : undefined),
    [from, cells.data, cellsAt, lat, lon, warned],
  );
  // Whether a strong echo is a storm, only the server can tell.
  const eta = useIncomingStorms(from === "server" || !!own?.over || !!own?.storms.some((s) => s.echo || own.weak));
  const q = from === "cells" ? cells : eta;
  const old = q.dataUpdatedAt > 0 && now - trueTime(q.dataUpdatedAt) > TRACK_MS;
  const answer = from === "cells" ? own : from === "server" ? eta.data : undefined;
  const status: TrackStatus = from === "none" ? "off" : answer && !old ? "ready" : q.isError || q.fetchStatus === "paused" || old ? "failed" : "loading";
  const asOf = status === "ready" ? Date.parse(q.data?.updated ?? "") || trueTime(q.dataUpdatedAt) : 0;
  /** What the server says of them, as new as they are. */
  const said = Math.abs(q.dataUpdatedAt - eta.dataUpdatedAt) <= TRACK_FRESH_MS ? eta.data : undefined;
  // One string: the same storms are the same to what is worked out from it.
  const echoes = said?.storms?.flatMap((s) => (s.echo ? [s.id, s.also] : [])).join();
  const refetch = eta.refetch;
  const retry = useCallback(() => {
    if (from === "server") void refetch();
  }, [from, refetch]);
  return { ...(status === "ready" && { storms: answer?.storms, passing: answer?.passing, turning: answer?.turning, over: answer?.over, overAt: answer?.overAt, rain: answer?.overRain && said?.overRain, judged: said?.over != null, nearRain: answer?.nearRain && said?.nearRain, weak: answer?.weak && said?.weak, echoes, near: answer?.near, lost: answer?.lost }), status, asOf, tracksAt: trueTime(q.dataUpdatedAt), failing: q.isError || q.fetchStatus === "paused", retry };
}

/**
 * Everything a page opens with, for the selected place: which warning, storm
 * or note leads, in words; the storm tracking list; the same storms for the
 * map. Every page that shows any of it uses this hook, so they agree.
 *
 * It only reads feeds the app loads anyway, at the pace the mode has today.
 * `estimate: false` leaves our own storm tracking out (someone hid "Storms
 * heading your way", or a page without it): nothing is asked for, and official
 * warnings are untouched.
 */
export function useOpening({ estimate = true }: { estimate?: boolean } = {}): OpeningModel {
  const t = useT();
  const loc = useAppStore((s) => s.location);
  const units = useAppStore((s) => s.units);
  // Times are formatted with these, so they count as part of what was said.
  useAppStore((s) => s.clock);
  useAppStore((s) => s.timeZoneMode);
  const clock = timePrefsVersion();
  const now = useNow(60_000);
  const forecast = useForecast();
  const online = useOnline();
  const timeZone = usePlaceZone();
  const local = useLocalAlerts();
  const { here, around, answered, latest, othersAt: othersTold } = useKnownAlerts(local);
  // A storm may lead here: then the page says whether a warning is out, and only the country's list knows of one whose
  // edge is right beside the place. (The storms are asked for below; this only looks at the answer.)
  const mode = usePageMode();
  const coming = useIncomingStorms(false).data;
  const example = isExample(loc);
  const national = useNationalAlerts(mode === "daily" && estimate && !example && !!(coming?.storms.length || coming?.passing?.length));
  // (Until the saved settings are read the place is the example.)
  const early = useEarlyWarnings(loc, !example);
  const lookingBack = useAppStore((s) => s.archiveAt != null);
  // Only what Radar left behind: Canada's and Germany's own warnings, where the NWS has none.
  const hazards = useForeignHazards();

  const place = useMemo<Place>(() => ({ name: loc.name, lat: loc.lat, lon: loc.lon }), [loc.name, loc.lat, loc.lon]);
  // In Canada its weather service's list answers, on every page. Elsewhere it's only what Radar's map has of it.
  const uncovered = local.data?.covered === false;
  const { partial, elsewhere: nearby, unread } = local.data ?? {};
  const othersAt = othersTold && trueTime(othersTold);
  // Until the NWS has answered, by the place's own time zone: what these have out shows as soon as it's here, and "none" waits.
  const inCanada = uncovered ? warnedByCanada(loc, timeZone) : !local.data && isCanadianZone(timeZone);
  const mexico = uncovered && isMexicanZone(timeZone);
  // Most of Mexico, Central America and Ecuador tell by where they lie, also without a forecast that names the zone. The NWS
  // is asked all the same: it warns ships off their coasts. (Farther off it isn't: lib/feeds/alerts `farFromUS`.)
  const abroad = !local.data && (isMexicanZone(timeZone) || (loc.lat < (loc.lon < -98 ? 25 : 17) && loc.lon > -130 && loc.lon < 0));
  const canadaList = useCanadaWarnings(inCanada);
  const own = (inCanada && canadaList.data?.alerts) || NO_ALERTS;
  // Its words change once the code that names rivers is here.
  const rivers = useRivers(here);
  const say = useMemo<Speaking & { clock: number; rivers: unknown }>(() => ({ t, units, now, timeZone, clock, rivers }), [t, units, now, timeZone, clock, rivers]);
  const usList = listed(national, trueTime(knownAt(national)), now);
  const canadasList = listed(canadaList, trueTime(canadaList.dataUpdatedAt), now);
  const { storms: arriving, passing, turning, over, overAt = NO_SPOTS, rain: only = false, judged, echoes, near, nearRain, weak, lost, status, asOf, tracksAt, failing, retry: retryTracks } = useTracks(place, estimate, now, usList, canadasList);

  const unknown = usePlaceUnknown(local, answered, now);
  // A list kept from an earlier visit to Radar may hold warnings cancelled since: it counts while it's recent, or
  // when the place's own answer can't be had. Of the place itself a newer answer for it knows better.
  const elsewhere = useMemo(() => {
    const usable = (at: number) => at > 0 && (now - trueTime(at) <= FRESH_MS || unknown);
    const left = !!latest && !!national.data && Date.parse(latest.updated) - Date.parse(national.data.updated) > LEFT_BEHIND_MS;
    const over = (a: WeatherAlert) => left && geometryContains(a.geometry, place) && geometryContains(a.geometry, latest.asked) && !here.some((b) => b.id === a.id);
    return [
      ...around,
      ...(usable(national.dataUpdatedAt) ? (national.data?.alerts ?? NO_ALERTS).filter((a) => !over(a)) : NO_ALERTS),
      ...own,
      ...(usable(hazards.dataUpdatedAt) ? (hazards.data?.alerts ?? NO_ALERTS).filter((a) => a.source === "dwd" || (a.source === "eccc" && !own.some((b) => b.id === a.id))) : NO_ALERTS),
      // Last: a copy that another list has too counts as that list's.
      ...(early || NO_ALERTS),
    ];
  }, [around, early, here, latest, place, national.data, national.dataUpdatedAt, hazards.data, hazards.dataUpdatedAt, own, now, unknown]);

  // While our server can't load it, its answers keep coming with what we had.
  const theirList = inCanada ? canadaList : hazards;
  // On the U.S. side of the border a warning of Canada's can hold the place too.
  const theirAt = trueTime(theirList.data?.kept?.[loc.lon < -30 ? "eccc" : "dwd"] ?? theirList.dataUpdatedAt);
  const canada = useMemo(() => {
    if (!inCanada) return undefined;
    // Kept from before, late or left out, or with one that can't be read: it can't say there's none.
    const { data } = canadaList;
    if (!data || data.failed.length || data.unsure || now - theirAt > FRESH_MS) return canadaList.isLoading ? "loading" : "unknown";
    // At the edge of a warned area, whose outline is rounded off: not for us to say.
    return data.alerts.some((a) => a.geometry && distanceToGeometryKm(a.geometry, place) < EDGE_KM) ? "unknown" : "none";
  }, [inCanada, canadaList, theirAt, now, place]);

  const checkedAt = trueTime(knownAt(local));
  const old = useListOld(local, now);
  const nationalOld = useListOld(national, now);
  const nationalAt = national.data ? trueTime(knownAt(national)) : 0;
  // Not from the archive that stands in for it, which may lack one; nor with a warning in it that nobody can read, or whose place it doesn't say.
  const country = useMemo(() => ({ all: national.data?.alerts, at: nationalAt, whole: nationalAt > 0 && !nationalOld && !national.data?.from && !national.data?.unread && !national.data?.noOutline?.length }), [nationalAt, nationalOld, national.data]);
  // What is overhead, by an answer about now; without one, what was when it was last known: only a new answer takes that away.
  const answer = { tracksAt, failing, over, near };
  const overhead = overheadNow(answer, now);
  const recent = isRecent(answer, now);
  const known = useWasOver(place, now);
  // What is over the place is no storm: said only where none is warned, while the server's answer is new, and not where an
  // airport nearby reports thunder: near freezing the satellites miss some of the lightning (lib/storm-word).
  const airports = useAirportsHeard(place);
  const thunder = thundery(forecast.data, airports, place, now);
  const silent = !thunder && !here.some((a) => PATH_EVENTS.has(a.event));
  const rain = !!only && silent;
  // The same for those on their way.
  const tame = silent && now - tracksAt <= TRACK_FRESH_MS && echoes;
  // A new answer without it because its radar has stopped sending isn't one that it's gone (lib/silent-radar).
  const wasOver = overhead || status === "off" ? 0 : over && !recent ? (rain ? 0 : tracksAt) : (lost?.over ?? (recent ? 0 : known));
  const lostDue = overhead || wasOver || status === "off" ? undefined : lost?.due;
  // The radar loses a storm for a scan now and then: for some minutes after it was here no answer makes the day calm.
  const justHere = useJustHere(place, now);
  const stormJustHere = useJustHere(place, now, "storm");
  const came = useCame(place, now);
  // Hail, rotation or a high top within 10 miles holds the lead, also when it moves away: only such rain there was counted by itself.
  const stormHere = (!!overhead && !rain) || (!!near && !nearRain) || wasOver > 0 || !!lost || stormJustHere || (status !== "off" && !recent && came > 0);
  // (A list kept for a place nearby may lack one that is out here.)
  const mild = weak && !nearby && !overhead && !thunder && !passing?.length;
  const danger = stormHere || !!overhead || !!near || justHere;
  // One that is over the place has no arrival any more, wherever its middle is; by an old answer it has no place here at all.
  const usKnown = usList.known && country.whole;
  const canadaKnown = canadasList.known && !canadaList.data?.unsure;
  const storms = useMemo(() => {
    const onlyRain = onlyRainAt(place, [...here, ...elsewhere], now, (at) => usKnown && (canadaKnown || !(ownTracks.nearCanada?.(at) ?? warnedByCanada(at, null))));
    const spins = (s: IncomingStorm) => !!turning?.some((x) => x.id === s.id);
    return arriving?.flatMap((told): IncomingStorm[] => {
      const s = { ...told, onlyRain: undefined, echo: undefined };
      if (!s.over) return [onlyRain(told) && !spins(s) ? { ...s, onlyRain: true, ...(tame && told.echo && (tame.includes(s.id) || s.also?.some((id) => tame.includes(id))) && { echo: true }) } : s];
      const overhead = overheadNow({ tracksAt, failing, over: s.over }, now) === "surely";
      return overhead && !rain ? [{ ...s, ...(spins(s) && { turns: true }) }] : [];
    });
  }, [arriving, turning, tracksAt, failing, now, place, here, elsewhere, usKnown, canadaKnown, rain, tame]);
  const canadaUnsure = inCanada && !!canadaList.data?.unsure;
  const wet = fallsAlready(airports, place, forecast.data?.elevation, now);
  const opening = useMemo(
    () =>
      openingState(
        { place, local: here, national: elsewhere, country, unknown, answered, checkedAt, old, covered: !uncovered, partial, nearby, unread, othersAt, canada, theirAt, canadaUnsure, mexico, abroad, storms, passing, turning, overhead: danger, stormHere, weak: mild, lookingBack, example, wet },
        say,
      ),
    [place, here, answered, uncovered, partial, nearby, unread, othersAt, checkedAt, old, canada, theirAt, canadaUnsure, mexico, abroad, elsewhere, country, unknown, storms, passing, turning, danger, stormHere, mild, lookingBack, example, wet, say],
  );

  const aboutStorm = opening.warning != null && opening.alerts.some((a) => slabLevel(a) && PATH_EVENTS.has(a.event));
  // The list's words may be some minutes older than the warnings here: both have to know of none.
  const calmly = isAnswered(opening) && !aboutStorm && opening.storm?.from !== "warning";
  const lines = useMemo(() => {
    const { clear } = stormWarned(elsewhere, now, true);
    return trackLines(trackingRows(storms ?? [], passing, place, say, turning, opening), place, say, (s) => calmly && !!s.unwarned && clear(stormPosition(s, place, now)), opening.alerts.some(toCover));
  }, [storms, passing, turning, opening, place, say, calmly, elsewhere, now]);
  const tracks = example ? NO_STORMS : lines;
  const { unled } = opening;
  const unshown = useMemo(() => (example ? [...lines, ...(unled ? [unled] : [])] : NO_STORMS), [example, lines, unled]);

  // The map only hears of it when a storm, a word or a time changed: the minute ticking by isn't a reason to draw.
  const fresh = useMemo(() => ({ marks: stormMarks(mainTracks(tracks), place, now), at: now }), [tracks, place, now]);
  const [drawn, setDrawn] = useState(fresh);
  if (drawn !== fresh && !sameMarks(drawn.marks, fresh.marks)) setDrawn(fresh);

  const warned = opening.warning && warningArrival(opening.warning.alert, place, now);
  const same = !!opening.warning && isWarned(opening.warning.alert, overAt, now);
  const timed = !opening.warning?.alert.motion || pathTimed(opening.warning.alert.motion, now);
  const another = aboutStorm ? warned != null && !same : tracks.length > 0;
  const [trackNote, trackNoteBrief] = useMemo(() => {
    if (aboutStorm && !tracks.length && (status === "ready" || status === "failed")) return [false, true].map((brief) => noArrivalLine(say, { tracksAt, failing, over, near, came, warned, timed, same, wasOver, lostDue, brief }));
    // The heading says it already.
    if (example || opening.storm?.here || status === "off") return [null, null];
    const line = overhead
      ? overheadLine(overhead, another, say, rain)
      : wasOver && (failing || tracksAt)
        ? lostLine(wasOver, say)
        : lostDue
          ? lostDueLine(lostDue, say)
        : tracks.length
          ? null
          : dueLine(came, { tracksAt, failing, over, near }, say);
    // "Stay indoors" never stands beside a warning that tells people to move.
    const thunder = !aboutStorm && !rain && !tellsToMove(opening.alerts);
    // One lost from sight is named first, unless another, which the page doesn't lead with, is here before it.
    const lead = opening.kind === "storm" ? opening.storm?.storm?.id : undefined;
    const lostFirst = !!lostDue && !aboutStorm && !tracks.some((l) => l.from === "arriving" && l.storm.id !== lead && l.at < lostDue);
    return [line && thunder ? `${line} ${say.t("If you hear thunder, stay indoors.")}` : line, overhead || (wasOver && (!aboutStorm || same)) ? overheadLine(overhead || "maybe", another, say, rain) : tracks.length && !lostFirst ? null : lostDue && line ? lostDueLine(lostDue, say, true) : line && overheadLine("maybe", false, say)];
  }, [aboutStorm, tracks, status, say, tracksAt, failing, over, near, came, warned, timed, same, wasOver, lostDue, another, example, opening.storm, opening.kind, opening.alerts, overhead, rain]);

  // A storm that's here now is more than that: its own line says so.
  const arrived = tracks.some((l) => l.from === "arriving" && l.minutes < 1);
  const soon = aboutStorm && !arrived && !(overhead && !another) && !(wasOver && same) && (tracks.length > 0 || status === "loading") ? anyMinute(null, t) : null;

  const refetchLocal = local.refetch;
  const refetchCanada = canadaList.refetch;
  const retry = useCallback(() => {
    void refetchLocal();
    if (inCanada) void refetchCanada();
    retryTracks();
  }, [refetchLocal, inCanada, refetchCanada, retryTracks]);

  const asking = opening.kind === "checking" || canada === "loading";
  const unanswered = !asking && !(isAnswered(opening) && canada !== "unknown");
  return {
    opening,
    known: !asking && !unanswered && opening.notice?.about !== "beside",
    asking,
    unanswered,
    checkedAt: inCanada ? theirAt : checkedAt,
    tone: opening.calm ? "sky" : "frame",
    tracks,
    unshown,
    trackStatus: status,
    tracksAsOf: asOf,
    overhead: !!overhead || wasOver > 0,
    overAt: overhead ? tracksAt : recent && !lost ? 0 : null,
    rain,
    stormOver: !!judged && !rain,
    lost: status !== "off" && !!lost,
    near: !!near,
    trackNote: trackNote ?? null,
    trackNoteBrief: trackNoteBrief ?? null,
    soon,
    marks: drawn.marks,
    marksAt: drawn.at,
    lead: opening.warning?.alert ?? null,
    place,
    around: elsewhere,
    say,
    retry,
    retrying: local.isFetching || (inCanada && canadaList.isFetching),
    forecastFresh: online && !!forecast.data && !forecast.isError && now - trueTime(forecast.dataUpdatedAt) <= 30 * 60_000,
  };
}
