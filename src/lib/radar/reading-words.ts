/** What the radar shows around a place (reading.ts), as one sentence. It speaks of the radar's picture only: it's no forecast and no all-clear. */
import { compassWord, haversineKm, type LatLon } from "../geo";
import type { Translator } from "../i18n/core";
import type { PrecipKind } from "../weather/rain-outlook";
import { roundMinutes } from "../weather/rain-outlook";
import { atSide } from "../weather/say-time";
import { areaAt, canadaInView, SEES_WELL_KM } from "./areas";
import { nearestSites } from "./site-utils";
import { AROUND_KM, TIMED_MIN, type Echo, type Reading, type Strength } from "./reading";

/** Older than this, in minutes, the picture doesn't say what's here now. */
export const OLD_MIN = 20;
/** The nearest radar has sent nothing for this long, in minutes: what's near it can be missing from the picture. Every radar sends one within ten. */
export const SILENT_MIN = 20;
/** The nearest radar of the US's own is asked whether it still sends up to here; further away only where none of Canada's sees the place as well. */
const NEAR_RADAR_KM = 200;

/**
 * Whether even the nearest radar, Canada's too, is so far away that its beam passes over most rain and snow. Counted at
 * Alaska's airports at 58 days from 2021 to 2026, four times a day: up to 200 km from a radar NOAA's picture had rain
 * over the airport at 583 of 3,131 moments when it reported rain or snow, from 200 to 300 km at 5 of 1,334. At 633 of
 * those it showed nothing at all within 60 miles.
 */
export const farFromRadar = (p: LatLon): boolean => areaAt(p, NEAR_RADAR_KM) === null;

/** The US radar whose silence can leave rain at a place out of the picture: the nearest, where the place counts as seen by it (`seenWell`). Winnipeg is seen by Canada's, 264 km from the nearest of these. */
export function radarToMiss(p: LatLon): string | null {
  const [site] = nearestSites(p, 1);
  const km = site ? haversineKm(p, site) : Infinity;
  return km <= NEAR_RADAR_KM || (km <= SEES_WELL_KM && !canadaInView([p.lon, p.lat, p.lon, p.lat])) ? site!.icao : null;
}

export interface ReadingSaid {
  text: string;
  /** Changes when it means something else, not with every scan: a screen reader is only told then. */
  meaning: string;
  /** For screen readers only: whoever sees the map doesn't need it. */
  spoken?: boolean;
}

const WHAT: Record<PrecipKind, readonly [string, string, string, string]> = {
  rain: ["Light rain", "Moderate rain", "Heavy rain", "Heavy rain, hail likely"],
  // How strong an echo of snow is says little about how much falls.
  snow: ["Snow", "Snow", "Heavy snow", "Heavy snow"],
  mix: ["Rain or snow", "Rain or snow", "Heavy rain or snow", "Heavy rain or snow"],
};

/**
 * `ageMin`: how old the picture is. `km`: a distance in the person's units. `kind`: from the temperature at the place,
 * the picture itself doesn't tell rain from snow. `silent`: the nearest radar, when it has stopped sending (`minutes`: for
 * how long, null for over an hour). A picture without it looks dry there. `far`: no radar is nearer than 200 km (`farFromRadar`).
 */
export function readingWords(r: Reading, how: Parameters<typeof first>[1]): ReadingSaid {
  const said = first(r, how);
  if (r.heavier) Object.assign(said, { text: `${said.text} ${how.t(how.kind === "snow" ? "Heavier snow follows." : "Heavier rain follows.")}`, meaning: `${said.meaning}-heavier` });
  // With nothing to show, the sentence itself has it.
  return how.far && (r.here || r.coming || r.nearest) ? { text: `${said.text} ${how.t("The nearest radar is far away, so there can be more.")}`, meaning: `${said.meaning}-far` } : said;
}

function first(r: Reading, { ageMin, kind, km, silent, far, t }: { ageMin: number; far?: boolean; silent?: { icao: string; minutes: number | null } | null; kind: PrecipKind; km: (km: number) => string; t: Translator }): ReadingSaid {
  const what = (s: Strength) => t(WHAT[kind][s - 1]!);
  const where = (e: Echo) => ({ what: what(e.strength), distance: km(Math.max(1, Math.round(e.km))), side: atSide(t(compassWord(e.deg)), t) });
  const left = (minutes: number) => minutes - ageMin;
  if (r.here) {
    const meaning = `here-${r.here}`;
    if (r.ends == null || r.ends > TIMED_MIN) return { text: t("{what} here now.", { what: what(r.here) }), meaning };
    const n = left(r.ends);
    return { text: n < 2 ? t("{what} here now, about to end (our estimate).", { what: what(r.here) }) : t("{what} here now, ending in about {n} minutes (our estimate).", { what: what(r.here), n: roundMinutes(n) }), meaning: `${meaning}-ending` };
  }
  if (r.coming) {
    const n = left(r.coming.minutes);
    if (r.coming.minutes > TIMED_MIN) return { text: t("{what} {distance} {side}, moving toward you.", where(r.coming)), meaning: `coming-${r.coming.strength}` };
    return { text: n < 2 ? t("{what} {distance} {side}, about to get here (our estimate).", where(r.coming)) : t("{what} {distance} {side}, moving toward you, here in about {n} minutes (our estimate).", { ...where(r.coming), n: roundMinutes(n) }), meaning: `soon-${r.coming.strength}` };
  }
  if (r.nearest) {
    const v = where(r.nearest);
    const text = {
      here: t("{what} {distance} {side}, moving your way. It may pass close by.", v),
      past: t("{what} {distance} {side}, moving past you.", v),
      away: t("{what} {distance} {side}, moving away.", v),
      nowhere: t("{what} {distance} {side}, hardly moving.", v),
      unknown: t("{what} {distance} {side}.", v),
    }[r.nearest.going ?? "unknown"];
    return { text, meaning: `near-${r.nearest.strength}-${r.nearest.going}` };
  }
  const around = { distance: km(AROUND_KM) };
  if (silent) {
    const quiet = silent.minutes == null ? t("The nearest radar, {site}, hasn't sent a picture for over an hour.", { site: silent.icao }) : t("The nearest radar, {site}, hasn't sent a picture for {n} minutes.", { site: silent.icao, n: Math.round(silent.minutes) });
    return { text: `${quiet} ${t("Rain near you could be missing here.")}`, meaning: "silent" };
  }
  if (far)
    return r.faint
      ? { text: t("Radar shows only faint echoes within {distance}, but the nearest radar is far away: rain and snow can be missing.", around), meaning: "faint-far" }
      : { text: t("Radar shows nothing within {distance}, but the nearest radar is far away: rain and snow can be missing.", around), meaning: "nothing-far" };
  return r.faint
    ? { text: t("Radar shows only faint echoes within {distance}. They may not reach the ground.", around), meaning: "faint" }
    : { text: t("Radar shows nothing within {distance}.", around), meaning: "nothing" };
}
