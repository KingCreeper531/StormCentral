/**
 * Where the light on what stands on the map comes from: one direction for all of it (the storm in 3D, the buildings).
 * By day the sun's own. It never comes so flat or so steep that nothing has a side of its own any more, and at night it
 * comes from the southwest, half way up: a picture needs light, and nobody takes that one for the sun.
 */
import { sunPosition } from "../astro/sun";
import type { LatLon } from "../geo";

/** Degrees over the horizon. */
const FLATTEST = 22;
const STEEPEST = 55;
const AT_NIGHT = { azimuth: 225, altitude: 40 };

/** Towards the light, one long: east, north, up. */
export function lightOver({ lat, lon }: LatLon, time: number): [east: number, north: number, up: number] {
  const sun = sunPosition(new Date(time), lat, lon);
  const { azimuth, altitude } = sun.altitude > -1 ? { azimuth: sun.azimuth, altitude: Math.max(FLATTEST, Math.min(STEEPEST, sun.altitude)) } : AT_NIGHT;
  const [a, h] = [(azimuth * Math.PI) / 180, (altitude * Math.PI) / 180];
  return [Math.sin(a) * Math.cos(h), Math.cos(a) * Math.cos(h), Math.sin(h)];
}
