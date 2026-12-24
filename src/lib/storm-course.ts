/**
 * Whether a radar storm cell comes to a place, in one line. From the same motion and place as the minutes of its arrival
 * (`cellEta`), so the two can't contradict each other.
 *
 * Counted on 24 storm days (2022 to 2026, 720,000 storms and made-up places for each half, 5 to 60 miles apart), with
 * the words fixed after the first 12. On the other 12, of the storms still followed 45 minutes later: "Moving away"
 * came within 10 miles 2 times in 1,000, "Coming toward you" 91 times in 100, and one that passes did so within 5 miles
 * of the distance told 84 times in 100, on the side told 99 times. But where one was moving away, another strong storm
 * came within 10 miles in that hour 1 time in 3: the words are about this storm only, and say so.
 */
import type { StormCell } from "./feeds/storm-cells";
import { cellEta, cellHeading } from "./feeds/storm-parse";
import { bearingDeg, compassWord, destination, haversineKm, type LatLon } from "./geo";
import type { Translator } from "./i18n/core";
import { CORRIDOR_KM } from "./storm-eta";
import { atSide } from "./weather/say-time";

/** Slower than this (knots), where a storm goes isn't certain: of those that seemed to go away, 1 in 5 came 2 miles closer. */
const SLOW_KT = 10;
/** Nearer than this (15 miles), one that goes away is still near: 1 in 10 was within 10 miles once more. */
const NEAR_KM = 24;
/** Up to 10 miles off, "passes close by": 1 in 4 came right over the place. */
const CLOSE_KM = 16;
/** Not counted farther out than 150 miles, and nobody there asks. */
const REACH_KM = 240;

export type StormCourse =
  | { kind: "toward" | "toward-late" | "near" | "away" | "slow" | "unknown" }
  | { kind: "pass" | "pass-late"; /** How far from the place it's closest, and on which side of it. */ missKm: number; sideDeg: number };

/** Null for a storm too far away to ask. */
export function stormCourse(c: Pick<StormCell, "lat" | "lon" | "time" | "motion">, p: LatLon, now: number): StormCourse | null {
  if (haversineKm(c, p) > REACH_KM) return null;
  if (!c.motion) return { kind: "unknown" };
  if (cellEta(c, p, { now, corridorKm: CORRIDOR_KM }) != null) return { kind: "toward" };
  if (c.motion.speedKt < SLOW_KT) return { kind: "slow" };
  const heading = cellHeading(c.motion);
  const kmPerMin = (c.motion.speedKt * 1.852) / 60;
  const at = destination(c, heading, (kmPerMin * Math.max(0, now - Date.parse(c.time) || 0)) / 60_000);
  const km = haversineKm(at, p);
  const off = ((bearingDeg(at, p) - heading) * Math.PI) / 180;
  const along = km * Math.cos(off);
  if (along < 0) return { kind: km <= NEAR_KM ? "near" : "away" };
  const late = along / kmPerMin > 60;
  const missKm = Math.abs(km * Math.sin(off));
  // Within the corridor and inside the hour it has an arrival, which was told above.
  if (missKm <= CORRIDOR_KM) return { kind: "toward-late" };
  return { kind: late ? "pass-late" : "pass", missKm, sideDeg: bearingDeg(p, destination(at, heading, along)) };
}

/** The course in words, and whether they need the note that it's about this storm only. */
export function courseWords(c: StormCourse, t: Translator, distance: (km: number) => string): { line: string; note: boolean } {
  switch (c.kind) {
    case "toward":
      // The minutes under it have their own "if it holds its course".
      return { line: t("Coming toward you"), note: false };
    case "toward-late":
      return { line: t("Moving toward you, more than an hour away"), note: true };
    case "near":
      return { line: t("Near you now, moving away"), note: true };
    case "away":
      return { line: t("Moving away from you"), note: true };
    case "slow":
      return { line: t("Moving slowly: where it goes isn't certain"), note: false };
    case "unknown":
      return { line: t("Which way it moves isn't known yet"), note: false };
    default: {
      const side = atSide(t(compassWord(c.sideDeg)), t);
      if (c.kind === "pass-late") return { line: t("On course to pass {side} of you, in more than an hour", { side }), note: true };
      const vars = { distance: distance(c.missKm), side };
      return { line: c.missKm <= CLOSE_KM ? t("Passes close by, about {distance} {side} of you", vars) : t("Passes about {distance} {side} of you", vars), note: true };
    }
  }
}

export const COURSE_NOTE = "By its motion now, and for this storm only. Storms turn, and new ones form.";
