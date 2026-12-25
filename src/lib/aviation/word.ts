/** What falls at the airport nearest to a place, as a weather code: a report beats the forecast's word for now. Its code loads only where something falls (hooks/use-now-word). */
import type { LatLon } from "../geo";
import { isIce, reportsNear, type AirportsNowResponse } from "./now";

export interface NowWord {
  /** WMO code. */
  code: number;
  /** When it was reported, epoch ms. */
  at: number;
}

/** The nearest report of the last hour, up to 40 km away as in Radar's sentence; null when nothing falls there, or something the codes have no word for. */
export function nowWord(airports: AirportsNowResponse["airports"] | undefined, place: LatLon, now: number): NowWord | null {
  const nearest = reportsNear(airports, place, now).nearest;
  const falls = nearest?.falls;
  const kind = falls?.phenomena.find((p) => p === "DZ" || p === "RA" || p === "SN" || p === "SG");
  if (!falls || !kind) return null;
  const step = falls.intensity === "light" ? 0 : falls.intensity === "heavy" ? 2 : 1;
  const codes = kind === "SG" ? [77, 77, 77] : kind === "SN" ? [71, 73, 75] : isIce(falls) ? (kind === "DZ" ? [56, 57, 57] : [66, 67, 67]) : kind === "DZ" ? [51, 53, 55] : [61, 63, 65];
  return { code: codes[step]!, at: nearest.airport.at };
}
