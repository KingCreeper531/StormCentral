/** A place so many km east and north of a radar. */
import { destination, type LatLon } from "../../../src/lib/geo";
export const placeFrom = (radar: LatLon, x: number, y: number): LatLon => destination({ lat: radar.lat, lon: radar.lon }, (Math.atan2(x, y) * 180) / Math.PI, Math.hypot(x, y));
