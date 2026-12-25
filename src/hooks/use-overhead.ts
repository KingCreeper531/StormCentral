"use client";

import { create } from "zustand";
import { clockIsSure, isPast, surelyPast, trueNow } from "@/lib/feeds/true-time";
import type { LatLon } from "@/lib/geo";
import { saveHere } from "@/lib/make-room";
import { useAppStore } from "@/store/app-store";

/** What was seen at a place. */
interface Seen {
  place: LatLon;
  /** My location's goes along on the road. Where it was first keeps its own. */
  moves?: boolean;
  /** Until when (ms) it counts that Radar read rain or snow over it. */
  until: number;
  /** When the storms arrive that Daily saw on their way, also once they have: each counts until an hour after. */
  times: number[];
}

/** The last places, the newest first. Not in the page: somebody may be on Radar when a storm arrives. */
const useStore = create<{ seen: Seen[] }>(() => ({ seen: [] }));
const PLACES = 5;

/** This near it's the same place. */
const same = (a: LatLon, b: LatLon) => Math.abs(a.lat - b.lat) < 0.1 && Math.abs(a.lon - b.lon) < 0.1;

const HOUR_MS = 3_600_000;
/** The page looks every minute, and a storm stays in the list for one after its time. */
const SOON_MS = 2 * 60_000;
/** Nothing counts longer than this: a time further off was noted while the device's clock was wrong. */
const AT_MOST_MS = 3 * HOUR_MS;

/** Nothing is let go of by a clock that nobody has told the right time yet: fast, it would forget a storm that is here. */
const gone = (at: number) => (clockIsSure() ? at <= trueNow() : isPast(at, trueNow()));

/** On the device too: phones load an app anew that was put away, and another tab may be at another place. */
const KEY = "stormcentral:overhead";
const sound = (s: Seen | null) => [s?.place?.lat, s?.place?.lon, s?.until, ...(Array.isArray(s?.times) ? s.times : [NaN])].every(Number.isFinite);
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
  const own = near.find((s) => !!s.moves === gps) ?? { until: 0, times: [], ...near[0], place: here, moves: gps && near.length > 0 };
  const seen = [own.moves ? { ...own, place: here } : own, ...all.filter((s) => s !== own)]
    .map((s) => (same(s.place, place) ? { ...s, ...to(s) } : s))
    .map((s) => ({ ...s, times: s.times.filter((at) => !gone(at + HOUR_MS)) }))
    .filter((s) => s.times.length || (s.until && !gone(s.until)))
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
 * Daily's look at the times storms arrive here: one that is due counts for an hour. On a phone that was asleep, or with
 * Radar open, it's gone from the list by the next look, and has arrived too. `known`: the list could be had, so one that
 * isn't in it any more has turned away. `now`: at least when that list was made, or a slow clock takes one that has
 * arrived for one that has turned away.
 */
export const lookAtStorms = (place: LatLon, coming: readonly number[], now: number, known: boolean) =>
  change(place, ({ times }) => ({ times: [...new Set([...coming, ...times.filter((at) => !known || at - now < SOON_MS)])] }));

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
