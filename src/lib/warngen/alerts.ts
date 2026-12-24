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
  const tags: string[] = [];
  if (w.kind === "TOR" && w.threat === "catastrophic") tags.push("TORNADO EMERGENCY");
  else if (w.kind === "TOR" && w.threat === "considerable") tags.push("PDS");
  if (w.kind === "FFW" && w.threat === "catastrophic") tags.push("FLASH FLOOD EMERGENCY");
  if (w.kind === "SVR" && w.threat !== "base") tags.push(w.threat.toUpperCase());
  if (w.kind === "SVR" && w.tornadoPossible) tags.push("TORNADO POSSIBLE");
  return {
    ...plainSpotterAlert(w),
    headline: `Unofficial: issued by @${w.issuer.username} to the StormCentral spotter network. Not a National Weather Service warning.`,
    description: warningText({ ...w, number: w.number, issuer: w.issuer }, { timeZone }),
    hazards: {
      maxHail: w.hail ? w.hail.toFixed(2) : undefined,
      maxWind: w.wind ? `${w.wind} MPH` : undefined,
      tornado: w.kind === "TOR" ? (w.basis === "radar" ? "RADAR INDICATED" : "OBSERVED") : w.tornadoPossible ? "POSSIBLE" : undefined,
    },
    tags,
    motion: w.motion && w.storm ? { headingDeg: w.motion.headingDeg, speedKt: Math.round(w.motion.speedKt), positions: [[w.storm.lon, w.storm.lat]], time: new Date(w.storm.t).toISOString() } : null,
  };
}
