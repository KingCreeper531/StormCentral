import { RAD } from "../astro/core";
import { bearingDeg, haversineKm, type LatLon } from "../geo";

/**
 * Where something in the sky stands in a phone's camera picture. World axes: x east, y north, z up. Device axes as the
 * DeviceOrientation standard has them: x to the right of the screen, y to its top, z out of it; the camera looks along -z.
 */

/** alpha, beta and gamma of a DeviceOrientation event, degrees; alpha against true north. */
export interface Attitude {
  alpha: number;
  beta: number;
  gamma: number;
}
type Vec = readonly [number, number, number];

export const turn = (deg: number) => ((deg % 360) + 360) % 360;
/** The short way from b to a, -180 to 180. */
export const angleBetween = (a: number, b: number) => turn(a - b + 180) - 180;

/** The device's axes in the world: the columns of Rz(alpha) Rx(beta) Ry(gamma). */
function axes({ alpha, beta, gamma }: Attitude): { x: Vec; y: Vec; z: Vec } {
  const [a, b, g] = [alpha * RAD, beta * RAD, gamma * RAD];
  const [ca, sa, cb, sb, cg, sg] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(g), Math.sin(g)];
  return {
    x: [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg],
    y: [-sa * cb, ca * cb, sb],
    z: [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg],
  };
}
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Which way the camera looks: degrees from north, and above the horizon. */
export function looking(at: Attitude): { bearing: number; up: number } {
  const { z } = axes(at);
  return { bearing: turn(Math.atan2(-z[0], -z[1]) / RAD), up: Math.asin(Math.max(-1, Math.min(1, -z[2]))) / RAD };
}

export interface Picture {
  width: number;
  height: number;
  /** Pixels of the screen for one unit sideways at a distance of one: half the picture's long side by the tangent of half its angle. */
  focal: number;
  /** `screen.orientation.angle` */
  screenAngle: number;
}

/**
 * Where a direction lies in the picture, in pixels from its top left corner. Null behind the camera, or so far to the
 * side that the flat picture has no place for it.
 */
export function project(bearing: number, up: number, at: Attitude, pic: Picture): { x: number; y: number } | null {
  const v: Vec = [Math.sin(bearing * RAD) * Math.cos(up * RAD), Math.cos(bearing * RAD) * Math.cos(up * RAD), Math.sin(up * RAD)];
  const { x, y, z } = axes(at);
  const ahead = -dot(v, z);
  if (ahead < 0.05) return null;
  const right = dot(v, x) / ahead;
  const top = dot(v, y) / ahead;
  const s = pic.screenAngle * RAD;
  return {
    x: pic.width / 2 + pic.focal * (right * Math.cos(s) - top * Math.sin(s)),
    y: pic.height / 2 - pic.focal * (right * Math.sin(s) + top * Math.cos(s)),
  };
}

/** No browser tells a camera's angle. A phone's main camera has about this in video, along the long side; it only matters away from the middle. */
export const LONG_SIDE_DEG = 66;
/** The picture covers the box ("object-fit: cover"), so a part of it may be cut off. */
export function focalOf(box: { width: number; height: number }, video: { width: number; height: number }): number {
  const scale = Math.max(box.width / video.width, box.height / video.height);
  return (Math.max(video.width, video.height) * scale) / 2 / Math.tan((LONG_SIDE_DEG / 2) * RAD);
}

/** Light bends down with the air by about a seventh of the Earth's curve. */
const BENT_EARTH_KM = (6371 * 7) / 6;
/** How high a top stands over a flat horizon, degrees. Below 0: under it. */
export const degreesUp = (topKm: number, distanceKm: number) => Math.atan2(topKm - distanceKm ** 2 / (2 * BENT_EARTH_KM), distanceKm) / RAD;

/**
 * How sure a direction is. `compass`: how many degrees the compass is off on average; phones that say nothing of it are
 * taken as 15, about what studies found (research/camera-view).
 */
export const USUAL_COMPASS_DEG = 15;
export const CHECKED_COMPASS_DEG = 5;
/** Worse than this, and a direction from it helps nobody. */
export const UNSURE_COMPASS_DEG = 25;

export interface Stretch {
  bearing: number;
  distanceKm: number;
  /** 9 times in 10 the storm's middle is within this many degrees to either side. */
  half: number;
}
/**
 * The stretch of sky where a storm stands. Of its middle, moved on from its scan by its own motion, 9 of 10 were within
 * 2.2 km and 0.37 km more for each minute sideways (5 storm days, 15,000 pairs; research/camera-view).
 */
export function stretchOf(storm: LatLon, minutesOld: number, place: LatLon, compassDeg: number): Stretch {
  const distanceKm = haversineKm(place, storm);
  const own = Math.atan2(2.2 + 0.37 * Math.max(0, minutesOld), distanceKm) / RAD;
  // An average error of 1 means 9 of 10 within 2.06.
  return { bearing: bearingDeg(place, storm), distanceKm, half: Math.hypot(own, 2.06 * compassDeg) };
}

/**
 * Chrome on Android gives no word on how good its compass is. What can be seen: turning, the gyroscope and the compass
 * must turn by as much. Metal near the phone (a car, a magnetic case) shows as a difference that comes and goes with the
 * direction. A difference that is the same all around stays unseen, so a good result only means "nothing found".
 */
export class TurnCheck {
  private at = new Map<number, { off: number; when: number }>();
  private first: number | null = null;
  add(compass: number, gyro: number, now: number) {
    const off = angleBetween(compass, gyro);
    this.first ??= off;
    this.at.set(Math.floor(turn(compass) / 15), { off: angleBetween(off, this.first), when: now });
    // A compass that has found itself again (the figure eight) isn't held to what it said before; the gyroscope drifts, too.
    for (const [k, v] of this.at) if (now - v.when > 30_000) this.at.delete(k);
  }
  /** How far the two came apart in the last half minute, degrees. */
  get apart() {
    const v = [...this.at.values()].map((x) => x.off);
    return v.length ? Math.max(...v) - Math.min(...v) : 0;
  }
}
