"use client";

import { create } from "zustand";
import { clockIsSure, isPast, trueNow } from "@/lib/feeds/true-time";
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
  /** When the newest list of storms was made that any tab went by here. */
  asOf: number;
}

/** The last places, the newest first. Not in the page: somebody may be on Radar when a storm arrives. */
export const useStore = create<{ seen: Seen[] }>(() => ({ seen: [] }));
const PLACES = 5;

/** This near it's the same place. */
export const same = (a: LatLon, b: LatLon) => Math.abs(a.lat - b.lat) < 0.1 && Math.abs(a.lon - b.lon) < 0.1;

export const HOUR_MS = 3_600_000;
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
export function change(place: LatLon, to: (was: Seen) => Partial<Seen>) {
  const here = { lat: place.lat, lon: place.lon };
  const gps = useAppStore.getState().location.source === "gps";
  const all = kept();
  const near = all.filter((s) => same(s.place, place));
  const own = near.find((s) => !!s.moves === gps) ?? { until: 0, times: [], asOf: 0, ...near[0], place: here, moves: gps && near.length > 0 };
  const seen = [own.moves ? { ...own, place: here } : own, ...all.filter((s) => s !== own)]
    .map((s) => (same(s.place, place) ? { ...s, ...to(s) } : s))
    .map((s) => ({ ...s, until: gone(s.until) ? 0 : s.until, times: s.times.filter((at) => !gone(at + HOUR_MS)) }))
    .filter((s) => s.times.length || s.until || (s.asOf && !gone(s.asOf + LIST_MS)))
    // Those with nothing but a list don't push out one with a storm.
    .sort((a, b) => +!(a.times.length || a.until) - +!(b.times.length || b.until))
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

/** When a storm that Daily saw on its way was due here, the last one whose time has passed; 0 for none (lib/opening `noArrivalLine`). */
export const useCame = (place: LatLon, now: number) => useStore(({ seen }) => Math.max(0, ...seen.filter((s) => same(s.place, place)).flatMap((s) => s.times).filter((at) => at <= now)));
