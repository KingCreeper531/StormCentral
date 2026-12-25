/**
 * The storm of the practice warning: the tornado that crossed Andover, Kansas, on the evening of April 29, 2022. Chosen
 * because it went through a town and no one in it died: nobody's death is made an exercise of. All of it is on record:
 *  - the warning, 0110Z: https://mesonet.agron.iastate.edu/api/1/nwstext/202204300110-KICT-WFUS53-TORICT
 *  - its first update, 0113Z ("Radar confirmed tornado"): https://mesonet.agron.iastate.edu/api/1/nwstext/202204300113-KICT-WWUS53-SVSICT
 *  - the damage survey (EF3, 12.9 miles, 0 deaths, 3 people hurt directly): NWS Wichita's PNSICT of May 2022
 *  - the radar at Wichita (KICT): s3://unidata-nexrad-level2/2022/04/30/KICT/ (scripts/practice-frames.ts)
 *
 * Times are milliseconds after the warning was issued.
 */
import type { LatLon } from "../geo";

/** 8:10 PM in Kansas. */
export const WARNED_AT = Date.UTC(2022, 3, 30, 1, 10);

/** The point that becomes the person's place: in Andover, on the tornado's track. */
export const ANCHOR: LatLon = { lat: 37.69, lon: -97.115 };

const MIN = 60_000;
/** The warning's first update: radar shows that there is a tornado. */
export const CONFIRMED_MS = 3 * MIN;
/** The debris on radar is over ANCHOR: just short of it in the scan of 0119:07Z, just past it in the one of 0120:46Z. */
export const ARRIVES_MS = 9.5 * MIN;
/** Around then it counts as here: a tornado 440 yards wide that moves at 20 to 25 mph, and some room. */
export const HERE_FROM_MS = ARRIVES_MS - MIN / 2;
export const HERE_TO_MS = ARRIVES_MS + 1.5 * MIN;
/** By now it's 2.5 miles past. */
export const END_MS = 15 * MIN;

/** The warning's outline as it was issued ("LAT...LON 3753 9715 3767 9730 3796 9694 3772 9673"). */
export const OUTLINE: readonly LatLon[] = [
  { lat: 37.53, lon: -97.15 },
  { lat: 37.67, lon: -97.3 },
  { lat: 37.96, lon: -96.94 },
  { lat: 37.72, lon: -96.73 },
];

/** The radar pictures: a square this far to each side of ANCHOR. */
export const RADIUS_KM = 60;
export const PIXELS = 480;

/** The radar's scans of the lowest tilt, and when each passed the storm. */
export const FRAMES: readonly { id: string; at: number }[] = [
  { id: "010850", at: -69647 },
  { id: "011048", at: 48368 },
  { id: "011213", at: 133222 },
  { id: "011351", at: 231321 },
  { id: "011544", at: 344443 },
  { id: "011743", at: 463114 },
  { id: "011907", at: 547900 },
  { id: "012046", at: 646212 },
  { id: "012239", at: 759102 },
  { id: "012436", at: 876982 },
];

export const frameUrl = (id: string, safe: boolean) => `/practice/${id}${safe ? "-safe" : ""}.webp`;
