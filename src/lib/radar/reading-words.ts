/** What the radar shows around a place (reading.ts), as one sentence. It speaks of the radar's picture only: it's no forecast and no all-clear. */
import type { NearestReport } from "../aviation/now";
import { weatherText, type WxGroup } from "../aviation/decode";
import { compassWord, haversineKm, type LatLon } from "../geo";
import type { Translator } from "../i18n/core";
import type { PrecipKind } from "../weather/rain-outlook";
import { roundMinutes } from "../weather/rain-outlook";
import { atSide } from "../weather/say-time";
import { canadaInView, FAR_KM, SEES_WELL_KM } from "./areas";
import { nearestSites } from "./site-utils";
import { AROUND_KM, TIMED_MIN, type Echo, type Faint, type Reading, type Strength } from "./reading";

/** Older than this, in minutes, the picture doesn't say what's here now. */
export const OLD_MIN = 20;
/** The nearest radar has sent nothing for this long, in minutes: what's near it can be missing from the picture. Every radar sends one within ten. */
export const SILENT_MIN = 20;
/** The US radar whose silence can leave rain at a place out of the picture: the nearest, up to 300 km away; from 200 km on only where none of Canada's sees the place as well. Winnipeg is 264 km from the nearest of these. */
export function radarToMiss(p: LatLon): string | null {
  const [site] = nearestSites(p, 1);
  const km = site ? haversineKm(p, site) : Infinity;
  return km <= FAR_KM || (km <= SEES_WELL_KM && !canadaInView([p.lon, p.lat, p.lon, p.lat])) ? site!.icao : null;
}

export interface ReadingSaid {
  text: string;
  /** Changes when it means something else, not with every scan: a screen reader is only told then. */
  meaning: string;
  /** For screen readers only: whoever sees the map doesn't need it. */
  spoken?: boolean;
  /** The nearest airport is still being asked, which may change it: it's shown, and announced once, with that. */
  waiting?: boolean;
}

const WHAT: Record<PrecipKind, readonly [string, string, string, string]> = {
  rain: ["Light rain", "Moderate rain", "Heavy rain", "Heavy rain, hail likely"],
  // How strong an echo of snow is says little about how much falls.
  snow: ["Snow", "Snow", "Heavy snow", "Heavy snow"],
  mix: ["Rain or snow", "Rain or snow", "Heavy rain or snow", "Heavy rain or snow"],
};

/**
 * How sure it is that something falls from a faint echo over a place. Counted at 119 random moments from 2021 to 2026 at
 * the 2,246 airports of the lower 48 that have a sensor for it, up to 200 km from a radar: so many of 100 reported rain
 * or snow, by the temperature and the strongest echo within 2 km in NOAA's picture. (At 64 other moments the same within
 * 5, in a few places 8.) Then by what the nearest airport reported, when that was within 40 km:
 *
 *   |              | no echo | 5 to 10 dBZ | 10 to 15 | 15 to 20 | 20 and more |
 *   | 0 °C or less | 6       | 52          | 66       | 78       | 90          |
 *   |   rain, snow | 54      | 81          | 89       | 92       | 95          |
 *   |   nothing    | 3       | 23          | 27       | 44       | 71          |
 *   | up to 2 °C   | 4       | 38          | 48       | 67       | 85          |
 *   |   rain, snow | 47      | 74          | 81       | 90       | 94          |
 *   |   nothing    | 2       | 19          | 19       | 24       | 47          |
 *   | above        | 2       | 27          | 33       | 46       | 70          |
 *   |   rain, snow | 27      | 62          | 66       | 71       | 87          |
 *   |   nothing    | 1       | 15          | 18       | 26       | 45          |
 *
 * Told as sure from 75 on, as probable from 50, and as a maybe below: an echo over somebody is never passed over.
 * Light snow has no echo at all half the time, and then only an airport tells (lib/aviation/now).
 */
type Sure = "here" | "probably" | "maybe";
const FALLS: Record<"unknown" | "wet" | "dry", Record<PrecipKind, Record<Faint, Sure>>> = {
  unknown: {
    snow: { 5: "probably", 10: "probably", 15: "here" },
    mix: { 5: "maybe", 10: "maybe", 15: "probably" },
    rain: { 5: "maybe", 10: "maybe", 15: "maybe" },
  },
  wet: {
    snow: { 5: "here", 10: "here", 15: "here" },
    mix: { 5: "probably", 10: "here", 15: "here" },
    rain: { 5: "probably", 10: "probably", 15: "probably" },
  },
  dry: {
    snow: { 5: "maybe", 10: "maybe", 15: "maybe" },
    mix: { 5: "maybe", 10: "maybe", 15: "maybe" },
    rain: { 5: "maybe", 10: "maybe", 15: "maybe" },
  },
};

/**
 * `falls`: Daily says that it's snowing or raining there now. With an echo that's true 83 times in 100, so where no
 * airport tells, it makes it one step surer; an airport nearby that reports nothing weighs more. `far`: nothing was counted that far from a radar.
 */
function falling(over: Faint, kind: PrecipKind, airport: "unknown" | "wet" | "dry", falls: boolean, far: boolean): Sure | null {
  if (far) return airport === "wet" ? "probably" : falls ? "maybe" : null;
  const sure = FALLS[airport][kind][over];
  return !falls || airport !== "unknown" ? sure : sure === "maybe" ? "probably" : "here";
}

/** What Daily says falls now, from its weather code; null when nothing does. */
export function fallsNow(code: number | null | undefined): "rain" | "snow" | null {
  if (code == null || code < 51) return null;
  return [71, 73, 75, 77, 85, 86].includes(code) ? "snow" : "rain";
}

const LIGHT: Record<PrecipKind, Record<Sure, string>> = {
  rain: { here: "Light rain here now.", probably: "Light rain is probably falling here.", maybe: "Faint echoes here: maybe light rain, maybe nothing at the ground." },
  snow: { here: "Light snow here now.", probably: "Light snow is probably falling here.", maybe: "Faint echoes here: maybe light snow, maybe nothing at the ground." },
  mix: { here: "Light rain or snow here now.", probably: "Light rain or snow is probably falling here.", maybe: "Faint echoes here: maybe light rain or snow, maybe nothing at the ground." },
};
/** What's further off, after that: more than what's here. */
const MORE: Record<PrecipKind, readonly [string, string, string, string]> = {
  rain: ["More rain", "Moderate rain", "Heavy rain", "Heavy rain, hail likely"],
  snow: ["Heavier snow", "Heavier snow", "Heavy snow", "Heavy snow"],
  mix: ["Heavier rain or snow", "Heavier rain or snow", "Heavy rain or snow", "Heavy rain or snow"],
};

/**
 * `ageMin`: how old the picture is. `km`: a distance in the person's units. `kind`: from the temperature at the place,
 * the picture itself doesn't tell rain from snow. `silent`: the nearest radar, when it has stopped sending (`minutes`: for
 * how long, null for over an hour). A picture without it looks dry there. `falls`: Daily says that this falls now. `airport`: what the nearest one reports (nearestReport). `far`: no radar is nearer than 200 km (`farFromRadar` in areas.ts).
 */
export function readingWords(r: Reading, how: How): ReadingSaid {
  const { airport, t } = how;
  const reported = airport?.falls ?? null;
  const kind = (reported && kindOf(reported)) ?? how.falls ?? how.kind;
  const ice = reported?.descriptor === "FZ";
  const light = r.here || !r.over || ice ? null : falling(r.over, kind, !airport ? "unknown" : reported ? "wet" : "dry", !!how.falls, !!how.far);
  /** Nothing over the place, and something at the airport. */
  const unseen = !r.here && !r.over && !how.silent && reported;
  const parts: ReadingSaid[] = [];
  if (airport && reported) {
    // Its word where the radar sees nothing, where it reports more than the radar shows (whose weakest snow is "Snow"), and for ice always.
    if (unseen || ice || how.silent || strength(reported) > (r.here ? Math.max(r.here, kind === "rain" ? 1 : 2) : 1)) parts.push({ text: airportWords(airport, reported, !!unseen, how), meaning: `airport-${reported.code}` });
  }
  if (ice && (r.here || r.over)) parts.push(r.here ? { text: t("Radar shows precipitation here too."), meaning: "ice-here" } : { text: t("It may be falling here too."), meaning: "ice-maybe" });
  else if (light) parts.unshift({ text: t(LIGHT[kind][light]), meaning: `light-${light}` });
  const told = parts.length > 0;
  // What's here in the radar's own words, or what's near, or that there's nothing: after "nothing here, but" and "light snow here now" only what's stronger.
  if ((r.here && !ice) || (!r.here && (r.coming || r.nearest)) || !told || (how.silent && !r.over)) {
    const own = first(r, { ...how, kind, names: light || (told && !r.here && (!reported || strength(reported) === 1)) ? MORE : WHAT });
    if (how.silent || r.here) parts.unshift(own);
    else parts.push(own);
  }
  if (r.heavier) parts.push({ text: t(kind === "snow" ? "Heavier snow follows." : "Heavier rain follows."), meaning: "heavier" });
  // With nothing to show, the sentence itself has it.
  if (how.far && (told || r.here || r.coming || r.nearest)) parts.push({ text: t("The nearest radar is far away, so there can be more."), meaning: "far" });
  return { text: parts.map((x) => x.text).join(" "), meaning: parts.map((x) => x.meaning).join("-") };
}

interface How {
  ageMin: number;
  kind: PrecipKind;
  falls?: "rain" | "snow" | null;
  /** The nearest airport's report; null where none counts, or while it isn't known. */
  airport?: NearestReport | null;
  silent?: { icao: string; minutes: number | null } | null;
  far?: boolean;
  names?: typeof WHAT;
  km: (km: number) => string;
  t: Translator;
}

/** Rain or snow, as an airport reports it; null for what its sensor couldn't tell ("UP"). */
function kindOf({ phenomena }: WxGroup): PrecipKind | null {
  const [snow, rain] = [phenomena.some((p) => /SN|SG|IC|GS/.test(p)), phenomena.some((p) => /RA|DZ/.test(p))];
  return phenomena.includes("PL") || (snow && rain) ? "mix" : snow ? "snow" : rain ? "rain" : null;
}
/** On the radar's scale: 1 light, 2, 3 heavy. */
const strength = (w: WxGroup) => (w.intensity === "heavy" ? 3 : w.intensity !== "light" && w.phenomena.some((p) => /SN|RA|PL|GR/.test(p)) ? 2 : 1);

/** "The airport at Duluth, 12 mi north, reports light snow." */
function airportWords({ airport, km, deg }: NearestReport, falls: WxGroup, unseen: boolean, how: How): string {
  const { t } = how;
  const said = weatherText(falls, t);
  const v = { town: airport.town ?? "", distance: how.km(Math.max(1, Math.round(km))), side: atSide(t(compassWord(deg)), t), weather: said.charAt(0).toLowerCase() + said.slice(1) };
  if (unseen) return airport.town ? t("Radar shows nothing here, but the airport at {town}, {distance} {side}, reports {weather}.", v) : t("Radar shows nothing here, but the airport {distance} {side} reports {weather}.", v);
  return airport.town ? t("The airport at {town}, {distance} {side}, reports {weather}.", v) : t("The airport {distance} {side} reports {weather}.", v);
}

function first(r: Reading, { ageMin, kind, km, silent, far, names = WHAT, t }: How): ReadingSaid {
  const what = (s: Strength) => t(names[kind][s - 1]!);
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
