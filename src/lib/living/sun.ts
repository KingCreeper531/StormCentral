import { siderealTime, sunCoords, toDays } from "../astro/core";

/** Where the sun stands straight overhead: longitude and latitude, in radians. */
export function sunOverhead(time: number): { lon: number; lat: number } {
  const d = toDays(new Date(time));
  const { ra, dec } = sunCoords(d);
  const lon = ra - siderealTime(d, 0);
  return { lon: Math.atan2(Math.sin(lon), Math.cos(lon)), lat: dec };
}

/** How high the sun stands at a place: the sine of the angle, below 0 at night. */
export function sunHeight(time: number, lat: number, lon: number): number {
  const sun = sunOverhead(time);
  const [la, lo] = [(lat * Math.PI) / 180, (lon * Math.PI) / 180];
  return Math.sin(la) * Math.sin(sun.lat) + Math.cos(la) * Math.cos(sun.lat) * Math.cos(lo - sun.lon);
}

/** The sun's height (its sine) where the day is over for the map, and where the night is full: from sunset to about 40 minutes after. */
export const DUSK = 0.02;
export const DARK = -0.17;
/** 0 by day, 1 at night, with a soft dusk between. The shader (ground-layer) does the same for every pixel. */
export function nightAt(time: number, lat: number, lon: number): number {
  const t = Math.min(1, Math.max(0, (DUSK - sunHeight(time, lat, lon)) / (DUSK - DARK)));
  return t * t * (3 - 2 * t);
}
