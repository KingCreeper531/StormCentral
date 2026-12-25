"use client";

import { create } from "zustand";
import type { StormMotion, WeatherAlert } from "@/lib/api/types";
import type { Rect } from "@/lib/broadcast/map-layout";
import type { Nearby, WarningsState } from "@/lib/broadcast/model";

/**
 * What the graphics over the map (AirMap) and the marks on it (AirMarks,
 * inside the map) tell each other, and the controls: the first knows which warning
 * leads and what the words cover, the second draws the outlines, the towns
 * and the estimate around them.
 */
export interface AirShared {
  lead: WeatherAlert | null;
  /** The storm's motion line and the towns named in the leading warning's text. */
  motion: StormMotion | null;
  named: readonly string[];
  warnings: readonly WeatherAlert[];
  /** Whether an empty list means there are none, for the controls. */
  state: WarningsState;
  /** What is known around the place or in the scene's view when none leads, and the scene's name; null before the picture is there. */
  nearby: Nearby | null;
  scene: string | null;
  /** The place on air by its short name; null for a place without one ("My location"). */
  place: { name: string; lat: number; lon: number } | null;
  /** Light letters: the map under them is a dark one, or satellite pictures. */
  dark: boolean;
  /** Our own estimate of the storm's way is on the map. */
  estimate: boolean;
  /** Looking back at the archive: today's storm cells have no part in it. */
  archived: boolean;
  timeZone?: string;
  /** The moment on air. */
  now: number;
  /** The picture's size in its own pixels, window pixels to one of them, what the words cover, and how far down the marks may go. */
  frame: { W: number; H: number; k: number; taken: readonly Rect[]; floor: number } | null;
}

export const NOTHING_SHARED: AirShared = { lead: null, motion: null, named: [], warnings: [], state: "loading", nearby: null, scene: null, place: null, dark: true, estimate: false, archived: false, now: 0, frame: null };
export const useAirShared = create<AirShared>()(() => NOTHING_SHARED);
