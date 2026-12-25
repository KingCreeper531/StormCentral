import type { LatLon } from "./geo";
import { in48 } from "./us-outline";

/**
 * The zone of most places in the US (four fifths of the 48 states' area) by where they lie alone, so that the first word
 * on the screen has their time:
 * [west, east, south, north, zone]. Checked against the zones' own map (timezone-boundary-builder) at every 0.05 degrees.
 * Between them are the strips where the borders wind along rivers and counties: undefined there, and outside.
 */
const SURE: readonly (readonly [west: number, east: number, south: number, north: number, zone: string])[] = [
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
  // Boxes that hold nobody else's land: Hawaii, Puerto Rico with the Virgin Islands, and Alaska but its panhandle and the western Aleutians.
  [-161, -154, 18, 23, "Pacific/Honolulu"],
  [-68, -64, 17, 19, "America/Puerto_Rico"],
  [-168.9, -141, 52, 72, "America/Anchorage"],
];
export const zoneByPlace = ({ lat, lon }: LatLon): string | undefined => SURE.find(([w, e, s, n]) => lon > w && lon < e && lat > s && lat < n && (lat < 23 || lat > 50 || in48(lat, lon)))?.[4];
