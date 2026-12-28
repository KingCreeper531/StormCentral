/** What each radar picture sees, in places. The page works it out for the worker, which would otherwise have the list of all radars a second time. */
import { NOAA_LEADS, SEES_KM, SITES } from "./areas";
import { INTL_RADARS } from "./intl";
import type { Eye, Sight } from "./nowcast-view";

export function sees(eye: Eye): Sight {
  if ("at" in eye) return { radars: [{ ...eye.at, km: eye.km }] };
  if ("area" in eye) return { radars: SITES.filter((r) => r.area === eye.area).map(({ lat, lon, reach }) => ({ lat, lon, km: Math.min(SEES_KM, reach) })) };
  const { bounds, beyondNoaa } = INTL_RADARS[eye.abroad];
  // Its picture is only used past NOAA's (keepBeyondNoaa): what's within that has been taken out, and isn't seen by it.
  if (beyondNoaa) return { radars: beyondNoaa.radars.map((r) => ({ ...r, km: beyondNoaa.reachKm })), without: NOAA_LEADS };
  return { box: bounds };
}
