"use client";

import { create } from "zustand";
import type { LatLon } from "@/lib/geo";

/** Where a storm has arrived, or where Radar read rain or snow over the place, and until when (ms) that counts. */
const useStore = create<{ at: LatLon | null; until: number }>(() => ({ at: null, until: 0 }));

/** A step on the road is the same place. */
const same = (a: LatLon | null, b: LatLon) => a != null && Math.abs(a.lat - b.lat) < 0.1 && Math.abs(a.lon - b.lon) < 0.1;

/** Of two the later counts; 0: nothing falls here any more. */
export const setOverhead = (place: LatLon, until: number) =>
  useStore.setState((s) => (!until || !same(s.at, place) || until > s.until ? { at: place, until } : s));

/**
 * Until when something may still be falling here although the storm has left the tracking, which only has those to come;
 * 0 when nothing is known of it. Nothing is asked for: Daily remembers the storms it saw arrive, Radar what it read.
 */
export const useOverhead = (place: LatLon, now: number) => useStore((s) => (same(s.at, place) && s.until > now ? s.until : 0));
