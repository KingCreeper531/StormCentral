/**
 * Pure playback rules for the radar loop (the React hook just drives a clock).
 */

import type { RadarFrame } from "./frames";
import { pictureCovers } from "./nowcast-view";

export { SPEEDS, type Speed } from "../setting-values";

export const BASE_FRAME_MS = 450;
/** A loop that waits for its next frame looks this often whether it's in. */
export const LOOK_AGAIN_MS = 100;
/** The newest frame is held longer so the eye can register "now". */
export const LAST_FRAME_DWELL = 3.2;

export function frameDelayMs(index: number, total: number, speed: number): number {
  const base = BASE_FRAME_MS / speed;
  return index === total - 1 ? base * LAST_FRAME_DWELL : base;
}

/**
 * Next index to display when playing forward. Unbuffered frames are skipped
 * *only* if they're older than the newest buffered frame — we never jump
 * past the frame we're waiting on at the loop tail, which would make the
 * loop appear to "skip" in time. Frames whose pictures `failed` are passed
 * over: there's nothing to wait for, and empty they'd look like clear sky.
 * The first `live` frames are scans; what's forecast after them isn't waited for.
 * From before `until` (playableUntil) it starts over instead of going past it.
 * Returns `current` if nothing ahead is ready (i.e. buffering).
 */
export function nextPlayableIndex(current: number, ready: readonly boolean[], failed: readonly boolean[] = [], live = ready.length, until = ready.length): number {
  const n = ready.length;
  const newestReady = ready.lastIndexOf(true);
  const pending = ready.filter((_, i) => i > newestReady && !failed[i]).length;
  for (let step = 1; step <= n; step++) {
    const i = (current + step) % n;
    if (current < until && i >= until) continue;
    if (ready[i]) return i;
    // The newest scan has just arrived: wait for it rather than wrap past it. With more than that still to come
    // (a loop that's only starting to load, or its forecast), play what's there.
    if (i < live && i > newestReady && !failed[i] && pending === 1) return current;
  }
  return current;
}

/** How far a loop plays by itself: up to now, or through our own next hour. The frames after that only show when somebody picks one. */
export type PlaysTo = "now" | "hour";
/** How many of the frames that is; all of them without `to`. */
export function framesTo(frames: readonly Pick<RadarFrame, "forecast" | "nowcast">[], to: PlaysTo | null): number {
  const past = to ? frames.findIndex((f) => f.forecast && (to === "now" || !f.nowcast)) : -1;
  return past < 0 ? frames.length : past;
}

/** The next index in a loop that plays its first `end` frames only: from a later one that was picked, back to them. */
export function nextIndexTo(end: number, current: number, ready: readonly boolean[], failed: readonly boolean[], live: number): number {
  const next = nextPlayableIndex(Math.min(current, end - 1), ready.slice(0, end), failed.slice(0, end), Math.min(live, end));
  return ready[next] ? next : current;
}

/**
 * How far the loop goes: up to the model while our estimate, which lies before it, is still to come (`coming`: its first
 * pictures; not `ready`: those for where the map has gone). Past it, the hour it covers would be skipped.
 */
export function playableUntil(frames: readonly Pick<RadarFrame, "forecast" | "nowcast">[], { ready, failed }: { ready: readonly boolean[]; failed: readonly boolean[] }, coming: boolean): number {
  const model = frames.findIndex((f) => f.forecast && !f.nowcast);
  return model >= 0 && (coming || frames.some((f, i) => f.nowcast && !ready[i] && !failed[i])) ? model : frames.length;
}

export function stepIndex(current: number, delta: number, total: number): number {
  if (total === 0) return 0;
  return (((current + delta) % total) + total) % total;
}

/** Nobody has touched a paused loop for this long: they've left it, and what they come back to should be today's radar. */
export const LEFT_MS = 5 * 60_000;

/** A loop's frames for `placeAfterUpdate`: a key for each, and how many of them are scans (the forecast comes after). */
export interface LoopFrames {
  keys: readonly (string | number)[];
  live: number;
}

/** Where a loop stands. */
export interface LoopPlace {
  index: number;
  /** It goes on to the newest scan as soon as that one's pictures are in. Until then this one stays, with its own time. */
  next: boolean;
}

/**
 * Where a loop stands once its list of frames has changed: still on the same
 * scan, or on the newest one if that scan is gone. Standing still on the newest
 * scan means the newest, so it goes on when a newer one comes in. So does a
 * loop paused on an older scan that has been `left` alone: that scan can stay
 * in the list for an hour or two, and it mustn't stay on the map as long.
 * One that `stays` has others watching: it goes on when the presenter says so.
 * From a forecast that is made anew with a new scan it goes by way of the
 * newest scan there was: the new one's pictures have yet to come.
 */
export function placeAfterUpdate(before: LoopFrames, place: LoopPlace, after: LoopFrames, { playing, left, stays = false }: { playing: boolean; left: boolean; stays?: boolean }): LoopPlace {
  const newest = Math.max(0, after.live - 1);
  const key = before.keys[place.index];
  const same = key === undefined ? -1 : after.keys.indexOf(key);
  if (same < 0) {
    const had = place.index < before.live ? -1 : after.keys.slice(0, after.live).findLastIndex((k) => before.keys.includes(k));
    return had < 0 || had === newest ? { index: newest, next: false } : { index: had, next: !playing };
  }
  if (playing || stays || same >= newest) return { index: same, next: false };
  const newer = after.keys[newest] !== before.keys[before.live - 1];
  return { index: same, next: place.next || place.index === before.live - 1 || (left && newer) };
}

/** Where a playing loop goes on when the map has moved past the edge of the picture it shows (future radar): the newest scan. Otherwise where it is. */
export function placeOffPicture(frames: readonly Pick<RadarFrame, "image" | "forecast">[], index: number, view: () => readonly [number, number, number, number]): number {
  const image = frames[index]?.image;
  if (!image || !frames[index]!.forecast || pictureCovers(image.coordinates, view())) return index;
  const newest = frames.findLastIndex((f) => !f.forecast);
  return newest < 0 ? index : newest;
}

/** Whether the newest scan's pictures are in, so that a place waiting for them (`next`) can go on to it. */
export const newestIsIn = ({ keys, live }: LoopFrames, ready: readonly boolean[]): boolean => ready.length === keys.length && !!ready[live - 1];

/** Crossfade must finish well inside one frame or frames visibly double-expose. */
export function crossfadeFor(speed: number, enabled: boolean): number {
  if (!enabled) return 0;
  return Math.round(Math.min(220, (BASE_FRAME_MS / speed) * 0.45));
}
