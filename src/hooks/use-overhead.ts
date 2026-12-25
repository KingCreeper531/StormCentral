"use client";

import { create } from "zustand";
import { trueNow } from "@/lib/feeds/true-time";
import type { LatLon } from "@/lib/geo";

/** Where a storm has arrived, or where Radar read rain or snow over the place, and until when (ms) that counts. */
const useStore = create<{ at: LatLon | null; until: number; /** When a storm of the tracking got here (ms), 0 for none. */ came: number }>(() => ({ at: null, until: 0, came: 0 }));

/** A step on the road is the same place. */
const same = (a: LatLon | null, b: LatLon) => a != null && Math.abs(a.lat - b.lat) < 0.1 && Math.abs(a.lon - b.lon) < 0.1;

/** The storms still to come at Daily's last look at a place. Not in the page: somebody may be on Radar when one arrives. */
let due: { place: LatLon; times: number[] } | null = null;

/** Phones load an app anew that was put away: both are kept on the device too, for as long as they count. */
const KEY = "stormcentral:overhead";
let read = false;
function restore() {
  if (read) return;
  read = true;
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as { at: LatLon | null; until: number; came?: number; due: typeof due } | null;
    due = kept?.due?.times.length ? kept.due : null;
    if (kept && kept.until > trueNow()) useStore.setState({ at: kept.at, until: kept.until, came: kept.came ?? 0 });
  } catch {
    // No storage, or something else in it: then only this page's own looks count.
  }
}
function keep() {
  const { at, until, came } = useStore.getState();
  try {
    if (due?.times.length || until > trueNow()) localStorage.setItem(KEY, JSON.stringify({ at, until, came, due }));
    else localStorage.removeItem(KEY);
  } catch {
    // As above.
  }
}

/** Of two the later counts; 0: nothing falls here any more, and what was to have arrived by now is forgotten. */
export function setOverhead(place: LatLon, until: number, came = 0) {
  restore();
  if (!until && due) due.times = due.times.filter((at) => at > trueNow());
  useStore.setState((s) => {
    if (!until || !same(s.at, place)) return { at: place, until, came };
    return { at: until > s.until ? place : s.at, until: Math.max(until, s.until), came: Math.max(came, s.came) };
  });
  keep();
}

const HOUR_MS = 3_600_000;
/** The page looks every minute, and a storm stays in the list for one after its time. */
const SOON_MS = 2 * 60_000;
/**
 * Daily's look at the times storms arrive here: one that is due counts for an hour. On a phone that was asleep, or with
 * Radar open, it's gone from the list by the next look, and has arrived too. `known`: the list could be had, so one that
 * isn't in it any more has turned away.
 */
export function lookAtStorms(place: LatLon, times: readonly number[], now: number, known: boolean) {
  restore();
  const before = due && same(due.place, place) ? due.times : [];
  const all = [...new Set([...before, ...times])];
  const arrived = Math.max(0, ...all.filter((at) => at - now < SOON_MS));
  due = { place, times: (known ? [...times] : all).filter((at) => at - now >= SOON_MS) };
  if (arrived) setOverhead(place, arrived + HOUR_MS, arrived);
  else keep();
}

/**
 * Until when something may still be falling here although the storm has left the tracking, which only has those to come;
 * 0 when nothing is known of it. Nothing is asked for: Daily remembers the storms it saw arrive, Radar what it read.
 */
export const useOverhead = (place: LatLon, now: number) => useStore((s) => (same(s.at, place) && s.until > now ? s.until : 0));

/** When a storm got here that has left the tracking since, 0 for none (lib/opening `noArrivalLine`). */
export const useCame = (place: LatLon) => useStore((s) => (same(s.at, place) ? s.came : 0));
