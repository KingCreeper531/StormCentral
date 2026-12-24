/** What the radar shows around a place (reading.ts), as one sentence. It speaks of the radar's picture only: it's no forecast and no all-clear. */
import { compassWord } from "../alerting/extras";
import type { Translator } from "../i18n/core";
import type { PrecipKind } from "../weather/rain-outlook";
import { roundMinutes } from "../weather/rain-outlook";
import { atSide } from "../weather/say-time";
import { AROUND_KM, TIMED_MIN, type Echo, type Reading, type Strength } from "./reading";

/** Older than this, in minutes, the picture doesn't say what's here now. */
export const OLD_MIN = 20;
/** With no radar this near, "nothing" could just be too far away to see. */
export const NEAR_RADAR_KM = 200;

export interface ReadingSaid {
  text: string;
  /** Changes when it means something else, not with every scan: a screen reader is only told then. */
  meaning: string;
}

const WHAT: Record<PrecipKind, readonly [string, string, string, string]> = {
  rain: ["Light rain", "Moderate rain", "Heavy rain", "Heavy rain, hail likely"],
  // How strong an echo of snow is says little about how much falls.
  snow: ["Snow", "Snow", "Heavy snow", "Heavy snow"],
  mix: ["Rain or snow", "Rain or snow", "Heavy rain or snow", "Heavy rain or snow"],
};

/**
 * `ageMin`: how old the picture is. `km`: a distance in the person's units. `kind`: from the temperature at the place,
 * the picture itself doesn't tell rain from snow.
 */
export function readingWords(r: Reading, how: Parameters<typeof first>[1]): ReadingSaid {
  const said = first(r, how);
  if (!r.heavier) return said;
  return { text: `${said.text} ${how.t(how.kind === "snow" ? "Heavier snow follows." : "Heavier rain follows.")}`, meaning: `${said.meaning}-heavier` };
}

function first(r: Reading, { ageMin, kind, km, t }: { ageMin: number; kind: PrecipKind; km: (km: number) => string; t: Translator }): ReadingSaid {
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
  return r.faint
    ? { text: t("Radar shows only faint echoes within {distance}. They may not reach the ground.", around), meaning: "faint" }
    : { text: t("Radar shows nothing within {distance}.", around), meaning: "nothing" };
}
