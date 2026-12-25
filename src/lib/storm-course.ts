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
import { neighboursInReach } from "./abroad";
import { isClear, placeNow, stormWarned } from "./rotation-rule";
import type { NearAlert } from "./abroad";
import type { StormCell } from "./feeds/storm-cells";
import { CELL_OLD_MS, cellEta, cellHeading } from "./feeds/cell-track";
import { bearingDeg, compassWord, destination, haversineKm, type LatLon } from "./geo";
import type { Translator } from "./i18n/core";
import { CORRIDOR_KM, OVER_KM, PASS_KM } from "./storm-eta";
import { toCover, warningKind } from "./warning-advice";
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
  | { kind: "toward" | "toward-late" | "over" | "closest" | "near" | "away" | "slow" | "unknown" | "old" }
  | { kind: "pass" | "pass-late"; /** How far from the place it's closest, and on which side of it; and in how many minutes from now, below 0 once it was. */ missKm: number; sideDeg: number; minutes: number };

/** Null for a storm too far away to ask. */
export function stormCourse(c: Pick<StormCell, "lat" | "lon" | "time" | "motion">, p: LatLon, now: number): StormCourse | null {
  if (haversineKm(c, p) > REACH_KM) return null;
  // Without a new list nobody has seen it since, and the clock alone would let it come, pass and go away.
  if (now - Date.parse(c.time) > CELL_OLD_MS) return { kind: "old" };
  if (!c.motion) return { kind: haversineKm(c, p) <= OVER_KM ? "over" : "unknown" };
  const heading = cellHeading(c.motion);
  const kmPerMin = (c.motion.speedKt * 1.852) / 60;
  const at = destination(c, heading, (kmPerMin * Math.max(0, now - Date.parse(c.time) || 0)) / 60_000);
  const km = haversineKm(at, p);
  // A slow one right overhead has its rain here already, whenever its middle comes: those are the storms that flood.
  if (km <= OVER_KM && c.motion.speedKt < SLOW_KT) return { kind: "over" };
  if (cellEta(c, p, { now, corridorKm: CORRIDOR_KM }) != null) return { kind: "toward" };
  const off = ((bearingDeg(at, p) - heading) * Math.PI) / 180;
  const along = km * Math.cos(off);
  const missKm = Math.abs(km * Math.sin(off));
  if (km <= OVER_KM) return { kind: "over" };
  // The page still says "Arriving now", or that it passes, for the minute after.
  if (along < 0 && -along <= kmPerMin && missKm <= PASS_KM) return { kind: "closest" };
  // The page tells of a rotating one that passes this near, however slow it is: then so does its card. (Followed past the place, 88% of slow ones kept within 5 miles of the distance told.)
  if (c.motion.speedKt < SLOW_KT && cellEta(c, p, { now, corridorKm: PASS_KM }) == null) return { kind: "slow" };
  // One that never comes near is told by where the radar saw it, until the next scan: by the clock alone "passes 121 mi
  // southeast of you" became "moving away" within seconds, two answers from one scan.
  const scan = missKm > PASS_KM ? c : at;
  const from = haversineKm(scan, p);
  const turn = ((bearingDeg(scan, p) - heading) * Math.PI) / 180;
  const ahead = from * Math.cos(turn);
  if (ahead < 0) return { kind: from <= NEAR_KM ? "near" : "away" };
  // Within the corridor and inside the hour it has an arrival, which was told above.
  if (missKm <= CORRIDOR_KM) return { kind: "toward-late" };
  return { kind: ahead / kmPerMin > 60 ? "pass-late" : "pass", missKm: Math.abs(from * Math.sin(turn)), sideDeg: bearingDeg(p, destination(scan, heading, ahead)), minutes: along / kmPerMin };
}

/** The course in words (`seen`: the time of its scan), and whether they need the note that it's about this storm only. */
export function courseWords(c: StormCourse, t: Translator, distance: (km: number) => string, seen: string): { line: string; note: boolean } {
  switch (c.kind) {
    case "toward":
      // The minutes under it have their own "if it holds its course".
      return { line: t("Coming toward you"), note: false };
    case "toward-late":
      return { line: t("Moving toward you, more than an hour away"), note: true };
    case "over":
      return { line: t("Over you or right beside you now"), note: false };
    case "closest":
      return { line: t("At its closest to you now"), note: false };
    case "near":
      return { line: t("Near you now, moving away"), note: true };
    case "away":
      return { line: t("Moving away from you"), note: true };
    case "slow":
      return { line: t("Moving slowly: where it goes isn't certain"), note: false };
    case "old":
      return { line: t("Last seen at {time}. Where it is now isn't known.", { time: seen }), note: false };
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

/** Nearer to a warning's outline than this (2 miles), a place is at its edge: a phone's position can be off by that much. */
export const EDGE_KM = 3.2;

/**
 * Which warning for a storm holds for the place ("here"), or right beside it: a tornado's (or one of extreme wind, where
 * people take cover too), another storm's, or it isn't known whether there is one.
 */
export type Warned = "here" | "tornado" | "storm" | "unknown" | null;
export function warnedAt(near: readonly Pick<NearAlert, "alert" | "distanceKm">[], known: boolean): Warned {
  const kinds = near.filter((x) => x.distanceKm <= EDGE_KM).map((x) => warningKind(x.alert));
  if (near.some((x) => x.distanceKm === 0 && toCover(x.alert))) return "here";
  if (kinds.some((k) => k === "tornado" || k === "wind")) return "tornado";
  if (kinds.some((k) => k === "thunderstorm" || k === "marine")) return "storm";
  return known ? null : "unknown";
}

/** This near to Canada (km), its list would have to be asked too, which no card does. */
const CANADA_KM = 10;
/** What a storm's card may say of its rotation: "calm" only when it's known (`known`: the list is here and recent) that no official warning for a storm holds at it or right beside it, "warned" where one holds at it, null else. */
export type AtStorm = "calm" | "warned" | null;
export function atStorm(c: StormCell, warnings: Parameters<typeof stormWarned>[0], now: number, known: boolean): AtStorm {
  const warned = stormWarned(warnings, now, known && !neighboursInReach(c, CANADA_KM).canada);
  return warned.inside(placeNow(c, now)) ? "warned" : isClear(c, now, warned) ? "calm" : null;
}

/** Words that calm: not while a storm's warning holds for the place, or may. */
const calms = (c: StormCourse) => c.kind === "toward-late" || c.kind === "near" || c.kind === "away" || c.kind === "pass" || c.kind === "pass-late";

/** What the card may say of the course: under a tornado warning nothing, under another storm's nothing that calms. */
export const courseUnder = (c: StormCourse | null, warned: Warned) => (c && (warned === "here" || warned === "tornado" || (warned && calms(c))) ? null : c);

export const COURSE_NOTE = "By its motion now, and for this storm only. Storms turn, and new ones form.";

/** How long ago (minutes) a storm that goes away may have left the place, by its motion now: farther back that says little. */
const LEFT_MIN = 30;
export const ANOTHER_NOTE = "Another storm can follow within the next two hours.";
/**
 * Whether the card of a storm that goes away says that another can follow: it has large hail and came within 6 miles, by
 * its motion now, and no other one on the list is on its way (that one's own card tells it). Counted on 967 days opened
 * once: another storm with large hail came within two hours at 6 of 100 such places, and 7 of 10 of those had no hail on
 * the list yet when the first had gone (branch question-second-storm). No number: it would sound like an all-clear.
 */
export function anotherCanFollow(c: Pick<StormCell, "id" | "lat" | "lon" | "time" | "motion" | "maxHailIn">, p: LatLon, now: number, cells: readonly StormCell[]): boolean {
  const kind = stormCourse(c, p, now)?.kind;
  if ((kind !== "near" && kind !== "away") || !c.motion || (c.maxHailIn ?? 0) < 1) return false;
  const kmPerMin = (c.motion.speedKt * 1.852) / 60;
  const km = haversineKm(c, p);
  const off = ((bearingDeg(p, c) - cellHeading(c.motion)) * Math.PI) / 180;
  const missKm = Math.abs(km * Math.sin(off));
  if (km <= CORRIDOR_KM || missKm > CORRIDOR_KM || (km * Math.cos(off) - Math.sqrt(CORRIDOR_KM ** 2 - missKm ** 2)) / kmPerMin > LEFT_MIN) return false;
  return !cells.some((x) => {
    if (x.id === c.id) return false;
    const other = stormCourse(x, p, now);
    return other?.kind === "toward" || other?.kind === "toward-late" || other?.kind === "over" || other?.kind === "closest" || (other?.kind === "pass" && other.missKm <= CORRIDOR_KM);
  });
}
