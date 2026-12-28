/**
 * Where the light on the 3D map comes from: one sun for the buildings and the storm over them. By day the real sun's
 * side, but never lower than LOW: a wall in light that comes along the ground is as bright as the roof, and a shadow has no
 * end. At night a steady one from the southwest, high up, as maps are drawn. In between the one turns into the other. Pure.
 */
import { sunPosition } from "../astro/sun";

const RAD = Math.PI / 180;
/** Degrees above the ground at least. */
const LOW = 25;
/** Clockwise from north, and above the ground. */
const NIGHT = { azimuth: 215, altitude: 50 };
/** The real sun's height, degrees, from which on it's the night's light alone (the end of twilight), and the sun's alone. */
const [NIGHT_FROM, DAY_FROM] = [-6, 0];

export interface MapSun {
  /** Toward the light: east, north, up; its length is 1. */
  toward: [east: number, north: number, up: number];
  /** The same in degrees: clockwise from north, and above the ground (LOW to 90). */
  azimuth: number;
  altitude: number;
  /** 0 at night, 1 by day, in between in twilight. */
  day: number;
}

const vector = (azimuth: number, altitude: number): [number, number, number] => [Math.sin(azimuth * RAD) * Math.cos(altitude * RAD), Math.cos(azimuth * RAD) * Math.cos(altitude * RAD), Math.sin(altitude * RAD)];

export function mapSun(at: Date, lat: number, lon: number): MapSun {
  const sun = sunPosition(at, lat, lon);
  const day = Math.min(1, Math.max(0, (sun.altitude - NIGHT_FROM) / (DAY_FROM - NIGHT_FROM)));
  const [a, b] = [vector(NIGHT.azimuth, NIGHT.altitude), vector(sun.azimuth, Math.max(sun.altitude, LOW))];
  const mixed = a.map((v, i) => v * (1 - day) + b[i]! * day);
  const length = Math.hypot(...mixed);
  const [east, north, up] = mixed.map((v) => v / length) as [number, number, number];
  return { toward: [east, north, up], azimuth: (Math.atan2(east, north) / RAD + 360) % 360, altitude: Math.asin(Math.min(1, up)) / RAD, day };
}

/** For MapLibre's `setLight`, with `anchor: "map"`: how far, clockwise from north, down from straight above. */
export const lightPosition = ({ azimuth, altitude }: Pick<MapSun, "azimuth" | "altitude">): [number, number, number] => [1.2, azimuth, 90 - altitude];
