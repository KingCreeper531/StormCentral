"use client";

import { clockIsSure, surelyPast } from "@/lib/feeds/true-time";
import type { LatLon } from "@/lib/geo";
import { NONE_MS } from "@/lib/none";
import { change, HOUR_MS, same, useStore } from "./use-overhead";

/** The page looks every minute, and a storm stays in the list for one after its time. */
const SOON_MS = 2 * 60_000;
/** Nothing counts longer than this: a time further off was noted while the device's clock was wrong. */
const AT_MOST_MS = 3 * HOUR_MS;

/**
 * Daily's look at the storms that arrive here: one that is due counts for an hour. On a phone that was asleep, or with
 * Radar open, it's gone from the list by the next look, and has arrived too. `made`: when the list was, 0 without one.
 * One that a fresh list doesn't have any more has turned away. Where another tab went by a newer list, only the storms
 * of official warnings count from this one's look.
 */
export const lookAtStorms = (place: LatLon, coming: readonly { at: number; from: string }[], clock: number, made: number) => {
  // A slow clock would take one that has arrived for one that has turned away.
  const now = Math.max(clock, made);
  change(place, ({ times, asOf }) => {
    // A list from the future was dated by a wrong clock.
    const older = made < asOf && asOf - now < SOON_MS;
    const known = !older && now - made <= NONE_MS.cells;
    return { asOf: older ? asOf : made, times: [...new Set([...coming.filter((s) => !older || s.from === "warning").map((s) => s.at), ...times.filter((at) => !known || at - now < SOON_MS)])] };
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
