/**
 * What may be said of an ordinary storm on its way: one that is told for its rain alone, with no hail, no rotation and
 * no official warning. Counted (branch tornado-together, tools/arrival/RESULT.md: 240 moments of 2021 and 2022, 7,371
 * places told "11 min: heavy rain here, about 2:28 AM"):
 * - Rain is there within 10 minutes of that time at 93 of 100, for lines of up to 15 minutes. Heavy rain, by the app's own
 *   word on the map (50 dBZ), at 4 to 6. So it's a storm with rain near the place, and how hard isn't promised.
 * - Where moderate rain came, it came within 10 minutes of the time told at 78 and 77 of 100 up to 15 minutes ahead, at 60
 *   and 61 from 16 to 30, at 44 and 50 beyond. So a minute and a clock time are said up to 15 minutes. From 16 on it's
 *   "within the hour": rain is there by 60 minutes at 89 and 90 of 100.
 * - The first light rain comes sooner than told, by 9 minutes in the middle for lines of 16 to 30 minutes: 8 in 10 lie
 *   between 21 minutes sooner and 9 later (1,863 lines), and at 55 of 100 places it rained already. So up to 30 minutes
 *   it's "within the hour, maybe soon", and no number for how much sooner.
 * Hail, rotation and warned storms weren't counted: their words and times stay as they are.
 */
import { stormWarned } from "./rotation-rule";
import type { Forecast } from "./api/forecast-shape";
import type { WeatherAlert } from "./api/types";
import { isStorm } from "./day-chance";
import type { AirportNow } from "./aviation/now";
import { haversineKm, type LatLon } from "./geo";
import type { IncomingStorm } from "./storm-eta";
import { stormPosition } from "./storm-position";

type Warning = Pick<WeatherAlert, "event" | "geometry" | "source" | "ends" | "expires">;

/** Under so many dBZ rain alone is weak (`officialNow` in lib/opening has the count). */
const WEAK_DBZ = 45;
/** Whether all of these are. To be asked of everything on its way, not of the few that are told: a strong one can come behind five weak ones. */
export const allWeak = (storms: readonly (Parameters<typeof rainKind>[0])[]): boolean => storms.every((s) => rainKind(s) && s.maxDbz != null && s.maxDbz < WEAK_DBZ);

/** Up to this many minutes ahead a storm's minutes hold. */
export const MINUTES_HOLD = 15;

/** Hail from here on is named (inches). */
const HAIL_IN = 0.5;
/** Nor is one whose hail nobody could look for "only rain", when it's as strong as those that have some (lib/feeds/hail-unseen). */
const LIKE_HAIL_DBZ = 58;

/** By what the radar sees in it. The official warnings are asked apart (`onlyRainAt`). */
export const rainKind = (s: Pick<IncomingStorm, "level" | "maxHailIn" | "maxDbz" | "tvs"> & Pick<Partial<IncomingStorm>, "turns" | "hailUnseen">): boolean =>
  s.level < 2 && !s.tvs && !s.turns && (s.maxHailIn ?? 0) < HAIL_IN && !(s.hailUnseen && (s.maxDbz ?? 0) >= LIKE_HAIL_DBZ);

/**
 * Whether it's known that no official warning for a storm holds at a spot. Only then may its words be smaller: a warned
 * storm half an hour off read as rain sometime in the hour while the list was still loading. `known`: the list that
 * counts there is here and recent, near Canada its own too.
 */
export function unwarned(warnings: readonly Warning[], now: number, known: (at: LatLon) => boolean): (at: LatLon) => boolean {
  const { inside } = stormWarned(warnings, now, true);
  return (at) => known(at) && !inside(at);
}

/**
 * Whether a storm on its way to `place` is told for its rain alone, with these warnings for storms in effect. Until the
 * lists are known it's as our server said, which asked for them itself.
 */
export function onlyRainAt(place: LatLon, warnings: readonly Warning[], now: number, known: (at: LatLon) => boolean): (s: IncomingStorm) => boolean {
  const { inside } = stormWarned(warnings, now, true);
  const free = unwarned(warnings, now, known);
  const [here, freeHere] = [inside(place), free(place)];
  return (s) => {
    if (here || !rainKind(s)) return false;
    const at = stormPosition(s, place, now);
    return (freeHere && free(at)) || (!!s.onlyRain && !inside(at));
  };
}

/** Of those whose minutes don't hold: up to here it's "within the hour, maybe soon". */
export const maybeSoon = (minutes: number): boolean => minutes <= 30;

/** Its minutes don't hold: "within the hour". */
export const isVague = (s: { onlyRain?: true }, minutes: number): boolean => !!s.onlyRain && minutes > MINUTES_HOLD;

/**
 * So long an airport's report says what goes on there: until the next one is here, which is made every hour and comes some
 * minutes late. Otherwise the page would change its lead for these minutes, every hour. Where rain or snow fell in cold
 * weather, it did an hour later too in 74 of 100 reports (71 to 77; 7,926 on 81 of the days of cold-rain-lead-count).
 */
const REPORT_MS = 75 * 60_000;
/** The airports with such a report, this near a place. */
const reporting = (airports: readonly AirportNow[] | undefined, place: LatLon, now: number, km: number) => (airports ?? []).filter((a) => haversineKm(place, a) <= km && Math.abs(now - a.at) <= REPORT_MS);

/**
 * Thunder at an airport within earshot (10 miles), or a thunderstorm by the place's own forecast from the last hour to the
 * one after an arrival: beside that no storm is called rain or snow. An hour's code stands at its end.
 */
export const thundery = (f: Forecast | undefined, airports: readonly AirportNow[] | undefined, place: LatLon, now: number): boolean =>
  reporting(airports, place, now, 16.1).some((a) => a.falls.includes("TS")) || isStorm(f?.current?.code) || !!f?.hourly?.time.some((s, i) => Math.abs(s * 1000 - now - 3_600_000) <= 2 * 3_600_000 && isStorm(f.hourly.code[i]));

/**
 * Whether rain or snow falls at a place already, by the nearest airport's report: within 20 km, up to 75 minutes old and at
 * about its height (`elevM`). Undefined without one: then nothing is known. Where winter rain or snow was told to be on
 * its way, it fell already at 72 of 100 places by radar and at 77 by the airports, against 4 and 19 without that
 * sentence, and a warning came there within the hour no more often than elsewhere (`officialNow` in lib/opening).
 */
export function fallsAlready(airports: readonly AirportNow[] | undefined, place: LatLon, elevM: number | null | undefined, now: number): boolean | undefined {
  const km = (a: LatLon) => haversineKm(place, a);
  const near = reporting(airports, place, now, 20)
    .filter((a) => !(elevM && a.elevM != null && Math.abs(a.elevM - elevM) > 500))
    .sort((a, b) => km(a) - km(b))[0];
  // With thunder or hail it's never "only raining", also from further off than thunder is heard.
  return near && /(DZ|RA|SN|SG|IC|PL|UP)( |$)/.test(near.falls) && !/GR|GS|TS/.test(near.falls);
}
