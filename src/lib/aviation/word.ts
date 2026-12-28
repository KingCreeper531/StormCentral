/** What falls at the airport nearest to a place, as a weather code: a report beats the forecast's word for now. Its code loads only where something falls (hooks/use-now-word). */
import type { LatLon } from "../geo";
import { HEARD_KM, isIce, isThunder, isWetThere, reportsNear, type AirportsNowResponse, type NearestReport } from "./now";

/** 33 °F: from here down rain can freeze where it lands. */
const FREEZES_C = 0.56;

export interface NowWord {
  /** WMO code; null when it only thunders somewhere further off. */
  code: number | null;
  /** When it was reported, epoch ms. */
  at: number;
  /** A thunderstorm too far off to be heard here, one without rain, or with freezing rain, which has the word. */
  thunder?: { town: string; km: number; deg: number };
}

/**
 * The nearest report of the last hour, up to 40 km away as in Radar's sentence; null when nothing falls there, or
 * something the codes have no word for. Freezing rain of the three nearest comes first, from within 10 miles, or where
 * it's cold enough for it here (`temp`, °C).
 */
export function nowWord(airports: AirportsNowResponse["airports"] | undefined, place: LatLon & { elevM?: number | null }, now: number, temp: number | null): NowWord | null {
  const near = reportsNear(airports, place, now);
  const counts = (r: NearestReport | null) => (r && isIce(r.falls) && r.km > HEARD_KM && !(temp != null && temp <= FREEZES_C) ? null : r);
  const nearest = (near.ice && near.ice.minutes <= 60 ? counts(near.ice) : null) ?? counts(near.nearest);
  const falls = nearest?.falls;
  if (!falls) return null;
  const { town, at } = nearest.airport;
  const hail = falls.phenomena.includes("GR");
  const thunder = town && isThunder(falls) ? { thunder: { town, km: nearest.km, deg: nearest.deg } } : null;
  // Thunder alone says nothing about rain here.
  if (!isWetThere(falls)) return thunder && { code: null, at, ...thunder };
  if (!isIce(falls) && (isThunder(falls) || hail)) return nearest.km <= HEARD_KM ? { code: hail ? 96 : 95, at } : town ? { code: null, at, thunder: { town, km: nearest.km, deg: nearest.deg } } : null;
  const kind = falls.phenomena.find((p) => p === "DZ" || p === "RA" || p === "SN" || p === "SG");
  if (!kind) return null;
  const step = falls.intensity === "light" ? 0 : falls.intensity === "heavy" ? 2 : 1;
  const codes = kind === "SG" ? [77, 77, 77] : kind === "SN" ? [71, 73, 75] : isIce(falls) ? (kind === "DZ" ? [56, 56, 57] : [66, 66, 67]) : kind === "DZ" ? [51, 53, 55] : [61, 63, 65];
  return { code: codes[step]!, at, ...thunder };
}
