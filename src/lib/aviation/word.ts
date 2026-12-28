/** What falls at the airport nearest to a place, as a weather code: a report beats the forecast's word for now. Its code loads only where something may fall (hooks/use-now-word). */
import type { LatLon } from "../geo";
import { precipKind } from "../weather/rain-outlook";
import { describeCode } from "../weather/wmo";
import { isIce, reportsNear, type AirportsNowResponse, type NearestReport } from "./now";
import type { WxGroup } from "./weather";

/** Thunder is heard about 10 miles away, and up to there it's time to go inside. */
const HEARD_KM = 16.1;
/** 33 °F: from here down rain can freeze where it lands. */
const FREEZES_C = 0.56;

export interface NowWord {
  /** WMO code; null when it only thunders somewhere further off. */
  code: number | null;
  /** When it was reported, epoch ms. */
  at: number;
  /** A thunderstorm too far off to be heard here. */
  thunder?: { town: string; km: number; deg: number };
}

/** What an airport nearby reports while the forecast has nothing falling. */
export interface Reported {
  /** "Light snow", to be translated. */
  what: string;
  /** When it was reported, epoch ms. */
  at: number;
  /** Its town; null when it isn't known. */
  town: string | null;
  km: number;
}

/** The code of what falls there, for all but thunder and hail; null for what the codes have no word for. */
function codeOf(falls: WxGroup): number | null {
  const kind = falls.phenomena.find((p) => p === "DZ" || p === "RA" || p === "SN" || p === "SG");
  if (!kind) return null;
  const step = falls.intensity === "light" ? 0 : falls.intensity === "heavy" ? 2 : 1;
  const codes = kind === "SG" ? [77, 77, 77] : kind === "SN" ? [71, 73, 75] : isIce(falls) ? (kind === "DZ" ? [56, 56, 57] : [66, 66, 67]) : kind === "DZ" ? [51, 53, 55] : [61, 63, 65];
  return codes[step]!;
}

/**
 * The nearest report of the last 75 minutes, up to 40 km away, of rain, snow, ice or thunder, whatever a nearer airport says: one
 * with nothing falling proves nothing for the place. Beside a dry forecast something fell at the place in 36 to 57 of 100
 * such hours, at 5 km as at 40, and in 1 to 3 where the airport was dry too (counted, research/now-word). So the page says
 * who reports it, not that it falls here, and nothing on it says "dry". Not snow or ice where it's warm (`temp`, °C), nor
 * rain where it freezes.
 */
export function reportedNear(airports: AirportsNowResponse["airports"] | undefined, place: LatLon, now: number, temp: number | null): Reported | null {
  const here = temp == null ? "mix" : precipKind(temp);
  for (const { airport, km, falls } of reportsNear(airports, place, now).falling) {
    const has = (p: string) => falls!.phenomena.includes(p);
    const [thunder, code] = [falls!.descriptor === "TS", codeOf(falls!)];
    const frozen = isIce(falls) || has("SN") || has("SG") || has("PL");
    if (!thunder && here === (frozen ? "rain" : "snow") && !has("UP") && !has("GR")) continue;
    const what = thunder ? describeCode(95).label : has("GR") ? "Hail" : has("PL") ? "Ice pellets" : code != null ? describeCode(code).label : has("UP") ? "Precipitation" : null;
    if (what) return { what, at: airport.at, town: airport.town, km };
  }
  return null;
}

/**
 * The nearest report of the last hour, up to 40 km away as in Radar's sentence; null when nothing falls there, or
 * something the codes have no word for. Freezing rain of the three nearest comes first, from within 10 miles, or where
 * it's cold enough for it here (`temp`, °C).
 */
export function nowWord(airports: AirportsNowResponse["airports"] | undefined, place: LatLon, now: number, temp: number | null): NowWord | null {
  const near = reportsNear(airports, place, now);
  const counts = (r: NearestReport | null) => (r && isIce(r.falls) && r.km > HEARD_KM && !(temp != null && temp <= FREEZES_C) ? null : r);
  const nearest = (near.ice && near.ice.minutes <= 60 ? counts(near.ice) : null) ?? counts(near.nearest);
  const falls = nearest?.falls;
  if (!falls) return null;
  const { town, at } = nearest.airport;
  const hail = falls.phenomena.includes("GR");
  if (falls.descriptor === "TS" || hail) return nearest.km <= HEARD_KM ? { code: hail ? 96 : 95, at } : town ? { code: null, at, thunder: { town, km: nearest.km, deg: nearest.deg } } : null;
  const code = codeOf(falls);
  return code == null ? null : { code, at };
}
