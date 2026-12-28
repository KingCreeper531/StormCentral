/**
 * The time zone of a place in the US, by where it lies alone. Without the outline of the 48 states: who asks has to know
 * that the place is in the US (lib/zone-by-place does). What the zones' clocks show is in us-hours.ts.
 * Android has the same in PlaceClock.java, and alerting/place-clock-checks.json holds both to the same: change them together.
 */
import type { LatLon } from "./geo";

/** [west, east, south, north, zone]. Checked against the zones' own map (timezone-boundary-builder) at every 0.05 degrees. */
export const SURE: readonly (readonly [west: number, east: number, south: number, north: number, zone: string])[] = [
  [-84.5, -66, 24, 50, "America/New_York"],
  [-86.3, -84, 38.1, 46, "America/New_York"],
  [-100.2, -90.5, 24, 50, "America/Chicago"],
  [-91, -86, 30, 36.5, "America/Chicago"],
  [-91, -87.6, 40, 45, "America/Chicago"],
  // Not on the 49th parallel itself: Saskatchewan across it doesn't change its clocks.
  [-113.9, -105.1, 37, 48.9, "America/Denver"],
  [-109, -105.1, 24, 38, "America/Denver"],
  [-106, -102.1, 37, 40.9, "America/Denver"],
  [-117, -113, 42, 44.7, "America/Denver"],
  [-114, -109.1, 24, 34.8, "America/Phoenix"],
  [-126, -118.3, 24, 50, "America/Los_Angeles"],
  [-119, -114.8, 32, 41, "America/Los_Angeles"],
  [-119, -117.1, 46.1, 48.9, "America/Los_Angeles"],
  // Boxes that hold nobody else's land: Hawaii, Puerto Rico with the Virgin Islands, Alaska but its panhandle, and the western Aleutians on both sides of 180°.
  [-161, -154, 18, 23, "Pacific/Honolulu"],
  [-68, -64, 17, 19, "America/Puerto_Rico"],
  [-168.9, -141, 52, 72, "America/Anchorage"],
  [-180, -169.6, 51, 53.5, "America/Adak"],
  [172, 180, 51, 53.5, "America/Adak"],
  // Where the weather office an hour away writes the warnings, or the weather service itself names the wrong zone, checked at every 0.0015 to 0.02 degrees:
  // Phenix City (Alabama, living by Georgia's clock), West Wendover (Nevada, by Utah's), Panama City, Dothan and Marianna.
  [-85.05, -84.99, 32.4, 32.52, "America/New_York"],
  [-114.08, -114.04, 40.725, 40.75, "America/Denver"],
  [-86.05, -85.45, 30.05, 32.8, "America/Chicago"],
  [-85.5, -85.15, 30.25, 31.9, "America/Chicago"],
  [-85.5, -85.05, 30.4, 31.1, "America/Chicago"],
  // The Navajo Nation, which changes its clocks in the middle of Arizona, which doesn't: Window Rock and Chinle, Kayenta, Tuba City (not Moenkopi beside it, which is Hopi).
  [-109.95, -109, 35.25, 37, "America/Denver"],
  [-111.1, -109, 36.43, 37, "America/Denver"],
  [-111.3, -111.23, 36.12, 36.2, "America/Denver"],
];
/** For a place in the US. Between the boxes are the strips where the borders wind along rivers and counties: undefined there. */
export const zoneInUS = ({ lat, lon }: LatLon): string | undefined => SURE.find(([w, e, s, n]) => lon > w && lon < e && lat > s && lat < n)?.[4];
