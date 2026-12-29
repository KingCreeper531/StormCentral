"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { clockIsSure, isPast, surelyPast, trueNow } from "@/lib/feeds/true-time";
import type { LatLon } from "@/lib/geo";
import { saveHere } from "@/lib/make-room";
import { NONE_MS } from "@/lib/none";
import { useAppStore } from "@/store/app-store";
import type { OpeningModel } from "./use-opening";

/** What was seen at a place. */
interface Seen {
  place: LatLon;
  /** My location's goes along on the road. Where it was first keeps its own. */
  moves?: boolean;
  /** Until when (ms) it counts that Radar read rain or snow over it. */
  until: number;
  /** When the storms arrive that Daily saw on their way, also once they have: each counts until an hour after. */
  times: number[];
  /** Those of them that are no storms, only rain or snow (lib/storm-word). */
  wet?: number[];
  /** When a strong storm was last known to be over it; 0 once a newer answer has none there. */
  over?: number;
  /** The same, whatever a newer answer said. */
  had?: number;
  /** The same, by an answer of the server that had looked at it and didn't call it mere rain. Only the minutes take it back. */
  storm?: number;
  /** When the newest list of storms was made that any tab went by here. */
  asOf: number;
}

/** The last places, the newest first. Not in the page: somebody may be on Radar when a storm arrives. */
const useStore = create<{ seen: Seen[] }>(() => ({ seen: [] }));
const PLACES = 5;

/** This near it's the same place. */
const same = (a: LatLon, b: LatLon) => Math.abs(a.lat - b.lat) < 0.1 && Math.abs(a.lon - b.lon) < 0.1;

const HOUR_MS = 3_600_000;
/** For this long after a storm was overhead no answer makes the day calm. On a day with many storms a radar lost 48 of 2,524 strong ones from one scan to the next, and 15 of those were back within 20 minutes. */
const JUST_MS = 10 * 60_000;
/** The page looks every minute, and a storm stays in the list for one after its time. */
const SOON_MS = 2 * 60_000;
/** Nothing counts longer than this: a time further off was noted while the device's clock was wrong. */
const AT_MOST_MS = 3 * HOUR_MS;
/** No page goes by a list of storms for longer than this. */
const LIST_MS = 20 * 60_000;

/** Nothing is let go of by a clock that nobody has told the right time yet: fast, it would forget a storm that is here. */
const gone = (at: number) => (clockIsSure() ? at <= trueNow() : isPast(at, trueNow()));

/** On the device too: phones load an app anew that was put away, and another tab may be at another place. */
const KEY = "stormcentral:overhead";
const sound = (s: Seen | null) => [s?.place?.lat, s?.place?.lon, s?.until, s?.asOf, ...(Array.isArray(s?.times) ? s.times : [NaN])].every(Number.isFinite);
/** What lies there; without that, or with something else in it, what this page knows. */
function kept(): Seen[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (Array.isArray(list)) return list.filter(sound);
  } catch {
    // No storage, or broken.
  }
  return useStore.getState().seen;
}

/** Changes what is known of this place alone, and lets go of what no longer counts. */
function change(place: LatLon, to: (was: Seen) => Partial<Seen>) {
  const here = { lat: place.lat, lon: place.lon };
  const gps = useAppStore.getState().location.source === "gps";
  const all = kept();
  const near = all.filter((s) => same(s.place, place));
  const own = near.find((s) => !!s.moves === gps) ?? { until: 0, times: [], asOf: 0, ...near[0], place: here, moves: gps && near.length > 0 };
  const seen = [own.moves ? { ...own, place: here } : own, ...all.filter((s) => s !== own)]
    .map((s) => (same(s.place, place) ? { ...s, ...to(s) } : s))
    .map((s) => ({ ...s, until: gone(s.until) ? 0 : s.until, over: s.over && !gone(s.over + HOUR_MS) ? s.over : 0, had: s.had && !gone(s.had + JUST_MS) ? s.had : 0, storm: s.storm && !gone(s.storm + JUST_MS) ? s.storm : 0, times: s.times.filter((at) => !gone(at + HOUR_MS)) }))
    .filter((s) => s.times.length || s.until || s.over || s.had || (s.asOf && !gone(s.asOf + LIST_MS)))
    // Those with nothing but a list don't push out one with a storm.
    .sort((a, b) => +!(a.times.length || a.until || a.over) - +!(b.times.length || b.until || b.over))
    .slice(0, PLACES);
  useStore.setState({ seen });
  try {
    // The old goes first: where there's no room for this, it would be read again as the newest.
    localStorage.removeItem(KEY);
    saveHere(KEY, JSON.stringify(seen));
  } catch {
    // Then only this page's own looks count.
  }
}

/** Radar read that something falls here, until then; 0: nothing does any more, and what was to have arrived by now is forgotten. */
export const setOverhead = (place: LatLon, until: number) => change(place, ({ times }) => ({ until, times: until ? times : times.filter((at) => !gone(at)) }));

/**
 * Daily's look at the storms that arrive here: one that is due counts for an hour. On a phone that was asleep, or with
 * Radar open, it's gone from the list by the next look, and has arrived too. `made`: when the list was, 0 without one.
 * One that a fresh list doesn't have any more has turned away. Where another tab went by a newer list, only the storms
 * of official warnings count from this one's look.
 */
export const lookAtStorms = (place: LatLon, coming: readonly { at: number; from: string; storm?: { echo?: true } }[], clock: number, made: number) => {
  // A slow clock would take one that has arrived for one that has turned away.
  const now = Math.max(clock, made);
  change(place, ({ times, asOf, wet = [] }) => {
    // A list from the future was dated by a wrong clock.
    const older = made < asOf && asOf - now < SOON_MS;
    const known = !older && now - made <= NONE_MS.cells;
    return { asOf: older ? asOf : made, wet: [...wet.filter((at) => !coming.some((s) => s.at === at)), ...coming.flatMap((s) => (s.storm?.echo ? s.at : []))].filter((at) => !gone(at + HOUR_MS)), times: [...new Set([...coming.filter((s) => !older || s.from === "warning").map((s) => s.at), ...times.filter((at) => !known || at - now < SOON_MS)])] };
  });
};

/**
 * Until when something may be falling here although the tracking doesn't have the storm: it has left it, which only has
 * those to come, or there's no answer from it, and nobody has taken back what it said. 0 when nothing is known of one.
 * Nothing is asked for: Daily remembers the storms it saw, Radar what it read.
 */
export const useOverhead = (place: LatLon, now: number) =>
  useStore(({ seen }) => {
    const ends = seen.filter((s) => same(s.place, place)).flatMap(({ until, times }) => [until, ...times.map((at) => at + HOUR_MS)]);
    // By a slow clock nothing is far off: the time is at least what the weather service's list says, and unknown without it.
    const surely = surelyPast();
    const atMost = clockIsSure() || surely !== null ? Math.max(now, Date.now() + (surely ?? -Infinity)) + AT_MOST_MS : Infinity;
    return Math.max(0, ...ends.filter((end) => end > now && end < atMost));
  });

/** The model's storms, as `lookAtStorms` wants them, and one that is here by the tracking. On Daily and on Radar: whoever has one of them open knows later what was due. */
export function useStormsSeen({ tracks, unshown, opening: { storm }, place, say: { now }, tracksAsOf, overAt, rain, stormOver }: OpeningModel) {
  useEffect(() => {
    const coming = [...tracks, ...unshown, ...(storm ? [storm] : [])].filter((s) => s.from !== "passing" && !("passes" in s && s.passes));
    lookAtStorms(place, coming, now, tracksAsOf);
    // Only an answer about now takes it away again, and none that is older than what another tab went by.
    if (overAt != null) change(place, ({ until, over, asOf, storm: was }) => (overAt ? { until: Math.max(until, now + HOUR_MS), over: rain ? 0 : overAt, had: overAt, storm: stormOver ? overAt : was } : { over: tracksAsOf < asOf ? over : 0 }));
  }, [tracks, unshown, storm, place, now, tracksAsOf, overAt, rain, stormOver]);
}

/** When a storm that Daily or Radar saw on its way was due here, the last one whose time has passed; 0 for none (lib/opening `noArrivalLine`). */
export const useCame = (place: LatLon, now: number) => useStore(({ seen }) => Math.max(0, ...seen.filter((s) => same(s.place, place)).flatMap((s) => s.times.filter((at) => !s.wet?.includes(at))).filter((at) => at <= now)));

/** When a strong storm was last known to be over the place, within the last hour and with no answer since that has none there; 0 for none. */
export const useWasOver = (place: LatLon, now: number) => useStore(({ seen }) => Math.max(0, ...seen.filter((s) => same(s.place, place)).map((s) => s.over ?? 0).filter((at) => now - at < HOUR_MS)));

/** A strong storm was overhead some minutes ago, by any answer. `storm`: one that wasn't mere rain. */
export const useJustHere = (place: LatLon, now: number, by: "had" | "storm" = "had") => useStore(({ seen }) => seen.some((s) => same(s.place, place) && !!s[by] && now - s[by] < JUST_MS));
