/**
 * Spotter warnings shown through the same pipeline as NWS alerts (the map's
 * warning layer, selection, the alert detail panel), clearly marked as the
 * spotter network's own, unofficial products.
 */
import type { WeatherAlert } from "../api/types";
import { plainSpotterAlert } from "./on-map";
import type { SpotterWarningDto } from "./schema";
import { warningText } from "./text";

export function spotterAlert(w: SpotterWarningDto, timeZone?: string): WeatherAlert {
  return {
    ...plainSpotterAlert(w),
    headline: `Unofficial: issued by @${w.issuer.username} to the StormCentral spotter network. Not a National Weather Service warning.`,
    description: warningText({ ...w, number: w.number, issuer: w.issuer }, { timeZone }),
    hazards: {
      maxHail: w.hail ? w.hail.toFixed(2) : undefined,
      maxWind: w.wind ? `${w.wind} MPH` : undefined,
      tornado: w.kind === "TOR" ? (w.basis === "radar" ? "RADAR INDICATED" : "OBSERVED") : w.tornadoPossible ? "POSSIBLE" : undefined,
    },
    motion: w.motion && w.storm ? { headingDeg: w.motion.headingDeg, speedKt: Math.round(w.motion.speedKt), positions: [[w.storm.lon, w.storm.lat]], time: new Date(w.storm.t).toISOString() } : null,
  };
}
