import type { LatLon } from "./geo";
import { zoneInUS } from "./us-clocks";
import { in48 } from "./us-outline";

/**
 * The zone of most places in the US (four fifths of the 48 states' area) by where they lie alone, so that the first word
 * on the screen has their time; undefined near the borders of the zones, and outside.
 */
export const zoneByPlace = (at: LatLon): string | undefined => (at.lat < 23 || at.lat > 50 || in48(at.lat, at.lon) ? zoneInUS(at) : undefined);
